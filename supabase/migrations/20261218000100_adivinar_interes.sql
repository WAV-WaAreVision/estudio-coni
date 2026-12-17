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

-- Sessions cannot read calibraciones_de_parecido; the guess needs only the current model and the cut.
create function public.calibracion_de_territorio()
returns table (modelo text, corte numeric)
language sql stable security definer set search_path = '' as $$
  select k.modelo, k.territorio_nuevo from public.calibraciones_de_parecido k where k.vigente
$$;
revoke execute on function public.calibracion_de_territorio() from public, anon;
grant execute on function public.calibracion_de_territorio() to authenticated, service_role;

-- One guess for one topic in one network. Invoker: it reads only what the session may read (Coni and WAV).
-- motivo: calificado, sin_centroide, pocos_calificados, territorio_nuevo, sin_adivinar, adivinado.
create function public.adivinar_interes(p_tema uuid, p_red text)
returns table (nivel text, territorio_nuevo boolean, seguridad numeric, vecinos text[], motivo text)
language sql stable set search_path = '' as $$
  with calibracion as (
    select k.modelo, k.corte from public.calibracion_de_territorio() k
  ),
  ultimas as (
    select distinct on (c.tema_id) c.tema_id, c.nivel, c.origen
      from public.tema_calificaciones c
     where c.red = p_red
     order by c.tema_id, c.creada_en desc, c.id desc
  ),
  propio as (
    select t.centroide, t.modelo_centroide from public.temas t where t.id = p_tema and t.fusionado_en is null
  ),
  -- Decision 2: only her own ratings (never a fusion's) form the base, so the app never learns from itself.
  base as (
    select t.nombre, u.nivel, (1 - (t.centroide operator(extensions.<=>) p.centroide))::numeric as s
      from ultimas u
      join public.temas t on t.id = u.tema_id
     cross join propio p
     cross join calibracion k
     where t.fusionado_en is null and t.id <> p_tema and t.modelo_centroide = k.modelo
       and u.nivel <> 'sin' and u.origen in ('temas', 'carta', 'preguntas')
  ),
  -- The 5 nearest; ties by name so the same data gives the same answer.
  cerca as (select b.* from base b order by b.s desc, b.nombre limit 5),
  -- Weighted vote; ties: medio, then the level whose best neighbour is nearest.
  ganador as (
    select v.nivel, v.peso
      from (select c.nivel, sum(c.s) as peso, max(c.s) as mejor from cerca c group by c.nivel) v
     order by v.peso desc, (v.nivel = 'medio') desc, v.mejor desc
     limit 1
  ),
  resumen as (
    select
      exists (select 1 from ultimas u where u.tema_id = p_tema and u.nivel <> 'sin') as calificado,
      not exists (select 1 from propio p join calibracion k on p.modelo_centroide = k.modelo) as sin_centroide,
      (select count(*) from base) as n,
      (select max(c.s) from cerca c) as mejor,
      (select k.corte from calibracion k) as corte,
      (select g.nivel from ganador g) as nivel,
      (select round(g.peso / nullif((select sum(c.s) from cerca c), 0), 2) from ganador g) as seguridad
  ),
  decision as (
    select r.*,
           case
             when r.calificado then 'calificado'
             when r.sin_centroide then 'sin_centroide'
             when r.n < 10 then 'pocos_calificados'
             when r.mejor < r.corte then 'territorio_nuevo'
             when r.seguridad < 0.6 then 'sin_adivinar'
             else 'adivinado'
           end as motivo
      from resumen r
  )
  select
    case when d.motivo = 'adivinado' then d.nivel end,
    d.motivo = 'territorio_nuevo',
    case when d.motivo in ('adivinado', 'sin_adivinar') then d.seguridad end,
    case when d.motivo = 'adivinado'
         then array(select c.nombre from cerca c where c.nivel = d.nivel order by c.s desc, c.nombre limit 2)
         else '{}'::text[] end,
    d.motivo
  from decision d
$$;
revoke execute on function public.adivinar_interes(uuid, text) from public, anon;
grant execute on function public.adivinar_interes(uuid, text) to authenticated, service_role;

-- One row per live topic and network she has not rated. Read by Temas, the topic page, the questions and the Taller.
create view public.tema_interes_adivinado with (security_invoker = true) as
select t.id as tema_id, r.red, a.nivel, a.territorio_nuevo, a.seguridad, a.vecinos, a.motivo
  from public.temas t
 cross join (values ('instagram'), ('linkedin')) as r (red)
 cross join lateral public.adivinar_interes(t.id, r.red) a
 where t.fusionado_en is null and a.motivo <> 'calificado';
revoke all on public.tema_interes_adivinado from anon, authenticated;
grant select on public.tema_interes_adivinado to authenticated, service_role;
