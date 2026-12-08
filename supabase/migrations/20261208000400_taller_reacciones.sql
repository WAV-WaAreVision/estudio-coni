-- Coni's reactions to an option. Saving writes a theory and a pinned idea in one transaction, with the option's claims
-- as their support; an edited hook lives on the idea only (21b compares it with the option's).

-- Mirrors NOMBRE_DE_ENFOQUE in lib/dominio/taller/seleccion.ts (a unit test keeps them equal).
create function public.nombre_de_enfoque(p text) returns text
language sql immutable set search_path = '' as $$
  select case p
    when 'contraste' then 'Contraste'
    when 'mito_y_evidencia' then 'Mito y evidencia'
    when 'escena' then 'Escena'
    when 'pregunta_espejo' then 'Pregunta espejo'
    when 'caso' then 'Caso'
    when 'serie' then 'Serie'
    else 'Otro enfoque'
  end
$$;

-- p_motivo and p_gancho default to null: the generated client types take no null for a parameter without a default,
-- so the app leaves them out instead.
create function public.reaccionar_opcion(
  p_opcion uuid, p_reaccion text, p_motivo text default null, p_gancho text default null
)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_opcion public.opciones_taller;
  v_temas uuid[];
  v_nombres text;
  v_gancho text;
  v_teoria uuid;
  v_idea uuid;
begin
  if not public.es_coni() then
    raise exception using errcode = '42501', message = 'sin_permiso';
  end if;
  select * into v_opcion from public.opciones_taller where id = p_opcion for update;
  if not found or not v_opcion.visible or v_opcion.reaccion is not null then
    raise exception 'opcion_no_disponible';
  end if;

  if p_reaccion = 'descartada' then
    if p_motivo is null or p_motivo not in ('muy_obvia', 'no_es_mi_tono', 'debil', 'repetida', 'otro') then
      raise exception 'motivo_invalido';
    end if;
    update public.opciones_taller
       set reaccion = 'descartada', motivo_descarte = p_motivo, reaccionada_en = now()
     where id = p_opcion;
    return null;
  end if;

  if p_reaccion <> 'guardada' then
    raise exception 'opcion_no_disponible';
  end if;
  v_gancho := btrim(coalesce(p_gancho, v_opcion.gancho));
  if v_gancho = '' then
    raise exception 'gancho_vacio';
  end if;

  select c.temas into v_temas
    from public.rondas_taller r join public.combinaciones c on c.id = r.combinacion_id
   where r.id = v_opcion.ronda_id;
  select string_agg(t.nombre, ' + ' order by p.orden) into v_nombres
    from unnest(v_temas) with ordinality as p (id, orden) join public.temas t on t.id = p.id;

  insert into public.teorias (titulo, tesis, temas, nivel_evidencia, advertencias, origen, estado)
  values (left(v_gancho, 200), v_opcion.desarrollo, v_temas, v_opcion.nivel_evidencia,
          to_jsonb(v_opcion.advertencias), 'taller', 'guardada')
  returning id into v_teoria;
  insert into public.teoria_afirmaciones (teoria_id, afirmacion_id, aporte)
  select v_teoria, afirmacion_id, aporte from public.opcion_afirmaciones where opcion_id = p_opcion;

  insert into public.ideas
    (pilar, gancho, tema, formato, fuerza, alertas, fuentes, estado, origen, teoria_id, combinacion_id, fijada_en)
  values (
    v_opcion.pilar, v_gancho, v_nombres, public.nombre_de_enfoque(v_opcion.enfoque),
    case v_opcion.nivel_evidencia when 'alto' then 'alta' when 'medio' then 'media' else 'baja' end,
    case when v_opcion.nivel_evidencia = 'debil'
      then '[{"tipo": "respaldo", "texto": "respaldo débil"}]'::jsonb else '[]'::jsonb end,
    coalesce((
      select jsonb_agg(jsonb_build_object('autor', a.nombre, 'cita', left(f.cita, 500), 'tema', t.nombre) order by f.id)
        from public.opcion_afirmaciones oa
        join public.afirmaciones f on f.id = oa.afirmacion_id
        join public.autores a on a.id = f.autor_id
        left join public.temas t on t.id = f.tema_id
       where oa.opcion_id = p_opcion
    ), '[]'::jsonb),
    'idea', 'taller', v_teoria,
    (select combinacion_id from public.rondas_taller where id = v_opcion.ronda_id), now()
  )
  returning id into v_idea;

  update public.opciones_taller
     set reaccion = 'guardada', idea_id = v_idea, reaccionada_en = now()
   where id = p_opcion;
  return v_idea;
end;
$$;

-- The screen offers «Deshacer» for 8 s; 20 s here so a slow network does not refuse what the screen offered.
create function public.deshacer_reaccion(p_opcion uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_opcion public.opciones_taller;
  v_teoria uuid;
begin
  if not public.es_coni() then
    raise exception using errcode = '42501', message = 'sin_permiso';
  end if;
  select * into v_opcion from public.opciones_taller where id = p_opcion for update;
  if not found or v_opcion.reaccion is null then
    raise exception 'opcion_no_disponible';
  end if;
  if v_opcion.reaccionada_en < now() - interval '20 seconds' then
    raise exception 'fuera_de_plazo';
  end if;
  if v_opcion.idea_id is not null then
    if exists (select 1 from public.piezas where idea_id = v_opcion.idea_id)
       or exists (select 1 from public.ideas where id = v_opcion.idea_id and estado <> 'idea') then
      raise exception 'idea_en_uso';
    end if;
    select teoria_id into v_teoria from public.ideas where id = v_opcion.idea_id;
  end if;
  update public.opciones_taller
     set reaccion = null, motivo_descarte = null, idea_id = null, reaccionada_en = null
   where id = p_opcion;
  if v_opcion.idea_id is not null then
    delete from public.ideas where id = v_opcion.idea_id;
    delete from public.teorias where id = v_teoria and origen = 'taller';
  end if;
end;
$$;

revoke execute on function public.reaccionar_opcion(uuid, text, text, text), public.deshacer_reaccion(uuid)
  from public, anon;
grant execute on function public.reaccionar_opcion(uuid, text, text, text), public.deshacer_reaccion(uuid)
  to authenticated;
