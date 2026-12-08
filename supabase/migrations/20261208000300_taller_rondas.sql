-- Rounds of the Taller. Coni asks (definer, es_coni only); the task stores with the service role.

create function public.pedir_combinacion(p_temas uuid[], p_entrada text, p_idea_origen uuid default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_temas uuid[];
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
  insert into public.combinaciones (temas, entrada, idea_origen, creada_por)
  values (v_temas, p_entrada, p_idea_origen, auth.uid())
  returning id into v_combinacion;
  insert into public.rondas_taller (combinacion_id, numero) values (v_combinacion, 1) returning id into v_ronda;
  return jsonb_build_object('combinacion_id', v_combinacion, 'ronda_id', v_ronda);
end;
$$;

create function public.pedir_mas_opciones(p_combinacion uuid)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_ultima record;
  v_ronda uuid;
begin
  if not public.es_coni() then
    raise exception using errcode = '42501', message = 'sin_permiso';
  end if;
  perform 1 from public.combinaciones where id = p_combinacion for update;
  if not found then
    raise exception 'ronda_ajena';
  end if;
  select numero, estado into v_ultima from public.rondas_taller
   where combinacion_id = p_combinacion order by numero desc limit 1;
  -- A combination with no round has nothing to build on: the same refusal as a round still running.
  if not found or v_ultima.estado is distinct from 'lista' then
    raise exception 'ronda_en_curso';
  end if;
  insert into public.rondas_taller (combinacion_id, numero) values (p_combinacion, v_ultima.numero + 1)
  returning id into v_ronda;
  return v_ronda;
end;
$$;

-- A failed round, one never started after 2 minutes, or one running for more than 15 minutes (a run that died
-- without its failure hook). A late run of the old attempt claims by intento and finds nothing to do. The new attempt is part of the task's key, so Trigger never answers it with the run that failed.
create function public.reintentar_ronda(p_ronda uuid)
returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_intento int;
begin
  if not public.es_coni() then
    raise exception using errcode = '42501', message = 'sin_permiso';
  end if;
  update public.rondas_taller
     set estado = 'pedida', intento = intento + 1, motivo_fallo = null, tomada_en = null, pedida_en = now()
   where id = p_ronda
     and (
       estado = 'fallida'
       or (estado = 'pedida' and pedida_en < now() - interval '2 minutes')
       or (estado = 'generando' and tomada_en < now() - interval '15 minutes')
     )
  returning intento into v_intento;
  if v_intento is null then
    raise exception 'ronda_no_reintentable';
  end if;
  return v_intento;
end;
$$;

-- The task's last write, in one transaction: the options, their support and the round's end. False when the round
-- moved to another attempt or is already stored, so a second run of the same attempt writes nothing.
create function public.guardar_opciones_taller(p_ronda uuid, p_intento int, p_opciones jsonb, p_costo numeric)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_opcion jsonb;
  v_id uuid;
begin
  perform 1 from public.rondas_taller
   where id = p_ronda and intento = p_intento and estado in ('pedida', 'generando')
     for update;
  if not found then
    return false;
  end if;
  for v_opcion in select * from jsonb_array_elements(p_opciones) loop
    insert into public.opciones_taller
      (ronda_id, orden, enfoque, red, formato, pilar, nivel_evidencia, advertencias, gancho, desarrollo, visible,
       motivo_rechazo)
    values (
      p_ronda, (v_opcion ->> 'orden')::int, v_opcion ->> 'enfoque', v_opcion ->> 'red', v_opcion ->> 'formato',
      v_opcion ->> 'pilar', v_opcion ->> 'nivelEvidencia',
      coalesce(array(select jsonb_array_elements_text(v_opcion -> 'advertencias')), '{}'),
      v_opcion ->> 'gancho', v_opcion ->> 'desarrollo', (v_opcion ->> 'visible')::boolean, v_opcion ->> 'motivoRechazo'
    )
    returning id into v_id;
    insert into public.opcion_afirmaciones (opcion_id, afirmacion_id, aporte)
    select v_id, (r ->> 'afirmacionId')::uuid, r ->> 'aporte'
      from jsonb_array_elements(coalesce(v_opcion -> 'respaldo', '[]')) as r
      join public.afirmaciones f on f.id = (r ->> 'afirmacionId')::uuid;
  end loop;
  update public.rondas_taller
     set estado = 'lista', costo_usd = p_costo, terminada_en = now(), motivo_fallo = null
   where id = p_ronda;
  return true;
end;
$$;

revoke execute on function public.pedir_combinacion(uuid[], text, uuid), public.pedir_mas_opciones(uuid),
  public.reintentar_ronda(uuid), public.guardar_opciones_taller(uuid, int, jsonb, numeric) from public, anon, authenticated;
grant execute on function public.pedir_combinacion(uuid[], text, uuid), public.pedir_mas_opciones(uuid),
  public.reintentar_ronda(uuid) to authenticated;
grant execute on function public.guardar_opciones_taller(uuid, int, jsonb, numeric) to service_role;
