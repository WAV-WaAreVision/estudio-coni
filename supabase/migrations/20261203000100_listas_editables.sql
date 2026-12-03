-- Change 6d: Coni edits the closed lists (spec 2026-12-03-listas-6d-design.md). A draft per list and network holds the
-- whole resulting list (6a's shape, so every reader stays as it is) and the operations that made it; publishing swaps
-- it in and moves the fused tags. Two columns, one index, the batch's `retirado` motive, the log's `fusiona` action
-- and the functions. No existing row changes.

alter table public.versiones_de_vocabulario
  add column cambios jsonb not null default '[]'::jsonb,
  -- Who published it; null for the 6a starting lists. No foreign key: the history outlives a removed user.
  add column aprobada_por uuid,
  add constraint versiones_de_vocabulario_cambios_check check (jsonb_typeof(cambios) = 'array');

create unique index vocabulario_un_borrador on public.versiones_de_vocabulario (lista, red) where estado = 'propuesta';

-- 6c-2's batch: a mark whose value the vigente list retired (or no longer has), between otro and gancho.
alter table public.lote_de_etiquetas_items drop constraint lote_de_etiquetas_items_motivo_check;
alter table public.lote_de_etiquetas_items add constraint lote_de_etiquetas_items_motivo_check
  check (motivo in ('sin_clasificar', 'otro', 'retirado', 'gancho', 'certeza_baja'));

-- 6c-1's log: a fused tag is the list moving it on publication, not Coni acting on it, so it has its own action and
-- 6c-3 can count or leave out fusions by `accion`. The other checks hold for it (antes and despues both set).
alter table public.correcciones_de_etiqueta drop constraint correcciones_de_etiqueta_accion_check;
alter table public.correcciones_de_etiqueta add constraint correcciones_de_etiqueta_accion_check
  check (accion in ('confirma', 'corrige', 'agrega', 'quita', 'fusiona'));

-- FUNCTIONS. All `create or replace`: a fix during development re-runs this part alone, never a reset.

-- público and dolor are one list per network; the rest one list for both.
create or replace function public.lista_valida(p_lista text, p_red text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(
    (p_lista in ('publico', 'dolor') and p_red in ('linkedin', 'instagram'))
    or (p_lista in ('tipo', 'evidencia', 'emocion', 'gancho') and p_red = 'todas'),
    false
  )
$$;

-- The marks that take their value from a list (6c-1's etiqueta_lista_de_campo, read the other way).
create or replace function public.lista_marcas(p_lista text) returns text[]
language sql immutable set search_path = '' as $$
  select case p_lista
    when 'dolor' then array['problema', 'solucion']
    when 'publico' then array['publico']
    when 'emocion' then array['emocion']
    else array[]::text[]
  end
$$;

create or replace function public.lista_tiene(p_valores jsonb, p_valor text) returns boolean
language sql immutable set search_path = '' as $$
  select exists (select 1 from jsonb_array_elements(p_valores) e where e->>'valor' = p_valor)
$$;

-- Like etiqueta_en_lista, on a list in hand: only a JSON `true` retires.
create or replace function public.lista_activo(p_valores jsonb, p_valor text) returns boolean
language sql immutable set search_path = '' as $$
  select exists (
    select 1 from jsonb_array_elements(p_valores) e
    where e->>'valor' = p_valor and e->'retirado' is distinct from 'true'::jsonb
  )
$$;

create or replace function public.lista_exigir(p_lista text, p_red text, p_solo_coni boolean) returns void
language plpgsql stable set search_path = '' as $$
begin
  if p_solo_coni and not public.es_coni() then
    raise exception using errcode = '42501', message = 'solo_coni_publica';
  end if;
  if not (public.es_coni() or public.es_mantenedor()) then
    raise exception using errcode = '42501', message = 'solo_coni_o_wav';
  end if;
  if not public.lista_valida(p_lista, p_red) then
    raise exception using errcode = '22023', message = 'lista_desconocida';
  end if;
end
$$;

-- A draft against the vigente list it was built on. Raises the first broken rule.
create or replace function public.lista_validar(
  p_lista text, p_red text, p_vigente jsonb, p_valores jsonb, p_cambios jsonb
) returns void
language plpgsql stable set search_path = '' as $$
declare
  c jsonb;
  v_accion text;
  v_valor text;
  v_destino text;
  v_protegidos constant text[] := array['otro', 'otra', 'sin_clasificar', 'informativa'];
begin
  if p_valores is null or jsonb_typeof(p_valores) <> 'array' then
    raise exception using errcode = '22023', message = 'valores_invalidos';
  end if;
  -- 6a's shape, one row per key, every key of the vigente list still there, the optional fields well typed.
  if not public.valores_de_vocabulario_validos(p_lista, p_valores)
     or (select count(*) from jsonb_array_elements(p_valores))
        <> (select count(distinct e->>'valor') from jsonb_array_elements(p_valores) e)
     or exists (select 1 from jsonb_array_elements(p_vigente) e where not public.lista_tiene(p_valores, e->>'valor'))
     or exists (
       select 1 from jsonb_array_elements(p_valores) e
       where jsonb_typeof(e->'retirado') not in ('boolean', 'null')
          or jsonb_typeof(e->'descripcion') not in ('string', 'null')
          or (e->>'activacion' is not null and e->>'activacion' not in ('alta', 'media', 'baja'))
     ) then
    raise exception using errcode = '22023', message = 'valores_invalidos';
  end if;
  if p_cambios is null or jsonb_typeof(p_cambios) <> 'array' then
    raise exception using errcode = '22023', message = 'cambios_invalidos';
  end if;

  for c in select value from jsonb_array_elements(p_cambios) loop
    if jsonb_typeof(c) <> 'object' then
      raise exception using errcode = '22023', message = 'cambios_invalidos';
    end if;
    v_accion := c->>'accion';
    v_valor := c->>'valor';
    v_destino := c->>'destino';
    -- One operation per value and kind; a retirement and a fusion are one kind (both take the value out).
    if v_accion is null or v_accion not in ('agrega', 'edita', 'retira', 'fusiona') or coalesce(v_valor, '') = ''
       or (v_accion <> 'fusiona' and v_destino is not null)
       or (v_accion <> 'agrega' and c ? 'marcas')
       or (
         select count(*) from jsonb_array_elements(p_cambios) x
         where x->>'valor' = v_valor
           and (x->>'accion' = v_accion or (x->>'accion' in ('retira', 'fusiona') and v_accion in ('retira', 'fusiona')))
       ) > 1 then
      raise exception using errcode = '22023', message = 'cambios_invalidos';
    end if;

    if v_accion = 'agrega' then
      if p_lista in ('tipo', 'evidencia') then
        raise exception using errcode = '22023', message = 'lista_cerrada';
      end if;
      -- A key never comes back with another meaning: not one this list ever had, not a fallback.
      if v_valor = any (v_protegidos || array['ninguno']) or exists (
           select 1 from public.versiones_de_vocabulario v, jsonb_array_elements(v.valores) e
           where v.lista = p_lista and v.red = p_red and v.estado <> 'propuesta' and e->>'valor' = v_valor
         ) then
        raise exception using errcode = '22023', message = 'valor_repetido';
      end if;
      if not public.lista_activo(p_valores, v_valor) then
        raise exception using errcode = '22023', message = 'valores_invalidos';
      end if;
      if c ? 'marcas' and (
           jsonb_typeof(c->'marcas') <> 'array' or exists (
             select 1 from jsonb_array_elements(c->'marcas') x
             where jsonb_typeof(x) <> 'string'
                or (x #>> '{}') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
           )
         ) then
        raise exception using errcode = '22023', message = 'cambios_invalidos';
      end if;
    elsif v_accion = 'edita' then
      if not public.lista_activo(p_vigente, v_valor) then
        raise exception using errcode = '22023', message = 'valor_desconocido';
      end if;
    else
      if v_valor = any (v_protegidos) then
        raise exception using errcode = '22023', message = 'valor_protegido';
      end if;
      if not public.lista_activo(p_vigente, v_valor) then
        raise exception using errcode = '22023', message = 'valor_desconocido';
      end if;
      if public.lista_activo(p_valores, v_valor) then
        raise exception using errcode = '22023', message = 'valores_invalidos';
      end if;
      if v_accion = 'fusiona' then
        if v_destino is null or v_destino = v_valor then
          raise exception using errcode = '22023', message = 'destino_invalido';
        end if;
        -- Before the target's own checks: in a chain the target is itself on its way out.
        if exists (
             select 1 from jsonb_array_elements(p_cambios) x
             where x->>'accion' = 'fusiona' and (x->>'valor' = v_destino or x->>'destino' = v_valor)
           ) then
          raise exception using errcode = '22023', message = 'fusion_en_cadena';
        end if;
        if v_destino in ('otro', 'otra', 'sin_clasificar') or not public.lista_activo(p_valores, v_destino) then
          raise exception using errcode = '22023', message = 'destino_invalido';
        end if;
      end if;
    end if;
  end loop;

  -- Nothing changes without its operation: a newly retired value has its retira or fusiona, a retired value stays
  -- retired (going back to a version is how one returns), a changed value has its edita, a new key its agrega.
  if exists (
       select 1 from jsonb_array_elements(p_vigente) e
       where public.lista_activo(p_vigente, e->>'valor') and not public.lista_activo(p_valores, e->>'valor')
         and not exists (
           select 1 from jsonb_array_elements(p_cambios) x
           where x->>'accion' in ('retira', 'fusiona') and x->>'valor' = e->>'valor'
         )
     )
     or exists (
       select 1 from jsonb_array_elements(p_vigente) e
       where not public.lista_activo(p_vigente, e->>'valor') and public.lista_activo(p_valores, e->>'valor')
     )
     or exists (
       select 1 from jsonb_array_elements(p_vigente) e
       join jsonb_array_elements(p_valores) n on n->>'valor' = e->>'valor'
       where (e - 'retirado') <> (n - 'retirado')
         and not exists (
           select 1 from jsonb_array_elements(p_cambios) x where x->>'accion' = 'edita' and x->>'valor' = e->>'valor'
         )
     )
     or exists (
       select 1 from jsonb_array_elements(p_valores) n
       where not public.lista_tiene(p_vigente, n->>'valor')
         and not exists (
           select 1 from jsonb_array_elements(p_cambios) x where x->>'accion' = 'agrega' and x->>'valor' = n->>'valor'
         )
     ) then
    raise exception using errcode = '22023', message = 'valores_invalidos';
  end if;
end
$$;

-- Coni or WAV: creates the list's draft from the vigente one, or replaces it. A draft left with no operation goes.
create or replace function public.guardar_borrador_de_lista(
  p_lista text, p_red text, p_valores jsonb, p_cambios jsonb, p_motivo text
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_vigente public.versiones_de_vocabulario;
  v_id integer;
begin
  perform public.lista_exigir(p_lista, p_red, false);
  -- Locking the vigente row serializes two saves of one list (the draft row may not exist yet).
  select * into v_vigente from public.versiones_de_vocabulario
  where lista = p_lista and red = p_red and estado = 'vigente'
  for update;
  if v_vigente.id is null then
    raise exception using errcode = 'P0002', message = 'sin_lista_vigente';
  end if;
  if p_cambios is not null and jsonb_typeof(p_cambios) = 'array' and jsonb_array_length(p_cambios) = 0 then
    delete from public.versiones_de_vocabulario where lista = p_lista and red = p_red and estado = 'propuesta';
    return null;
  end if;
  perform public.lista_validar(p_lista, p_red, v_vigente.valores, p_valores, p_cambios);
  update public.versiones_de_vocabulario
     set valores = p_valores, cambios = p_cambios, motivo = coalesce(btrim(p_motivo), '')
   where lista = p_lista and red = p_red and estado = 'propuesta'
  returning id into v_id;
  if v_id is null then
    insert into public.versiones_de_vocabulario (lista, red, nombre, motivo, valores, cambios, estado)
    values (
      p_lista, p_red, 'Cambios del ' || to_char(now() at time zone 'America/Santiago', 'DD-MM-YYYY'),
      coalesce(btrim(p_motivo), ''), p_valores, p_cambios, 'propuesta'
    )
    returning id into v_id;
  end if;
  return v_id;
end
$$;

create or replace function public.descartar_borrador_de_lista(p_lista text, p_red text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.lista_exigir(p_lista, p_red, false);
  delete from public.versiones_de_vocabulario where lista = p_lista and red = p_red and estado = 'propuesta';
end
$$;

-- Every tag of the list's value moves to the target with the new version, one 6c-1 log row each with `accion =
-- 'fusiona'`. Hidden claims too: the value is gone from the list for all of them.
create or replace function public.lista_fusionar(
  p_lista text, p_red text, p_valor text, p_destino text, p_version integer, p_por_que text
) returns integer
language plpgsql set search_path = '' as $$
declare
  n integer;
begin
  if p_lista in ('publico', 'dolor', 'emocion') then
    with movidas as (
      update public.afirmacion_marcas m set valor = p_destino, version_id = p_version
       where m.valor = p_valor and m.marca = any (public.lista_marcas(p_lista))
         and (p_lista = 'emocion' or m.red = p_red)
      returning m.id, m.afirmacion_id, m.marca, m.red, m.certeza
    ), registro as (
      insert into public.correcciones_de_etiqueta
        (afirmacion_id, campo, red, accion, antes, despues, por_que, certeza_antes, version_id, marca_id)
      select afirmacion_id, marca, red, 'fusiona', p_valor, p_destino, p_por_que, certeza, p_version, id from movidas
      returning 1
    )
    select count(*) into n from registro;
  elsif p_lista = 'gancho' then
    with movidos as (
      update public.ganchos g set tipo = p_destino, version_id = p_version
       where g.tipo = p_valor
      returning g.afirmacion_id, g.certeza
    ), registro as (
      insert into public.correcciones_de_etiqueta
        (afirmacion_id, campo, red, accion, antes, despues, por_que, certeza_antes, version_id)
      select afirmacion_id, 'tipo_de_gancho', 'todas', 'fusiona', p_valor, p_destino, p_por_que, certeza, p_version
        from movidos
      returning 1
    )
    select count(*) into n from registro;
  elsif p_lista = 'tipo' then
    with movidas as (
      update public.afirmaciones a set tipo = p_destino where a.tipo = p_valor returning a.id
    ), registro as (
      insert into public.correcciones_de_etiqueta (afirmacion_id, campo, red, accion, antes, despues, por_que, version_id)
      select id, 'tipo', 'todas', 'fusiona', p_valor, p_destino, p_por_que, p_version from movidas
      returning 1
    )
    select count(*) into n from registro;
  else
    with movidas as (
      update public.afirmaciones a set evidencia = p_destino where a.evidencia = p_valor returning a.id
    ), registro as (
      insert into public.correcciones_de_etiqueta (afirmacion_id, campo, red, accion, antes, despues, por_que, version_id)
      select id, 'evidencia', 'todas', 'fusiona', p_valor, p_destino, p_por_que, p_version from movidas
      returning 1
    )
    select count(*) into n from registro;
  end if;
  return n;
end
$$;

-- The marks chosen in «Lo que no calzó» that are still undecided move through corregir_etiqueta, as Coni's correction.
-- One she decided meanwhile, one hidden or of another list stays where it is.
create or replace function public.lista_asignar(p_lista text, p_red text, p_marcas uuid[], p_valor text)
returns integer
language plpgsql set search_path = '' as $$
declare
  m public.afirmacion_marcas;
  n integer := 0;
begin
  for m in
    select mk.* from public.afirmacion_marcas mk
    join public.afirmaciones a on a.id = mk.afirmacion_id and not a.excluida and not a.etiquetas_antiguas
    join public.materiales_visibles mv on mv.id = a.material_id
    where mk.id = any (p_marcas) and mk.valor in ('otro', 'otra') and mk.origen <> 'coni' and mk.red <> 'todas'
      and mk.marca = any (public.lista_marcas(p_lista)) and (p_lista = 'emocion' or mk.red = p_red)
    order by mk.id
  loop
    perform public.corregir_etiqueta(m.afirmacion_id, m.marca, m.red, p_valor, m.frase, null, m.id);
    n := n + 1;
  end loop;
  return n;
end
$$;

-- Coni only. In one transaction: the vigente version steps down, the draft steps up, then each operation runs in the
-- draft's order. Answers how many tags each operation moved.
create or replace function public.publicar_lista(p_lista text, p_red text, p_motivo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_vigente public.versiones_de_vocabulario;
  v_borrador public.versiones_de_vocabulario;
  v_motivo text := nullif(btrim(p_motivo), '');
  v_por_que text := 'Fusión al publicar la lista ' || p_lista || case when p_red = 'todas' then '' else ' de ' || p_red end;
  v_resultado jsonb := '[]'::jsonb;
  c jsonb;
  v_movidas integer;
begin
  perform public.lista_exigir(p_lista, p_red, true);
  select * into v_vigente from public.versiones_de_vocabulario
  where lista = p_lista and red = p_red and estado = 'vigente'
  for update;
  select * into v_borrador from public.versiones_de_vocabulario
  where lista = p_lista and red = p_red and estado = 'propuesta'
  for update;
  if v_borrador.id is null then
    raise exception using errcode = 'P0002', message = 'sin_borrador';
  end if;
  if v_motivo is null then
    raise exception using errcode = '22023', message = 'falta_motivo';
  end if;
  perform public.lista_validar(p_lista, p_red, v_vigente.valores, v_borrador.valores, v_borrador.cambios);

  -- The unique vigente index is checked per statement: the old version steps down before the draft steps up.
  update public.versiones_de_vocabulario set estado = 'anterior' where id = v_vigente.id;
  update public.versiones_de_vocabulario
     set estado = 'vigente', motivo = v_motivo, aprobada_en = now(), aprobada_por = auth.uid()
   where id = v_borrador.id;

  for c in select value from jsonb_array_elements(v_borrador.cambios) loop
    v_movidas := 0;
    if c->>'accion' = 'fusiona' then
      v_movidas := public.lista_fusionar(p_lista, p_red, c->>'valor', c->>'destino', v_borrador.id, v_por_que);
    elsif c->>'accion' = 'agrega' and jsonb_typeof(c->'marcas') = 'array' then
      v_movidas := public.lista_asignar(
        p_lista, p_red, array(select x::uuid from jsonb_array_elements_text(c->'marcas') x), c->>'valor'
      );
    end if;
    v_resultado := v_resultado || jsonb_build_array(jsonb_build_object(
      'accion', c->>'accion', 'valor', c->>'valor', 'destino', c->'destino', 'movidas', v_movidas
    ));
  end loop;
  return v_resultado;
end
$$;

-- Coni only: an older version is approved again and the current one steps down. Tags a fusion moved stay moved. Not
-- while the list has a draft: it was built on the current version.
create or replace function public.volver_a_version(p_version_id integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_objetivo public.versiones_de_vocabulario;
begin
  if not public.es_coni() then
    raise exception using errcode = '42501', message = 'solo_coni_publica';
  end if;
  select * into v_objetivo from public.versiones_de_vocabulario where id = p_version_id;
  if v_objetivo.id is null or v_objetivo.estado <> 'anterior' then
    raise exception using errcode = '22023', message = 'version_no_disponible';
  end if;
  -- The vigente row first, as publicar_lista: two returns of one list wait on each other.
  perform 1 from public.versiones_de_vocabulario
  where lista = v_objetivo.lista and red = v_objetivo.red and estado = 'vigente'
  for update;
  select * into v_objetivo from public.versiones_de_vocabulario where id = p_version_id for update;
  if v_objetivo.estado <> 'anterior' then
    raise exception using errcode = '22023', message = 'version_no_disponible';
  end if;
  if exists (
       select 1 from public.versiones_de_vocabulario
       where lista = v_objetivo.lista and red = v_objetivo.red and estado = 'propuesta'
     ) then
    raise exception using errcode = '22023', message = 'hay_borrador';
  end if;
  update public.versiones_de_vocabulario set estado = 'anterior'
   where lista = v_objetivo.lista and red = v_objetivo.red and estado = 'vigente';
  update public.versiones_de_vocabulario set estado = 'vigente', aprobada_en = now(), aprobada_por = auth.uid()
   where id = v_objetivo.id;
end
$$;

-- Coni only: otro or otra marks to a vigente value, each through corregir_etiqueta (its checks and its log).
create or replace function public.asignar_otro(p_marcas uuid[], p_valor text) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  m public.afirmacion_marcas;
  n integer := 0;
begin
  if not public.es_coni() then
    raise exception using errcode = '42501', message = 'solo_coni_corrige';
  end if;
  if p_marcas is null or cardinality(p_marcas) = 0 then
    raise exception using errcode = '22023', message = 'sin_marcas';
  end if;
  if p_valor is null or p_valor in ('otro', 'otra') then
    raise exception using errcode = '22023', message = 'valor_fuera_de_lista';
  end if;
  for m in select * from public.afirmacion_marcas where id = any (p_marcas) order by id loop
    if m.valor not in ('otro', 'otra') then
      raise exception using errcode = '22023', message = 'no_es_otro';
    end if;
    perform public.corregir_etiqueta(m.afirmacion_id, m.marca, m.red, p_valor, m.frase, null, m.id);
    n := n + 1;
  end loop;
  if n <> (select count(distinct x) from unnest(p_marcas) x) then
    raise exception using errcode = 'P0002', message = 'sin_marca';
  end if;
  return n;
end
$$;

-- Coni only: «Otro está bien» for several marks, each through confirmar_etiqueta.
create or replace function public.confirmar_otros(p_marcas uuid[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  m public.afirmacion_marcas;
  n integer := 0;
begin
  if not public.es_coni() then
    raise exception using errcode = '42501', message = 'solo_coni_corrige';
  end if;
  if p_marcas is null or cardinality(p_marcas) = 0 then
    raise exception using errcode = '22023', message = 'sin_marcas';
  end if;
  for m in select * from public.afirmacion_marcas where id = any (p_marcas) order by id loop
    if m.valor not in ('otro', 'otra') then
      raise exception using errcode = '22023', message = 'no_es_otro';
    end if;
    perform public.confirmar_etiqueta(m.afirmacion_id, m.marca, m.red, m.id);
    n := n + 1;
  end loop;
  if n <> (select count(distinct x) from unnest(p_marcas) x) then
    raise exception using errcode = 'P0002', message = 'sin_marca';
  end if;
  return n;
end
$$;

-- How many tags carry each value: what a fusion would move, hidden claims included.
create or replace function public.usos_de_lista(p_lista text, p_red text)
returns table (valor text, usos integer)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform public.lista_exigir(p_lista, p_red, false);
  return query
  select x.valor, count(*)::integer
  from (
    select m.valor from public.afirmacion_marcas m
     where m.marca = any (public.lista_marcas(p_lista)) and (p_lista = 'emocion' or m.red = p_red)
    union all
    select g.tipo from public.ganchos g where p_lista = 'gancho'
    union all
    select a.tipo from public.afirmaciones a where p_lista = 'tipo'
    union all
    select a.evidencia from public.afirmaciones a where p_lista = 'evidencia'
  ) x
  group by x.valor;
end
$$;

-- «Lo que no calzó»: otro and otra marks Coni has not decided, on visible new claims, with the list they belong to.
create or replace function public.lo_que_no_calzo()
returns table (
  marca_id uuid, afirmacion_id uuid, lista text, red text, marca text, red_de_marca text, frase text, por_que text,
  texto text, creada_en timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not (public.es_coni() or public.es_mantenedor()) then
    raise exception using errcode = '42501', message = 'solo_coni_o_wav';
  end if;
  return query
  select mk.id, a.id, public.etiqueta_lista_de_campo(mk.marca),
         case when mk.marca = 'emocion' then 'todas' else mk.red end,
         mk.marca, mk.red, mk.frase, mk.por_que, a.texto, mk.creada_en
  from public.afirmacion_marcas mk
  join public.afirmaciones a on a.id = mk.afirmacion_id and not a.excluida and not a.etiquetas_antiguas
  join public.materiales_visibles m on m.id = a.material_id
  where mk.valor in ('otro', 'otra') and mk.origen <> 'coni' and mk.red <> 'todas'
    and mk.marca in ('problema', 'solucion', 'emocion', 'publico')
  order by mk.creada_en, mk.id;
end
$$;

-- 20261114000900's etiquetas_dudosas with one more motive: a mark whose value is retired in (or gone from) the vigente
-- list. Never Coni's, as before; dato and caso have no list.
create or replace function public.etiquetas_dudosas()
returns table (afirmacion_id uuid, campo text, red text, marca_id uuid, motivo text, creada_en timestamptz)
language sql stable security definer set search_path = '' as $$
  with visibles as (
    select a.id, a.tipo, a.evidencia, a.etiquetas_antiguas, a.creada_en
    from public.afirmaciones a
    join public.materiales_visibles m on m.id = a.material_id
    where not a.excluida
  ),
  marcas as (
    select mk.*,
           public.etiqueta_lista_de_campo(mk.marca) is not null
           and mk.valor not in ('sin_clasificar', 'otro', 'otra')
           and not public.etiqueta_en_lista(
             public.etiqueta_version_vigente(public.etiqueta_lista_de_campo(mk.marca), mk.red), mk.valor
           ) as retirada
    from public.afirmacion_marcas mk
    where mk.origen <> 'coni' and (mk.marca in ('dato', 'caso')) = (mk.red = 'todas')
  )
  select v.id, 'tipo'::text, 'todas'::text, null::uuid, 'sin_clasificar'::text, v.creada_en
  from visibles v where v.tipo = 'sin_clasificar'
  union all
  select v.id, 'evidencia', 'todas', null, 'sin_clasificar', v.creada_en
  from visibles v where v.evidencia = 'sin_clasificar'
  union all
  select v.id, mk.marca, mk.red, mk.id,
         case when mk.valor = 'sin_clasificar' then 'sin_clasificar'
              when mk.valor in ('otro', 'otra') then 'otro'
              when mk.retirada then 'retirado'
              else 'certeza_baja' end,
         v.creada_en
  from visibles v
  join marcas mk on mk.afirmacion_id = v.id
  where not v.etiquetas_antiguas
    and (mk.valor in ('sin_clasificar', 'otro', 'otra') or mk.retirada or mk.certeza = 'baja')
  union all
  select v.id, 'tipo_de_gancho', 'todas', null, 'gancho', v.creada_en
  from visibles v
  join public.ganchos g on g.afirmacion_id = v.id
  where g.certeza <> 'alta' and g.origen <> 'coni'
$$;

-- 20261114000900's filler, with `retirado` after `otro` in the motive order.
create or replace function public.llenar_lote_de_etiquetas(p_lote uuid, p_semana date) returns void
language sql security definer set search_path = '' as $$
  with dudosas as (
    select * from public.etiquetas_dudosas()
  ),
  anterior as (
    select i.posicion, i.afirmacion_id, i.campo, i.red, i.marca_id
    from public.lote_de_etiquetas_items i
    where i.lote_id = (
      select l.id from public.lotes_de_etiquetas l where l.semana < p_semana order by l.semana desc limit 1
    )
  ),
  candidatos as (
    select 0 as prioridad, a.posicion::integer as orden, d.creada_en,
           d.afirmacion_id, d.campo, d.red, d.marca_id, d.motivo
    from anterior a
    join dudosas d on d.afirmacion_id = a.afirmacion_id and d.campo = a.campo and d.red = a.red
      and d.marca_id is not distinct from a.marca_id
    union all
    select 1, array_position(array['sin_clasificar', 'otro', 'retirado', 'gancho', 'certeza_baja'], d.motivo),
           d.creada_en, d.afirmacion_id, d.campo, d.red, d.marca_id, d.motivo
    from dudosas d
  ),
  uno_por_afirmacion as (
    select distinct on (c.afirmacion_id) c.*
    from candidatos c
    order by c.afirmacion_id, c.prioridad, c.orden,
      array_position(
        array['tipo', 'evidencia', 'problema', 'solucion', 'emocion', 'publico', 'dato', 'caso', 'tipo_de_gancho'],
        c.campo
      ),
      c.red, c.marca_id
  ),
  elegidos as (
    select u.* from uno_por_afirmacion u
    order by u.prioridad, u.orden, u.creada_en, u.afirmacion_id
    limit 5
  )
  insert into public.lote_de_etiquetas_items (lote_id, posicion, afirmacion_id, campo, red, marca_id, motivo)
  select p_lote, (row_number() over (order by e.prioridad, e.orden, e.creada_en, e.afirmacion_id))::smallint,
         e.afirmacion_id, e.campo, e.red, e.marca_id, e.motivo
  from elegidos e
$$;

-- The helpers run only inside the functions below (as their owner).
revoke execute on function
  public.lista_valida(text, text),
  public.lista_marcas(text),
  public.lista_tiene(jsonb, text),
  public.lista_activo(jsonb, text),
  public.lista_exigir(text, text, boolean),
  public.lista_validar(text, text, jsonb, jsonb, jsonb),
  public.lista_fusionar(text, text, text, text, integer, text),
  public.lista_asignar(text, text, uuid[], text),
  public.etiquetas_dudosas(),
  public.llenar_lote_de_etiquetas(uuid, date)
from public, anon, authenticated;
revoke execute on function
  public.guardar_borrador_de_lista(text, text, jsonb, jsonb, text),
  public.descartar_borrador_de_lista(text, text),
  public.publicar_lista(text, text, text),
  public.volver_a_version(integer),
  public.asignar_otro(uuid[], text),
  public.confirmar_otros(uuid[]),
  public.usos_de_lista(text, text),
  public.lo_que_no_calzo()
from public, anon;
grant execute on function
  public.guardar_borrador_de_lista(text, text, jsonb, jsonb, text),
  public.descartar_borrador_de_lista(text, text),
  public.publicar_lista(text, text, text),
  public.volver_a_version(integer),
  public.asignar_otro(uuid[], text),
  public.confirmar_otros(uuid[]),
  public.usos_de_lista(text, text),
  public.lo_que_no_calzo()
to authenticated;
