-- Change 1-B (#28), «Conexiones nuevas» (spec «conexiones_nuevas»): phrase → the p_haz live topics nearest it → for
-- each, the p_haz filtered claims of non-bridge topics nearest its centroid. It returns the candidates with their
-- measures; the score is TypeScript (lib/dominio/buscador.ts). Definer for the same reason as buscar_ideas (the
-- vigente model and the log are read here); the body admits Coni only.
create function public.conexiones_nuevas(
  p_vector extensions.vector,
  p_filtros jsonb default '{}'::jsonb,
  p_ver_ocultas boolean default false,
  p_haz integer default 4
) returns table (
  afirmacion_id uuid,
  texto text,
  material_id uuid,
  material_titulo text,
  autor_nombre text,
  tema_id uuid,
  tema_nombre text,
  tipo text,
  evidencia text,
  oculta boolean,
  tema_puente_id uuid,
  tema_puente_nombre text,
  salto1 double precision,
  salto2 double precision,
  pertinencia double precision,
  novedad double precision,
  otro_pilar boolean,
  otro_autor boolean,
  solida boolean
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_filtros jsonb := coalesce(p_filtros, '{}'::jsonb);
  v_modelo text;
begin
  if not public.es_coni() then
    raise exception using errcode = '42501', message = 'solo_coni';
  end if;
  perform public.validar_filtros_de_busqueda(v_filtros);
  if p_haz is null or p_haz not between 3 and 5 then
    raise exception using errcode = '22023', message = 'haz_invalido';
  end if;
  if p_vector is null or extensions.vector_dims(p_vector) <> 1024 then
    raise exception using errcode = '22023', message = 'vector_invalido';
  end if;

  v_modelo := public.modelo_de_huellas_vigente();

  return query
  with puentes as (
    select t.id, t.nombre, t.centroide, 1 - (t.centroide operator(extensions.<=>) p_vector) as salto1
      from public.temas t
     where t.fusionado_en is null and t.centroide is not null and t.modelo_centroide = v_modelo
     order by t.centroide operator(extensions.<=>) p_vector, t.id
     limit p_haz
  ),
  -- Materialized: computed once, not inlined into each bridge's lateral or each row's subquery.
  filtradas as materialized (
    -- A merged provisional topic no longer counts as the claim's topic (as in ideas_filtradas).
    select f.id, f.vector, coalesce(f.tema_id, tp_prov.id) as tema_de_la_idea
      from public.ideas_filtradas(v_filtros, p_ver_ocultas) fi
      join public.afirmaciones f on f.id = fi.id
      left join public.temas tp_prov on tp_prov.id = f.tema_provisorio_id and tp_prov.fusionado_en is null
     where f.vector is not null and f.modelo_vector = v_modelo
  ),
  saltos as (
    select p.id as puente_id, p.nombre as puente_nombre, p.salto1, x.id, x.tema_de_la_idea, x.salto2
      from puentes p
     cross join lateral (
       -- A claim with no topic is «another topic» (deviation 5). A claim of any bridge topic is near the phrase by
       -- construction, so it never passes as a connection (deviation 15).
       select fl.id, fl.tema_de_la_idea, 1 - (fl.vector operator(extensions.<=>) p.centroide) as salto2
         from filtradas fl
        where fl.tema_de_la_idea is null or fl.tema_de_la_idea not in (select pu.id from puentes pu)
        order by fl.vector operator(extensions.<=>) p.centroide, fl.id
        limit p_haz
     ) x
  ),
  -- Seen or used: opened from a search, or in the frozen backing of any piece. Taller combinations name topics.
  vistas as materialized (
    select f.vector
      from public.afirmaciones f
     where f.vector is not null and f.modelo_vector = v_modelo
       and (f.id in (select e.afirmacion_id from public.busqueda_eventos e where e.tipo = 'abierto')
            or f.id::text in (
              select r ->> 'id'
                from public.piezas pz
               cross join lateral jsonb_array_elements(
                 case when jsonb_typeof(pz.respaldo -> 'afirmaciones') = 'array' then pz.respaldo -> 'afirmaciones'
                      else '[]'::jsonb end
               ) as r))
  ),
  intereses as materialized (
    select t.centroide
      from public.interes_con_peso() i
      join public.temas t on t.id = i.tema_id
     where i.nivel = 'alto' and i.peso >= 0.5
       and t.centroide is not null and t.modelo_centroide = v_modelo
  )
  select f.id, f.texto, f.material_id, m.titulo, a.nombre, t.id, t.nombre, f.tipo, f.evidencia, f.excluida,
         s.puente_id, s.puente_nombre, s.salto1, s.salto2,
         1 - (f.vector operator(extensions.<=>) p_vector),
         1 - greatest(
           coalesce((select max(1 - (f.vector operator(extensions.<=>) v.vector)) from vistas v), 0),
           coalesce((select max(1 - (f.vector operator(extensions.<=>) i.centroide)) from intereses i), 0)
         ),
         not exists (
           select 1
             from public.tema_pilares p1
             join public.categorias c1 on c1.id = p1.pilar_id and c1.activa
             join public.tema_pilares p2 on p2.pilar_id = p1.pilar_id and not p2.es_capa
            where p1.tema_id = s.puente_id and not p1.es_capa
              and p2.tema_id = s.tema_de_la_idea
         ),
         not exists (
           select 1
             from public.afirmaciones o
             join public.materiales om on om.id = o.material_id
            -- The bridge is live, so a provisional id equal to it is a live one too.
            where coalesce(o.tema_id, o.tema_provisorio_id) = s.puente_id
              and om.borrar_desde is null
              and coalesce(o.autor_id, om.autor_id) = coalesce(f.autor_id, m.autor_id)
         ),
         f.evidencia in ('estudio', 'guia_consenso', 'clinica')
    from saltos s
    join public.afirmaciones f on f.id = s.id
    join public.materiales m on m.id = f.material_id
    left join public.autores a on a.id = coalesce(f.autor_id, m.autor_id) and a.borrar_desde is null
    left join public.temas t on t.id = f.tema_id and t.fusionado_en is null
   order by s.salto1 desc, s.salto2 desc, s.id;
end $$;
revoke execute on function public.conexiones_nuevas(extensions.vector, jsonb, boolean, integer) from public, anon;
grant execute on function public.conexiones_nuevas(extensions.vector, jsonb, boolean, integer) to authenticated;
