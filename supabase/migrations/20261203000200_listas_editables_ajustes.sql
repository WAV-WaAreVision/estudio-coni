-- Change 6d, review of 20261203000100: a fusion never leaves a claim with one value twice and keeps a fused hook type
-- in Coni's «Mis tipos»; an untouched value with an explicit null is not an edit; a save refuses a draft that changed
-- under it; the list locks no longer block the inserts that reference a version; two concurrent returns, or a save
-- behind a publication, refuse cleanly; the otro marks are locked before they are checked. No row changes.

-- Unchanged but for the edit test: an explicit null and a missing field mean the same (the app drops nulls), so both
-- sides are compared without them. Nulls are still accepted.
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
       where jsonb_strip_nulls(e - 'retirado') <> jsonb_strip_nulls(n - 'retirado')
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

-- One more argument: how many operations the draft had when the edit was read (0 with no draft). The function's
-- arguments change, so the old one goes.
drop function public.guardar_borrador_de_lista(text, text, jsonb, jsonb, text);

-- Coni or WAV: creates the list's draft from the vigente one, or replaces it. A draft left with no operation goes.
-- The operation count is the draft's fingerprint: every action adds an operation except an edit of a value already
-- edited (or added) in the draft, so two such edits at once can still overwrite each other. Accepted: Coni is one
-- person editing one list.
create function public.guardar_borrador_de_lista(
  p_lista text, p_red text, p_valores jsonb, p_cambios jsonb, p_motivo text, p_base_cambios integer
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_vigente public.versiones_de_vocabulario;
  v_id integer;
begin
  perform public.lista_exigir(p_lista, p_red, false);
  -- Locking the vigente row serializes two saves of one list (the draft row may not exist yet). `no key update`, so
  -- an extraction or a correction inserting a row that references this version is not blocked.
  select * into v_vigente from public.versiones_de_vocabulario
  where lista = p_lista and red = p_red and estado = 'vigente'
  for no key update;
  -- Also a save that waited behind a publication or a return: the row it waited on is no longer vigente.
  if v_vigente.id is null then
    raise exception using errcode = 'P0002', message = 'sin_lista_vigente';
  end if;
  if p_base_cambios is distinct from coalesce((
       select jsonb_array_length(v.cambios) from public.versiones_de_vocabulario v
       where v.lista = p_lista and v.red = p_red and v.estado = 'propuesta'
     ), 0) then
    raise exception using errcode = '40001', message = 'borrador_cambiado';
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

-- Every tag of the list's value moves to the target with the new version, one 6c-1 log row each with `accion =
-- 'fusiona'`. Hidden claims too: the value is gone from the list for all of them.
-- A mark written by an extraction that read the list before the publication lands after this ran, still on the
-- fused-away value: it stays there and reaches the weekly batch as `retirado`, where Coni decides it. Accepted.
create or replace function public.lista_fusionar(
  p_lista text, p_red text, p_valor text, p_destino text, p_version integer, p_por_que text
) returns integer
language plpgsql set search_path = '' as $$
declare
  m public.afirmacion_marcas;
  n integer := 0;
begin
  if p_lista in ('publico', 'dolor', 'emocion') then
    for m in
      select mk.* from public.afirmacion_marcas mk
       where mk.valor = p_valor and mk.marca = any (public.lista_marcas(p_lista))
         and (p_lista = 'emocion' or mk.red = p_red)
       order by mk.id
       for update
    loop
      -- A claim that already has the target in this field and network keeps that mark and this one goes, so no claim
      -- carries one value twice (two marks of the fused value leave one). Its log row keeps the removed mark's id, as
      -- 6c-2's `quita` does; the log has no foreign key to the marks, and a batch item on it is left done (set null).
      if exists (
           select 1 from public.afirmacion_marcas o
           where o.afirmacion_id = m.afirmacion_id and o.marca = m.marca and o.red = m.red
             and o.valor = p_destino and o.id <> m.id
         ) then
        delete from public.afirmacion_marcas where id = m.id;
      else
        update public.afirmacion_marcas set valor = p_destino, version_id = p_version where id = m.id;
      end if;
      insert into public.correcciones_de_etiqueta
        (afirmacion_id, campo, red, accion, antes, despues, por_que, certeza_antes, version_id, marca_id)
      values (m.afirmacion_id, m.marca, m.red, 'fusiona', p_valor, p_destino, p_por_que, m.certeza, p_version, m.id);
      n := n + 1;
    end loop;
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
    -- «Mis tipos» follows the fusion: the target takes the fused type's place, once, in her order.
    update public.ajustes
       set tipos_de_gancho_preferidos = array(
         select t from unnest(array_replace(tipos_de_gancho_preferidos, p_valor, p_destino)) with ordinality u(t, o)
         group by t
         order by min(o)
       )
     where p_valor = any (tipos_de_gancho_preferidos);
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
-- One she decided meanwhile, one hidden or of another list stays where it is. Locked first, so the check below reads
-- what a concurrent decision committed.
create or replace function public.lista_asignar(p_lista text, p_red text, p_marcas uuid[], p_valor text)
returns integer
language plpgsql set search_path = '' as $$
declare
  m public.afirmacion_marcas;
  n integer := 0;
begin
  perform 1 from public.afirmacion_marcas where id = any (p_marcas) order by id for update;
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
-- draft's order. Answers how many tags each operation moved. The locks are `no key update`, as in the save.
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
  for no key update;
  if v_vigente.id is null then
    raise exception using errcode = 'P0002', message = 'sin_lista_vigente';
  end if;
  select * into v_borrador from public.versiones_de_vocabulario
  where lista = p_lista and red = p_red and estado = 'propuesta'
  for no key update;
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
  v_vigente public.versiones_de_vocabulario;
begin
  if not public.es_coni() then
    raise exception using errcode = '42501', message = 'solo_coni_publica';
  end if;
  select * into v_objetivo from public.versiones_de_vocabulario where id = p_version_id;
  if v_objetivo.id is null or v_objetivo.estado <> 'anterior' then
    raise exception using errcode = '22023', message = 'version_no_disponible';
  end if;
  -- The vigente row first, as publicar_lista: two returns of one list wait on each other, and the one that waited
  -- finds the row it waited on no longer vigente. It refuses instead of stepping down a version it never read.
  select * into v_vigente from public.versiones_de_vocabulario
  where lista = v_objetivo.lista and red = v_objetivo.red and estado = 'vigente'
  for no key update;
  if v_vigente.id is null then
    raise exception using errcode = 'P0002', message = 'sin_lista_vigente';
  end if;
  select * into v_objetivo from public.versiones_de_vocabulario where id = p_version_id for no key update;
  if v_objetivo.estado <> 'anterior' then
    raise exception using errcode = '22023', message = 'version_no_disponible';
  end if;
  if exists (
       select 1 from public.versiones_de_vocabulario
       where lista = v_objetivo.lista and red = v_objetivo.red and estado = 'propuesta'
     ) then
    raise exception using errcode = '22023', message = 'hay_borrador';
  end if;
  update public.versiones_de_vocabulario set estado = 'anterior' where id = v_vigente.id;
  update public.versiones_de_vocabulario set estado = 'vigente', aprobada_en = now(), aprobada_por = auth.uid()
   where id = v_objetivo.id;
end
$$;

-- Coni only: otro or otra marks to a vigente value, each through corregir_etiqueta (its checks and its log). Locked
-- before the check, so a mark a concurrent action moved off otro is refused, not corrected from its new value.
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
  perform 1 from public.afirmacion_marcas where id = any (p_marcas) order by id for update;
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

-- Coni only: «Otro está bien» for several marks, each through confirmar_etiqueta. Locked before the check, as above.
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
  perform 1 from public.afirmacion_marcas where id = any (p_marcas) order by id for update;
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

-- As 20261203000100: the helpers run only inside the functions (as their owner); the app's functions only for a
-- session. `create or replace` keeps a function's grants; the save is new, so it gets them here.
revoke execute on function
  public.lista_validar(text, text, jsonb, jsonb, jsonb),
  public.lista_fusionar(text, text, text, text, integer, text),
  public.lista_asignar(text, text, uuid[], text)
from public, anon, authenticated;
revoke execute on function
  public.guardar_borrador_de_lista(text, text, jsonb, jsonb, text, integer),
  public.publicar_lista(text, text, text),
  public.volver_a_version(integer),
  public.asignar_otro(uuid[], text),
  public.confirmar_otros(uuid[])
from public, anon;
grant execute on function
  public.guardar_borrador_de_lista(text, text, jsonb, jsonb, text, integer),
  public.publicar_lista(text, text, text),
  public.volver_a_version(integer),
  public.asignar_otro(uuid[], text),
  public.confirmar_otros(uuid[])
to authenticated;
