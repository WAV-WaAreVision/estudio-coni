-- Change 6d, second review. The draft's fingerprint was its operation count, which can stay the same or come back to an
-- earlier number while the draft changes: retiring a value added in the draft drops its agrega, and editing a value
-- already edited or added adds nothing. A stale tab could then save over, publish or discard changes it never showed.
-- Now every save gives the draft a revision no draft of any list had before (a sequence), so a revision names one
-- exact draft: a discarded or emptied draft created again never repeats one either. Save, publish and discard take the
-- revision the screen showed (0 = no draft) and compare it under the list's lock; a mismatch is `borrador_cambiado`.

create sequence public.versiones_de_vocabulario_revision as integer;
-- Only the save below draws from it, as its owner.
revoke all on sequence public.versiones_de_vocabulario_revision from public, anon, authenticated;

-- 0 on every version no save wrote (the 6a starting lists); a published draft keeps its last revision.
alter table public.versiones_de_vocabulario add column revision integer not null default 0;
update public.versiones_de_vocabulario
   set revision = nextval('public.versiones_de_vocabulario_revision')
 where estado = 'propuesta';

drop function public.guardar_borrador_de_lista(text, text, jsonb, jsonb, text, integer);

-- Coni or WAV: creates the list's draft from the vigente one, or replaces it, with a new revision. A draft left with no
-- operation goes. `p_revision` is the draft the edit was built on (0 with none): any other save since, by another tab
-- or by WAV, refuses it.
create function public.guardar_borrador_de_lista(
  p_lista text, p_red text, p_valores jsonb, p_cambios jsonb, p_motivo text, p_revision integer
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_vigente public.versiones_de_vocabulario;
  v_revision integer;
  v_id integer;
begin
  perform public.lista_exigir(p_lista, p_red, false);
  -- Locking the vigente row serializes saves, publications and discards of one list (the draft row may not exist yet).
  -- `no key update`, so an extraction or a correction inserting a row that references this version is not blocked.
  select * into v_vigente from public.versiones_de_vocabulario
  where lista = p_lista and red = p_red and estado = 'vigente'
  for no key update;
  -- Also a save that waited behind a publication or a return: the row it waited on is no longer vigente.
  if v_vigente.id is null then
    raise exception using errcode = 'P0002', message = 'sin_lista_vigente';
  end if;
  if p_revision is distinct from coalesce((
       select v.revision from public.versiones_de_vocabulario v
       where v.lista = p_lista and v.red = p_red and v.estado = 'propuesta'
     ), 0) then
    raise exception using errcode = '40001', message = 'borrador_cambiado';
  end if;
  if p_cambios is not null and jsonb_typeof(p_cambios) = 'array' and jsonb_array_length(p_cambios) = 0 then
    delete from public.versiones_de_vocabulario where lista = p_lista and red = p_red and estado = 'propuesta';
    return null;
  end if;
  perform public.lista_validar(p_lista, p_red, v_vigente.valores, p_valores, p_cambios);
  v_revision := nextval('public.versiones_de_vocabulario_revision');
  update public.versiones_de_vocabulario
     set valores = p_valores, cambios = p_cambios, motivo = coalesce(btrim(p_motivo), ''), revision = v_revision
   where lista = p_lista and red = p_red and estado = 'propuesta'
  returning id into v_id;
  if v_id is null then
    insert into public.versiones_de_vocabulario (lista, red, nombre, motivo, valores, cambios, estado, revision)
    values (
      p_lista, p_red, 'Cambios del ' || to_char(now() at time zone 'America/Santiago', 'DD-MM-YYYY'),
      coalesce(btrim(p_motivo), ''), p_valores, p_cambios, 'propuesta', v_revision
    )
    returning id into v_id;
  end if;
  return v_id;
end
$$;

drop function public.descartar_borrador_de_lista(text, text);

-- Coni or WAV. Locks the vigente row first, as the save and the publication do: a discard waits for a save in progress
-- and then reads its draft, and a save waiting behind a discard finds no draft and is refused (before, it found the
-- deleted row gone and inserted the discarded operations again). `p_revision` is the draft the banner showed; null
-- skips the check (WAV's SQL).
create function public.descartar_borrador_de_lista(p_lista text, p_red text, p_revision integer default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_vigente integer;
begin
  perform public.lista_exigir(p_lista, p_red, false);
  select id into v_vigente from public.versiones_de_vocabulario
  where lista = p_lista and red = p_red and estado = 'vigente'
  for no key update;
  if v_vigente is null then
    raise exception using errcode = 'P0002', message = 'sin_lista_vigente';
  end if;
  if p_revision is not null and p_revision is distinct from coalesce((
       select v.revision from public.versiones_de_vocabulario v
       where v.lista = p_lista and v.red = p_red and v.estado = 'propuesta'
     ), 0) then
    raise exception using errcode = '40001', message = 'borrador_cambiado';
  end if;
  delete from public.versiones_de_vocabulario where lista = p_lista and red = p_red and estado = 'propuesta';
end
$$;

drop function public.publicar_lista(text, text, text, integer);

-- Coni only. In one transaction: the vigente version steps down, the draft steps up, then each operation runs in the
-- draft's order. Answers how many tags each operation moved. `p_revision` is the draft the banner showed, checked under
-- the draft's lock; null skips it (WAV's SQL and the tests publish what is there).
create function public.publicar_lista(p_lista text, p_red text, p_motivo text, p_revision integer default null)
returns jsonb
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
  -- The vigente row first, as the save: a publication waits for a save in progress and then reads its draft.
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
  if p_revision is not null and p_revision <> v_borrador.revision then
    raise exception using errcode = '40001', message = 'borrador_cambiado';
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

-- Every tag of the list's value moves to the target with the new version, one 6c-1 log row each with `accion =
-- 'fusiona'`. Hidden claims too: the value is gone from the list for all of them. As 20261203000200, except who keeps
-- the claim's one mark when it already has the target in that field and network: before, always the target's mark.
-- Now a fused mark that is Coni's decision (`origen = 'coni'`) keeps it over a target mark that is not, moving to the
-- target and taking the other's place; otherwise the fused one goes. Either way its log row keeps the fused mark's id.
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
      -- No claim carries one value twice (two marks of the fused value leave one). A removed mark's log rows keep its
      -- id, as 6c-2's `quita` does; the log has no foreign key to the marks, and a batch item on it is left done (set
      -- null).
      if not exists (
           select 1 from public.afirmacion_marcas o
           where o.afirmacion_id = m.afirmacion_id and o.marca = m.marca and o.red = m.red
             and o.valor = p_destino and o.id <> m.id
         ) then
        update public.afirmacion_marcas set valor = p_destino, version_id = p_version where id = m.id;
      elsif m.origen = 'coni' and not exists (
           select 1 from public.afirmacion_marcas o
           where o.afirmacion_id = m.afirmacion_id and o.marca = m.marca and o.red = m.red
             and o.valor = p_destino and o.id <> m.id and o.origen = 'coni'
         ) then
        delete from public.afirmacion_marcas o
         where o.afirmacion_id = m.afirmacion_id and o.marca = m.marca and o.red = m.red
           and o.valor = p_destino and o.id <> m.id;
        update public.afirmacion_marcas set valor = p_destino, version_id = p_version where id = m.id;
      else
        delete from public.afirmacion_marcas where id = m.id;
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

-- As 20261203000100 and 000200: the app's functions only for a session.
revoke execute on function
  public.guardar_borrador_de_lista(text, text, jsonb, jsonb, text, integer),
  public.descartar_borrador_de_lista(text, text, integer),
  public.publicar_lista(text, text, text, integer)
from public, anon;
grant execute on function
  public.guardar_borrador_de_lista(text, text, jsonb, jsonb, text, integer),
  public.descartar_borrador_de_lista(text, text, integer),
  public.publicar_lista(text, text, text, integer)
to authenticated;
