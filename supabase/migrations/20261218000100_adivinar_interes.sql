-- Change 3b (issue 25): the app guesses Coni's interest from her 5 nearest rated topics and marks new territory.
-- Spec docs/superpowers/specs/2026-12-17-territorio-3b-design.md, plan docs/superpowers/plans/2026-12-17-territorio-3b.md.

-- Decision 5: data, not code. Mean centroids of one field sit at 0.70 to 0.93 from their nearest topic (17-12-2026),
-- so the kit's 0.6 would never fire. The pilot round (change 1c) recalibrates it here.
alter table public.calibraciones_de_parecido
  add column territorio_nuevo numeric not null default 0.75 check (territorio_nuevo between 0 and 1);

alter table public.tema_calificaciones drop constraint tema_calificaciones_origen_check;
alter table public.tema_calificaciones add constraint tema_calificaciones_origen_check
  check (origen in ('temas', 'carta', 'preguntas', 'fusion', 'deshacer_fusion'));
-- What the app was guessing when Coni gave her first rating; null when it was not guessing. «Acerté» reads it.
alter table public.tema_calificaciones
  add column nivel_adivinado text check (nivel_adivinado in ('alto', 'medio', 'bajo'));

-- Sessions cannot read calibraciones_de_parecido; the guess needs only the current model and the cut, and only
-- members (Coni, WAV, the service) get them.
create function public.calibracion_de_territorio()
returns table (modelo text, corte numeric)
language sql stable security definer set search_path = '' as $$
  select k.modelo, k.territorio_nuevo
    from public.calibraciones_de_parecido k
   where k.vigente and (public.es_coni() or public.es_mantenedor() or auth.role() = 'service_role')
$$;
revoke execute on function public.calibracion_de_territorio() from public, anon;
grant execute on function public.calibracion_de_territorio() to authenticated, service_role;

-- Decision 2: only her own ratings form the base, so the app never learns from itself. Undoing a merge restores her own
-- earlier level, so it counts; a merge's inherited level does not. The single source of the rule: the guess reads it,
-- and so does «llevas N» on Temas. Invoker: it reads only what the session may read.
create function public.base_de_adivinanza(p_red text)
returns table (id uuid, nombre text, centroide extensions.vector, nivel text)
language sql stable set search_path = '' as $$
  with ultimas as (
    select distinct on (c.tema_id) c.tema_id, c.nivel, c.origen
      from public.tema_calificaciones c
     where c.red = p_red
     order by c.tema_id, c.creada_en desc, c.id desc
  )
  select t.id, t.nombre, t.centroide, u.nivel
    from ultimas u
    join public.temas t on t.id = u.tema_id
    join public.calibracion_de_territorio() k on t.modelo_centroide = k.modelo
   where t.fusionado_en is null
     and u.nivel <> 'sin' and u.origen in ('temas', 'carta', 'preguntas', 'deshacer_fusion')
$$;
revoke execute on function public.base_de_adivinanza(text) from public, anon;
grant execute on function public.base_de_adivinanza(text) to authenticated, service_role;

-- «Califica unos 10 temas … (llevas N)»: the size of the base, so the nudge and the guess never disagree.
create function public.calificados_para_adivinar(p_red text)
returns integer
language sql stable set search_path = '' as $$
  select count(*)::integer from public.base_de_adivinanza(p_red)
$$;
revoke execute on function public.calificados_para_adivinar(text) from public, anon;
grant execute on function public.calificados_para_adivinar(text) to authenticated, service_role;

-- The guesses of one network, for every live topic she has not rated or for p_tema alone. Set-based: the latest
-- ratings and the base are read once, then each topic takes its 5 nearest. Invoker: it reads only what the session
-- may read (Coni and WAV).
-- motivo: calificado (only when asked by id), sin_centroide, pocos_calificados, territorio_nuevo, sin_adivinar,
-- adivinado.
create function public.adivinar_interes(p_red text, p_tema uuid default null)
returns table (tema_id uuid, nivel text, territorio_nuevo boolean, seguridad numeric, vecinos text[], motivo text)
language sql stable rows 200 set search_path = '' as $$
  with calibracion as materialized (
    select k.modelo, k.corte from public.calibracion_de_territorio() k
  ),
  ultimas as materialized (
    select distinct on (c.tema_id) c.tema_id, c.nivel, c.origen
      from public.tema_calificaciones c
     where c.red = p_red
     order by c.tema_id, c.creada_en desc, c.id desc
  ),
  base as materialized (
    select b.id, b.nombre, b.centroide, b.nivel from public.base_de_adivinanza(p_red) b
  ),
  total as (select count(*) as n from base),
  candidatos as materialized (
    select t.id, t.centroide, t.modelo_centroide,
           exists (select 1 from ultimas u where u.tema_id = t.id and u.nivel <> 'sin') as calificado
      from public.temas t
     where t.fusionado_en is null and (p_tema is null or t.id = p_tema)
  ),
  -- The 5 nearest, only for topics that get that far; ties by name so the same data gives the same answer.
  cerca as (
    select c.id as tema_id, v.nombre, v.nivel, v.s
      from candidatos c
      join calibracion k on c.modelo_centroide = k.modelo
     cross join total
     cross join lateral (
       select b.nombre, b.nivel, (1 - (b.centroide operator(extensions.<=>) c.centroide))::numeric as s
         from base b
        where b.id <> c.id
        order by s desc, b.nombre
        limit 5
     ) v
     where not c.calificado and total.n >= 10
  ),
  suma as (
    select c.tema_id, sum(c.s) as total, max(c.s) as mejor from cerca c group by c.tema_id
  ),
  -- Weighted vote; ties: medio, then the level whose best neighbour is nearest.
  ganador as (
    select distinct on (v.tema_id) v.tema_id, v.nivel, v.peso
      from (
        select c.tema_id, c.nivel, sum(c.s) as peso, max(c.s) as mejor from cerca c group by c.tema_id, c.nivel
      ) v
     order by v.tema_id, v.peso desc, (v.nivel = 'medio') desc, v.mejor desc
  ),
  decision as (
    select c.id as tema_id, g.nivel,
           case when a.total > 0 then round(g.peso / a.total, 2) end as seguridad,
           case
             when c.calificado then 'calificado'
             when k.modelo is null or c.modelo_centroide <> k.modelo then 'sin_centroide'
             when (select n from total) < 10 then 'pocos_calificados'
             when a.mejor < k.corte then 'territorio_nuevo'
             -- Cosines can be negative: a missing, zero or negative total is never «adivinado».
             when a.total is null or a.total <= 0 or round(g.peso / a.total, 2) < 0.6 then 'sin_adivinar'
             else 'adivinado'
           end as motivo
      from candidatos c
      left join calibracion k on true
      left join suma a on a.tema_id = c.id
      left join ganador g on g.tema_id = c.id
     where p_tema is not null or not c.calificado
  )
  select
    d.tema_id,
    case when d.motivo = 'adivinado' then d.nivel end,
    d.motivo = 'territorio_nuevo',
    case when d.motivo in ('adivinado', 'sin_adivinar') then d.seguridad end,
    case when d.motivo = 'adivinado'
         then array(
           select c.nombre from cerca c where c.tema_id = d.tema_id and c.nivel = d.nivel
            order by c.s desc, c.nombre limit 2
         )
         else '{}'::text[] end,
    d.motivo
  from decision d
$$;
revoke execute on function public.adivinar_interes(text, uuid) from public, anon;
grant execute on function public.adivinar_interes(text, uuid) to authenticated, service_role;

-- One row per live topic and network she has not rated. Read by Temas, the topic page, the questions and the Taller.
create view public.tema_interes_adivinado with (security_invoker = true) as
select a.tema_id, r.red, a.nivel, a.territorio_nuevo, a.seguridad, a.vecinos, a.motivo
  from (values ('instagram'), ('linkedin')) as r (red)
 cross join lateral public.adivinar_interes(r.red) a;
revoke all on public.tema_interes_adivinado from anon, authenticated;
grant select on public.tema_interes_adivinado to authenticated, service_role;
