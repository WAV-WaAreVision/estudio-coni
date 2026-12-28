-- Change 2a: Claude's verdict on pairs of ideas by different authors, the switch of its nightly step and its row in
-- the register. No screen reads it yet: 2b opens the reading for Coni.

-- The length goes first, so no text can be read as another text plus a stance.
create function public.huella_de_debate(p_texto text, p_postura text) returns text
language sql immutable set search_path = '' as $$
  select md5(char_length(p_texto)::text || ':' || p_texto || coalesce(p_postura, ''))
$$;
revoke execute on function public.huella_de_debate(text, text) from public, anon, authenticated;
grant execute on function public.huella_de_debate(text, text) to service_role;

create table public.debate_pares (
  afirmacion_a uuid not null references public.afirmaciones (id) on delete cascade,
  afirmacion_b uuid not null references public.afirmaciones (id) on delete cascade,
  veredicto text not null check (veredicto in ('contradicen', 'matizan', 'coinciden', 'no_comparables')),
  razon text not null check (char_length(razon) between 1 and 400),
  depende_de text[] not null default '{}',
  seguro boolean not null,
  -- As they were when Claude read the pair: for the report and for tuning the threshold.
  similitud double precision not null,
  mismo_tema boolean not null,
  huella_a text not null,
  huella_b text not null,
  modelo text not null,
  version_prompt text not null,
  revisado_en timestamptz not null default now(),
  primary key (afirmacion_a, afirmacion_b),
  constraint debate_pares_en_orden check (afirmacion_a < afirmacion_b),
  constraint debate_pares_depende_de check (
    cardinality(depende_de) <= 4 and (veredicto = 'matizan' or cardinality(depende_de) = 0)
  )
);
create index debate_pares_b on public.debate_pares (afirmacion_b);

alter table public.debate_pares enable row level security;
revoke all on public.debate_pares from anon, authenticated;
grant select, insert, update, delete on public.debate_pares to service_role;

-- The pairs still to review, closest first, as one jsonb array: rows would be cut at PostgREST's max_rows.
-- Vectors are normalized once in memory, so each comparison is an inner product and never reads them from disk again.
create function public.pares_para_debate(p_umbral double precision, p_limite int default null) returns jsonb
language sql stable security definer set search_path = '' set work_mem = '64MB' as $$
  with ideas as materialized (
    select a.id, a.autor_id, a.tema_id, extensions.l2_normalize(a.vector) as v
      from public.afirmaciones a
      join public.autores u on u.id = a.autor_id
      join public.materiales m on m.id = a.material_id
     where a.vector is not null
       and a.modelo_vector = public.modelo_de_huellas_vigente()
       and not a.excluida
       and u.nombre_normalizado <> 'sin autor'
       and u.borrar_desde is null
       and m.borrar_desde is null
  ),
  cruces as (
    select x.id as a, y.id as b,
           coalesce(x.tema_id = y.tema_id, false) as mismo_tema,
           -(x.v operator(extensions.<#>) y.v) as similitud
      from ideas x
      join ideas y on x.id < y.id and x.autor_id <> y.autor_id
    -- A fence: without it the similarity is computed again in every place that reads it.
    offset 0
  ),
  pendientes as (
    select c.a, c.b, c.similitud, c.mismo_tema
      from cruces c
     where (c.mismo_tema or c.similitud >= p_umbral)
       and not exists (
         select 1
           from public.debate_pares d
           join public.afirmaciones ia on ia.id = d.afirmacion_a
           join public.afirmaciones ib on ib.id = d.afirmacion_b
          where d.afirmacion_a = c.a and d.afirmacion_b = c.b
            and d.huella_a = public.huella_de_debate(ia.texto, ia.postura)
            and d.huella_b = public.huella_de_debate(ib.texto, ib.postura)
       )
     order by c.similitud desc, c.a, c.b
     limit p_limite
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object('a', p.a, 'b', p.b, 'similitud', p.similitud, 'mismo_tema', p.mismo_tema)
      order by p.similitud desc, p.a, p.b
    ),
    '[]'::jsonb
  )
  from pendientes p
$$;
revoke execute on function public.pares_para_debate(double precision, int) from public, anon, authenticated;
grant execute on function public.pares_para_debate(double precision, int) to service_role;

-- One batch, all or nothing. Each side comes as Claude read it ({ id, texto, postura }): a pair whose idea changed or
-- disappeared meanwhile is left out and counted, so it stays pending with its new text.
create function public.guardar_pares_de_debate(p_pares jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_guardados int;
begin
  insert into public.debate_pares
    (afirmacion_a, afirmacion_b, veredicto, razon, depende_de, seguro, similitud, mismo_tema, huella_a, huella_b,
     modelo, version_prompt)
  select ia.id, ib.id, r.veredicto, r.razon, r.depende_de, r.seguro, r.similitud, r.mismo_tema,
         public.huella_de_debate(ia.texto, ia.postura), public.huella_de_debate(ib.texto, ib.postura),
         r.modelo, r.version_prompt
    from jsonb_to_recordset(p_pares) as r(
           a jsonb, b jsonb, veredicto text, razon text, depende_de text[], seguro boolean,
           similitud double precision, mismo_tema boolean, modelo text, version_prompt text)
    join public.afirmaciones ia on ia.id = (r.a ->> 'id')::uuid
    join public.afirmaciones ib on ib.id = (r.b ->> 'id')::uuid
   where public.huella_de_debate(ia.texto, ia.postura) = public.huella_de_debate(r.a ->> 'texto', r.a ->> 'postura')
     and public.huella_de_debate(ib.texto, ib.postura) = public.huella_de_debate(r.b ->> 'texto', r.b ->> 'postura')
     for key share of ia, ib
  on conflict (afirmacion_a, afirmacion_b) do update set
    veredicto = excluded.veredicto, razon = excluded.razon, depende_de = excluded.depende_de,
    seguro = excluded.seguro, similitud = excluded.similitud, mismo_tema = excluded.mismo_tema,
    huella_a = excluded.huella_a, huella_b = excluded.huella_b, modelo = excluded.modelo,
    version_prompt = excluded.version_prompt, revisado_en = now();
  get diagnostics v_guardados = row_count;
  return jsonb_build_object('guardados', v_guardados, 'omitidos', jsonb_array_length(p_pares) - v_guardados);
end $$;
revoke execute on function public.guardar_pares_de_debate(jsonb) from public, anon, authenticated;
grant execute on function public.guardar_pares_de_debate(jsonb) to service_role;

-- Off until 2b shows Coni what it pays for.
alter table public.ajustes add column debates_nocturnos_activo boolean not null default false;

insert into public.inventario_de_datos
  (clave, orden, dato, para_que, proveedor, pais, plazo, regla_de_borrado, plazo_dias)
values (
  'comparaciones_de_ideas', 14, 'Las comparaciones entre lo que dicen tus autores',
  'Encontrar dónde tus autores no están de acuerdo.', 'Supabase', 'Estados Unidos',
  'Se borran cuando se borra una de las dos ideas o su material. El respaldo nocturno guarda una copia hasta 30 días.',
  null, null
)
on conflict (clave) do nothing;
