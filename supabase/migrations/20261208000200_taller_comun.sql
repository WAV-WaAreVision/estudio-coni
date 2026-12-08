-- «Qué comparten»: free, computed here, read with the caller's own rights (RLS on temas, tema_pilares, afirmaciones).
-- A merged topic resolves to the topic that survived; the order of the selection is kept.
create function public.taller_comun(p_temas uuid[])
returns jsonb
language sql stable set search_path = '' as $$
  with pedidos as (
    select distinct on (coalesce(t.fusionado_en, t.id)) coalesce(t.fusionado_en, t.id) as id, p.orden
      from unnest(p_temas) with ordinality as p (id, orden)
      join public.temas t on t.id = p.id
     order by coalesce(t.fusionado_en, t.id), p.orden
  ),
  elegidos as (
    select t.id, t.nombre, pedidos.orden from pedidos join public.temas t on t.id = pedidos.id
  ),
  candidatas as (
    select f.id, f.tema_id, f.autor_id, f.evidencia
      from public.afirmaciones f
     where f.tema_id in (select id from elegidos) and not f.excluida
  )
  select jsonb_build_object(
    'temas', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nombre', nombre) order by orden) from elegidos), '[]'),
    'pilares', coalesce((
      select jsonb_agg(jsonb_build_object(
               'temaId', tp.tema_id, 'slug', c.slug, 'nombre', c.nombre, 'red', tp.red, 'fuerza', tp.fuerza
             ) order by e.orden, c.orden)
        from public.tema_pilares tp
        join elegidos e on e.id = tp.tema_id
        join public.categorias c on c.id = tp.pilar_id
       where not tp.es_capa and c.activa
    ), '[]'),
    'autoresEnComun', coalesce((
      select jsonb_agg(jsonb_build_object('nombre', a.nombre) order by a.nombre)
        from public.autores a
       where (select count(distinct x.tema_id) from candidatas x where x.autor_id = a.id) >= 2
    ), '[]'),
    'afirmaciones', jsonb_build_object(
      'total', (select count(*) from candidatas),
      'fuertes', (select count(*) from candidatas where evidencia in ('estudio', 'guia_consenso', 'clinica')),
      'autores', (select count(distinct autor_id) from candidatas)
    )
  )
$$;

revoke execute on function public.taller_comun(uuid[]) from public, anon;
grant execute on function public.taller_comun(uuid[]) to authenticated, service_role;
