-- Change 1-A (#28), part 1: the word columns and the search functions. Spec:
-- docs/superpowers/specs/2026-12-21-buscar-1a-design.md; plan: docs/superpowers/plans/2026-12-21-buscar-1a.md.

-- 'simple' keeps Spanish and English words as they are (no stemming, no stop words); unaccent makes «depresión» and
-- «DEPRESION» one word. The quote counts too: an acronym such as «OMS» is often only there. Both tables are small, so
-- the rewrite that a stored column needs is short.
alter table public.afirmaciones
  add column palabras tsvector generated always as
    (to_tsvector('simple'::regconfig, public.unaccent_inmutable(texto || ' ' || coalesce(cita, '')))) stored;
create index afirmaciones_palabras on public.afirmaciones using gin (palabras);

-- array_to_string is only stable, which a generated column refuses; over a text[] it cannot change, so this wrapper is
-- declared immutable. Its default execute grant stays: every insert into temas evaluates it.
create function public.palabras_de_tema(p_nombre text, p_alias text[]) returns tsvector
language sql immutable parallel safe set search_path = '' as $$
  select to_tsvector('simple'::regconfig,
    public.unaccent_inmutable(p_nombre || ' ' || coalesce(array_to_string(p_alias, ' '), '')))
$$;

alter table public.temas
  add column palabras tsvector generated always as (public.palabras_de_tema(nombre, alias)) stored;
create index temas_palabras on public.temas using gin (palabras);

-- Deviation 10: the phrase's significant words OR-ed, for when the AND pass finds little. Tokens of 4+ characters,
-- or 2+ written all in capitals (acronyms such as OMS, IA). One plainto_tsquery per token, joined with ||: her text is
-- never parsed as tsquery syntax. Null when no such word remains («de la en»). Stable because ts_debug is.
create function public.palabras_sueltas(p_texto text) returns tsquery
language plpgsql stable set search_path = '' as $$
declare
  v_token text;
  v_consulta tsquery;
begin
  for v_token in
    select distinct lower(public.unaccent_inmutable(d.token))
      from pg_catalog.ts_debug('simple'::regconfig, p_texto) d
     where cardinality(d.lexemes) > 0
       and (char_length(d.token) >= 4
            or (char_length(d.token) >= 2 and d.token = upper(d.token) and d.token <> lower(d.token)))
  loop
    v_consulta := case
      when v_consulta is null then plainto_tsquery('simple'::regconfig, v_token)
      else v_consulta || plainto_tsquery('simple'::regconfig, v_token)
    end;
  end loop;
  return v_consulta;
end $$;
revoke execute on function public.palabras_sueltas(text) from public, anon;
grant execute on function public.palabras_sueltas(text) to authenticated;

-- Both channels over one candidate set, fused by reciprocal rank (k = 60), best 50 (spec, «buscar_ideas»). Filters
-- come first, so no filter empties a channel's top 50 after the fact. Definer: the vigente model is read through
-- modelo_de_huellas_vigente (calibraciones_de_parecido is service_role only). The body admits Coni only.
create function public.buscar_ideas(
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
  v_clave text;
  v_modelo text;
  v_consulta tsquery;
  v_alguna tsquery;
  v_red text;
  v_pilar uuid;
  v_autor uuid;
  v_tipo text;
  v_evidencia text;
  v_publico text;
  v_dolor text;
  v_emocion text;
  v_gancho text;
  v_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if not public.es_coni() then
    raise exception using errcode = '42501', message = 'solo_coni';
  end if;
  if p_texto is null or btrim(p_texto) = '' or char_length(p_texto) > 300 then
    raise exception using errcode = '22023', message = 'texto_invalido';
  end if;
  if jsonb_typeof(v_filtros) <> 'object' then
    raise exception using errcode = '22023', message = 'filtro_invalido';
  end if;
  for v_clave in select jsonb_object_keys(v_filtros) loop
    if v_clave not in ('red', 'pilar_id', 'autor_id', 'tipo', 'evidencia', 'publico', 'dolor', 'emocion', 'gancho')
       or jsonb_typeof(v_filtros -> v_clave) <> 'string' then
      raise exception using errcode = '22023', message = 'filtro_invalido';
    end if;
  end loop;
  v_red := v_filtros ->> 'red';
  if v_red is not null and v_red not in ('linkedin', 'instagram') then
    raise exception using errcode = '22023', message = 'filtro_invalido';
  end if;
  if (v_filtros ->> 'pilar_id') !~* v_uuid or (v_filtros ->> 'autor_id') !~* v_uuid then
    raise exception using errcode = '22023', message = 'filtro_invalido';
  end if;
  v_pilar := (v_filtros ->> 'pilar_id')::uuid;
  v_autor := (v_filtros ->> 'autor_id')::uuid;
  v_tipo := v_filtros ->> 'tipo';
  v_evidencia := v_filtros ->> 'evidencia';
  v_publico := v_filtros ->> 'publico';
  v_dolor := v_filtros ->> 'dolor';
  v_emocion := v_filtros ->> 'emocion';
  v_gancho := v_filtros ->> 'gancho';
  -- The lists of change 6 are versioned data: only the shape is checked; an unknown value finds nothing.
  if exists (
    select 1 from unnest(array[v_tipo, v_evidencia, v_publico, v_dolor, v_emocion, v_gancho]) as v (valor)
     where v.valor !~ '^[a-z0-9_]{1,60}$'
  ) then
    raise exception using errcode = '22023', message = 'filtro_invalido';
  end if;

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
      from public.afirmaciones f
      join public.materiales m on m.id = f.material_id
      -- A merged provisional topic no longer lends its pillars (as in pilares_provisorios).
      left join public.temas tp_prov on tp_prov.id = f.tema_provisorio_id and tp_prov.fusionado_en is null
     where m.borrar_desde is null
       and (p_ver_ocultas or not f.excluida)
       and (v_tipo is null or f.tipo = v_tipo)
       and (v_evidencia is null or f.evidencia = v_evidencia)
       and (v_autor is null or coalesce(f.autor_id, m.autor_id) = v_autor)
       and (v_gancho is null or exists (
             select 1 from public.ganchos g where g.afirmacion_id = f.id and g.tipo = v_gancho))
       and (v_publico is null or exists (
             select 1 from public.afirmacion_marcas am
              where am.afirmacion_id = f.id and am.marca = 'publico' and am.valor = v_publico
                and (v_red is null or am.red = v_red)))
       and (v_dolor is null or exists (
             select 1 from public.afirmacion_marcas am
              where am.afirmacion_id = f.id and am.marca in ('problema', 'solucion') and am.valor = v_dolor
                and (v_red is null or am.red = v_red)))
       and (v_emocion is null or exists (
             select 1 from public.afirmacion_marcas am
              where am.afirmacion_id = f.id and am.marca = 'emocion' and am.valor = v_emocion
                and (v_red is null or am.red in (v_red, 'todas'))))
       -- Pillar and network: the topic's pillars, else the provisional topic's, else the material's category. Only
       -- active pillars that are not layers count, as in pilares_provisorios and biblioteca_de_ganchos.
       and ((v_pilar is null and v_red is null)
            or exists (
              select 1 from public.tema_pilares tp
                join public.categorias pc on pc.id = tp.pilar_id and pc.activa
               where tp.tema_id = coalesce(f.tema_id, tp_prov.id)
                 and not tp.es_capa
                 and (v_pilar is null or tp.pilar_id = v_pilar)
                 and (v_red is null or tp.red = v_red))
            or (not exists (
                  select 1 from public.tema_pilares tp
                    join public.categorias pc on pc.id = tp.pilar_id and pc.activa
                   where tp.tema_id = coalesce(f.tema_id, tp_prov.id) and not tp.es_capa)
                and exists (
                  select 1 from public.categorias ca
                   where ca.id = m.categoria_id
                     and (v_pilar is null or ca.id = v_pilar)
                     and (v_red is null or ca.red = v_red))))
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
  -- Pass 1: every word (AND). Pass 2, only when pass 1 found fewer than 5: any significant word (deviation 10).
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
revoke execute on function public.buscar_ideas(text, jsonb, boolean, extensions.vector) from public, anon;
grant execute on function public.buscar_ideas(text, jsonb, boolean, extensions.vector) to authenticated;

-- The «Temas: X, Y» line: live topics whose own name or alias has the words, at most five; topics with every word
-- first, then those with any significant word (deviation 10). Invoker: Coni reads temas.
create function public.temas_por_palabras(p_texto text) returns table (id uuid, nombre text)
language plpgsql stable set search_path = '' as $$
#variable_conflict use_column
declare
  v_consulta tsquery;
  v_alguna tsquery;
begin
  if not public.es_coni() then
    raise exception using errcode = '42501', message = 'solo_coni';
  end if;
  if p_texto is null or btrim(p_texto) = '' or char_length(p_texto) > 300 then
    raise exception using errcode = '22023', message = 'texto_invalido';
  end if;
  v_consulta := websearch_to_tsquery('simple'::regconfig, public.unaccent_inmutable(p_texto));
  v_alguna := public.palabras_sueltas(p_texto);
  return query
  select t.id, t.nombre
    from public.temas t
   where t.fusionado_en is null
     and (t.palabras @@ v_consulta or (v_alguna is not null and t.palabras @@ v_alguna))
   order by (t.palabras @@ v_consulta) desc, ts_rank(t.palabras, coalesce(v_alguna, v_consulta)) desc, t.nombre
   limit 5;
end $$;
revoke execute on function public.temas_por_palabras(text) from public, anon;
grant execute on function public.temas_por_palabras(text) to authenticated;
