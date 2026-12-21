-- Change 1-B (#28), «Shared filters»: the candidate filters of buscar_ideas move into two internal functions that
-- conexiones_nuevas also uses. buscar_ideas keeps its signature, its errors and its behaviour (deviation 2).

-- Same checks and error codes as 1-A's buscar_ideas. The caller passes a non-null object (it coalesces first).
create function public.validar_filtros_de_busqueda(p_filtros jsonb) returns void
language plpgsql immutable set search_path = '' as $$
declare
  v_clave text;
  v_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if p_filtros is null or jsonb_typeof(p_filtros) <> 'object' then
    raise exception using errcode = '22023', message = 'filtro_invalido';
  end if;
  for v_clave in select jsonb_object_keys(p_filtros) loop
    if v_clave not in ('red', 'pilar_id', 'autor_id', 'tipo', 'evidencia', 'publico', 'dolor', 'emocion', 'gancho')
       or jsonb_typeof(p_filtros -> v_clave) <> 'string' then
      raise exception using errcode = '22023', message = 'filtro_invalido';
    end if;
  end loop;
  if (p_filtros ->> 'red') is not null and (p_filtros ->> 'red') not in ('linkedin', 'instagram') then
    raise exception using errcode = '22023', message = 'filtro_invalido';
  end if;
  if (p_filtros ->> 'pilar_id') !~* v_uuid or (p_filtros ->> 'autor_id') !~* v_uuid then
    raise exception using errcode = '22023', message = 'filtro_invalido';
  end if;
  -- The lists of change 6 are versioned data: only the shape is checked; an unknown value finds nothing.
  if exists (
    select 1
      from unnest(array[p_filtros ->> 'tipo', p_filtros ->> 'evidencia', p_filtros ->> 'publico',
                        p_filtros ->> 'dolor', p_filtros ->> 'emocion', p_filtros ->> 'gancho']) as v (valor)
     where v.valor !~ '^[a-z0-9_]{1,60}$'
  ) then
    raise exception using errcode = '22023', message = 'filtro_invalido';
  end if;
end $$;
revoke execute on function public.validar_filtros_de_busqueda(jsonb) from public, anon, authenticated, service_role;

-- The claims of live materials that pass every filter (1-A's «candidatas», unchanged). Trusts validated input.
create function public.ideas_filtradas(p_filtros jsonb, p_ver_ocultas boolean) returns table (id uuid)
language sql stable set search_path = '' as $$
  with filtro as (
    select p_filtros ->> 'red' as red,
           (p_filtros ->> 'pilar_id')::uuid as pilar,
           (p_filtros ->> 'autor_id')::uuid as autor,
           p_filtros ->> 'tipo' as tipo,
           p_filtros ->> 'evidencia' as evidencia,
           p_filtros ->> 'publico' as publico,
           p_filtros ->> 'dolor' as dolor,
           p_filtros ->> 'emocion' as emocion,
           p_filtros ->> 'gancho' as gancho
  )
  select f.id
    from filtro v
   cross join public.afirmaciones f
    join public.materiales m on m.id = f.material_id
    -- A merged provisional topic no longer lends its pillars (as in pilares_provisorios).
    left join public.temas tp_prov on tp_prov.id = f.tema_provisorio_id and tp_prov.fusionado_en is null
   where m.borrar_desde is null
     and (p_ver_ocultas or not f.excluida)
     and (v.tipo is null or f.tipo = v.tipo)
     and (v.evidencia is null or f.evidencia = v.evidencia)
     and (v.autor is null or coalesce(f.autor_id, m.autor_id) = v.autor)
     and (v.gancho is null or exists (
           select 1 from public.ganchos g where g.afirmacion_id = f.id and g.tipo = v.gancho))
     and (v.publico is null or exists (
           select 1 from public.afirmacion_marcas am
            where am.afirmacion_id = f.id and am.marca = 'publico' and am.valor = v.publico
              and (v.red is null or am.red = v.red)))
     and (v.dolor is null or exists (
           select 1 from public.afirmacion_marcas am
            where am.afirmacion_id = f.id and am.marca in ('problema', 'solucion') and am.valor = v.dolor
              and (v.red is null or am.red = v.red)))
     and (v.emocion is null or exists (
           select 1 from public.afirmacion_marcas am
            where am.afirmacion_id = f.id and am.marca = 'emocion' and am.valor = v.emocion
              and (v.red is null or am.red in (v.red, 'todas'))))
     -- Pillar and network: the topic's pillars, else the provisional topic's, else the material's category. Only
     -- active pillars that are not layers count, as in pilares_provisorios and biblioteca_de_ganchos.
     and ((v.pilar is null and v.red is null)
          or exists (
            select 1 from public.tema_pilares tp
              join public.categorias pc on pc.id = tp.pilar_id and pc.activa
             where tp.tema_id = coalesce(f.tema_id, tp_prov.id)
               and not tp.es_capa
               and (v.pilar is null or tp.pilar_id = v.pilar)
               and (v.red is null or tp.red = v.red))
          or (not exists (
                select 1 from public.tema_pilares tp
                  join public.categorias pc on pc.id = tp.pilar_id and pc.activa
                 where tp.tema_id = coalesce(f.tema_id, tp_prov.id) and not tp.es_capa)
              and exists (
                select 1 from public.categorias ca
                 where ca.id = m.categoria_id
                   and (v.pilar is null or ca.id = v.pilar)
                   and (v.red is null or ca.red = v.red))))
$$;
revoke execute on function public.ideas_filtradas(jsonb, boolean) from public, anon, authenticated, service_role;

-- 1-A's function on the shared pieces: same signature, same guards in the same order, same result.
create or replace function public.buscar_ideas(
  p_texto text,
  p_filtros jsonb default '{}'::jsonb,
  p_ver_ocultas boolean default false,
  p_vector extensions.vector default null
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
  similitud double precision,
  puesto_significado integer,
  puesto_palabras integer,
  via text,
  puntaje_rrf double precision
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_filtros jsonb := coalesce(p_filtros, '{}'::jsonb);
  v_modelo text;
  v_consulta tsquery;
  v_alguna tsquery;
begin
  if not public.es_coni() then
    raise exception using errcode = '42501', message = 'solo_coni';
  end if;
  if p_texto is null or btrim(p_texto) = '' or char_length(p_texto) > 300 then
    raise exception using errcode = '22023', message = 'texto_invalido';
  end if;
  perform public.validar_filtros_de_busqueda(v_filtros);
  if p_vector is not null and extensions.vector_dims(p_vector) <> 1024 then
    raise exception using errcode = '22023', message = 'vector_invalido';
  end if;

  v_modelo := public.modelo_de_huellas_vigente();
  v_consulta := websearch_to_tsquery('simple'::regconfig, public.unaccent_inmutable(p_texto));
  v_alguna := public.palabras_sueltas(p_texto);

  return query
  with candidatas as (
    select f.id, f.texto, f.material_id, m.titulo as material_titulo, coalesce(f.autor_id, m.autor_id) as autor_id,
           f.tema_id, f.tipo, f.evidencia, f.excluida, f.vector, f.modelo_vector, f.palabras
      from public.ideas_filtradas(v_filtros, p_ver_ocultas) fi
      join public.afirmaciones f on f.id = fi.id
      join public.materiales m on m.id = f.material_id
  ),
  significado as (
    select c.id,
           1 - (c.vector operator(extensions.<=>) p_vector) as similitud,
           row_number() over (order by c.vector operator(extensions.<=>) p_vector, c.id) as puesto
      from candidatas c
     where p_vector is not null and c.vector is not null and c.modelo_vector = v_modelo
     order by c.vector operator(extensions.<=>) p_vector, c.id
     limit 50
  ),
  con_temas as (
    select c.id, c.palabras, t.palabras as palabras_del_tema
      from candidatas c
      left join public.temas t on t.id = c.tema_id and t.fusionado_en is null
  ),
  todas_las_palabras as (
    select count(*) as n from con_temas ct where ct.palabras @@ v_consulta or ct.palabras_del_tema @@ v_consulta
  ),
  -- Pass 1: every word (AND). Pass 2, only when pass 1 found fewer than 5: any significant word (1-A deviation 10).
  por_palabras as (
    select x.id, row_number() over (order by x.pasada, x.rango desc, x.id) as puesto
      from (
        select ct.id,
               case when ct.palabras @@ v_consulta or ct.palabras_del_tema @@ v_consulta then 1 else 2 end as pasada,
               greatest(
                 ts_rank(ct.palabras, coalesce(v_alguna, v_consulta)),
                 coalesce(ts_rank(ct.palabras_del_tema, coalesce(v_alguna, v_consulta)), 0)
               ) as rango
          from con_temas ct
         where ct.palabras @@ v_consulta
            or ct.palabras_del_tema @@ v_consulta
            or (v_alguna is not null
                and (select n from todas_las_palabras) < 5
                and (ct.palabras @@ v_alguna or ct.palabras_del_tema @@ v_alguna))
      ) x
     order by x.pasada, x.rango desc, x.id
     limit 50
  ),
  fusion as (
    select coalesce(s.id, p.id) as id,
           s.similitud,
           s.puesto::integer as puesto_significado,
           p.puesto::integer as puesto_palabras,
           (coalesce(1.0 / (60 + s.puesto), 0) + coalesce(1.0 / (60 + p.puesto), 0))::double precision as puntaje
      from significado s
      full join por_palabras p on p.id = s.id
     order by 5 desc, 1
     limit 50
  )
  select c.id, c.texto, c.material_id, c.material_titulo, a.nombre, t.id, t.nombre, c.tipo, c.evidencia, c.excluida,
         fu.similitud, fu.puesto_significado, fu.puesto_palabras,
         case when fu.puesto_significado is not null and fu.puesto_palabras is not null then 'ambas'
              when fu.puesto_palabras is not null then 'palabra'
              else 'significado' end,
         fu.puntaje
    from fusion fu
    join candidatas c on c.id = fu.id
    left join public.autores a on a.id = c.autor_id and a.borrar_desde is null
    left join public.temas t on t.id = c.tema_id and t.fusionado_en is null
   order by fu.puntaje desc, c.id;
end $$;
