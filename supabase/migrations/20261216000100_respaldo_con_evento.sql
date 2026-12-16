-- Change 5d-2: each claim's source carries the event of its material, when it has one. Same body as
-- 20261208000500_respaldo_taller.sql, plus the left join on fuentes. A claim without an event has no `evento` key, so
-- a backing frozen from it hashes exactly as before (huellaDeRespaldo appends the event only when present).
create or replace function public.respaldo_de_idea(p_idea uuid, p_limite int)
returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'teoria', jsonb_build_object(
      'id', t.id, 'titulo', coalesce(t.titulo, ''), 'tesis', coalesce(t.tesis, ''), 'porQue', coalesce(t.por_que, '')
    ),
    'afirmaciones', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', e.id, 'texto', e.texto, 'cita', e.cita, 'aporte', e.aporte, 'autor', e.autor, 'deConi', e.de_coni,
          'esPersona', e.es_persona,
          'fuente', jsonb_build_object('autor', e.autor, 'titulo', e.titulo_material, 'anio', e.anio)
            || case
                 when e.evento is null then '{}'::jsonb
                 else jsonb_build_object('evento', jsonb_build_object('nombre', e.evento, 'anio', e.anio_del_evento))
               end
        ) order by e.id
      )
      from (
        select f.id, f.texto, left(f.cita, 500) as cita, ta.aporte, a.nombre as autor, a.tipo = 'coni' as de_coni,
               a.tipo = 'persona' as es_persona, m.titulo as titulo_material, m.anio,
               fu.nombre as evento, fu.anio as anio_del_evento
        from public.teoria_afirmaciones ta
        join public.afirmaciones f on f.id = ta.afirmacion_id and not f.excluida
        join public.autores a on a.id = f.autor_id
        join public.materiales m on m.id = f.material_id
        left join public.fuentes fu on fu.id = m.fuente_id
        where ta.teoria_id = t.id
        order by (f.evidencia in ('estudio', 'guia_consenso', 'clinica')) desc, f.id
        limit p_limite
      ) e
    ), '[]'::jsonb)
  )
  from public.ideas i
  join public.teorias t on t.id = i.teoria_id and t.origen in ('motor', 'taller')
  where i.id = p_idea and i.origen in ('motor', 'taller')
$$;

-- As 20261003000510: the engine's service role only.
revoke execute on function public.respaldo_de_idea(uuid, int) from public, anon, authenticated;
grant execute on function public.respaldo_de_idea(uuid, int) to service_role;
