-- Change 21b: every pair (a < b) of live topics (temas_resumen leaves merged ones out) with at least
-- `p_minimo_autores` authors, from any pillar, for the Taller's suggestions. Invoker: Coni and the maintainer read with
-- their own rights. `puente`: cosine similarity of the two centroids, clamped to 0..1. A table, not one jsonb value:
-- the app reads it in pages because PostgREST caps an answer at max_rows (1000) and 46 topics make 1035 pairs.
create function public.taller_pares(p_minimo_autores int)
returns table (a uuid, b uuid, puente float, autores_comunes int)
language sql stable set search_path = '' as $$
  with candidatos as (
    select t.id, t.centroide
      from public.temas_resumen r
      join public.temas t on t.id = r.id
     where r.autores >= greatest(p_minimo_autores, 1)
  ),
  autores_por_tema as (
    select distinct f.tema_id, f.autor_id
      from public.afirmaciones f
      join public.materiales m on m.id = f.material_id
     where not f.excluida and m.borrar_desde is null and f.tema_id in (select id from candidatos)
  ),
  comunes as (
    select p.tema_id as a, q.tema_id as b, count(*)::int as n
      from autores_por_tema p
      join autores_por_tema q on q.autor_id = p.autor_id and p.tema_id < q.tema_id
     group by p.tema_id, q.tema_id
  )
  select x.id, y.id,
         greatest(0, least(1, 1 - (x.centroide operator(extensions.<=>) y.centroide)))::float,
         coalesce(c.n, 0)
    from candidatos x
    join candidatos y on x.id < y.id
    left join comunes c on c.a = x.id and c.b = y.id
   order by x.id, y.id
$$;

revoke execute on function public.taller_pares(int) from public, anon;
grant execute on function public.taller_pares(int) to authenticated, service_role;
