-- Change 21b: «Combinar» from a suggestion records it. Dropped and recreated: `create or replace` with a new defaulted
-- parameter would add an overload and make the three-argument calls ambiguous. Same grants as 20261208000300.
drop function public.pedir_combinacion(uuid[], text, uuid);

create function public.pedir_combinacion(
  p_temas uuid[], p_entrada text, p_idea_origen uuid default null, p_sugerencia uuid default null
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_temas uuid[];
  v_sugeridos uuid[];
  v_combinacion uuid;
  v_ronda uuid;
begin
  if not public.es_coni() then
    raise exception using errcode = '42501', message = 'sin_permiso';
  end if;
  select array_agg(id order by orden) into v_temas
    from (
      select distinct on (coalesce(t.fusionado_en, t.id)) coalesce(t.fusionado_en, t.id) as id, p.orden
        from unnest(p_temas) with ordinality as p (id, orden)
        join public.temas t on t.id = p.id
       order by coalesce(t.fusionado_en, t.id), p.orden
    ) resueltos;
  if v_temas is null or cardinality(v_temas) not between 2 and 3 or cardinality(p_temas) > 3 then
    raise exception 'temas_invalidos';
  end if;

  if p_sugerencia is not null then
    perform 1 from public.taller_sugerencias where id = p_sugerencia and estado = 'nueva' for update;
    if not found then
      raise exception 'sugerencia_no_disponible';
    end if;
    -- Its two topics must be picked (resolved as the selection is); a third topic beside them is fine. Two distinct
    -- topics must survive: a deleted one drops out of the join and one merged into the other collapses the pair.
    select array_agg(distinct coalesce(t.fusionado_en, t.id)) into v_sugeridos
      from public.taller_sugerencias s
      cross join unnest(s.temas) as x (id)
      join public.temas t on t.id = x.id
     where s.id = p_sugerencia;
    if v_sugeridos is null or cardinality(v_sugeridos) <> 2 or not (v_temas @> v_sugeridos) then
      raise exception 'sugerencia_no_disponible';
    end if;
  end if;

  insert into public.combinaciones (temas, entrada, propuesta_por, idea_origen, sugerencia_id, creada_por)
  values (
    v_temas,
    case when p_sugerencia is null then p_entrada else 'sugerencia' end,
    case when p_sugerencia is null then 'coni' else 'sugerencia' end,
    p_idea_origen, p_sugerencia, auth.uid()
  )
  returning id into v_combinacion;
  if p_sugerencia is not null then
    update public.taller_sugerencias set estado = 'combinada' where id = p_sugerencia;
  end if;
  insert into public.rondas_taller (combinacion_id, numero) values (v_combinacion, 1) returning id into v_ronda;
  return jsonb_build_object('combinacion_id', v_combinacion, 'ronda_id', v_ronda);
end;
$$;

revoke execute on function public.pedir_combinacion(uuid[], text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.pedir_combinacion(uuid[], text, uuid, uuid) to authenticated;
