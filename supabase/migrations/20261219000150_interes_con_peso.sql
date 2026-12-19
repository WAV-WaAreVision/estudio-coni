-- Change 3c (issue 25): a rating's current strength, computed on read (decision 6, no nightly job).
-- peso = 1 when anchored; else 0.5 ^ (days since renovado_en / (rhythm × 30)). valor = level value × peso.
-- renovado_en = the latest of the topic's latest rating row in that network (any origin: a merge resets the clock) and
-- its latest Taller combination (combinaciones has no network, so it renews both; decision 1).
-- Invoker: Coni and WAV read through RLS, the motor with service_role; ritmos_de_interes gives another account nothing.
create function public.interes_con_peso(p_red text default null)
returns table (
  tema_id uuid,
  red text,
  nivel text,
  peso numeric,
  valor numeric,
  anclado boolean,
  renovado_en timestamptz,
  se_apaga boolean
)
language sql stable set search_path = '' as $$
  with ritmos as materialized (
    select r.red, r.meses from public.ritmos_de_interes() r where p_red is null or r.red = p_red
  ),
  ultimas as materialized (
    select distinct on (c.tema_id, c.red) c.tema_id, c.red, c.nivel, c.creada_en
      from public.tema_calificaciones c
     where p_red is null or c.red = p_red
     order by c.tema_id, c.red, c.creada_en desc, c.id desc
  ),
  vigentes as materialized (
    select u.tema_id, u.red, u.nivel, u.creada_en, k.meses
      from ultimas u
      join ritmos k on k.red = u.red
      join public.temas t on t.id = u.tema_id and t.fusionado_en is null
     where u.nivel <> 'sin'
  ),
  usos as (
    select x.tema_id, max(b.creada_en) as usada_en
      from public.combinaciones b
     cross join lateral unnest(b.temas) as x (tema_id)
     where x.tema_id in (select v.tema_id from vigentes v)
     group by x.tema_id
  ),
  renovados as (
    select v.tema_id, v.red, v.nivel, v.meses,
           greatest(v.creada_en, coalesce(s.usada_en, v.creada_en)) as renovado_en,
           a.tema_id is not null as anclado
      from vigentes v
      left join usos s on s.tema_id = v.tema_id
      left join public.tema_anclas a on a.tema_id = v.tema_id and a.red = v.red
  ),
  pesados as (
    select r.*,
           case when r.anclado then 1::numeric
                -- greatest: a clock a hair ahead never makes a weight above 1.
                else round(power(0.5::numeric,
                       greatest(0, extract(epoch from (now() - r.renovado_en)))::numeric / 86400 / (r.meses * 30)), 4)
           end as peso
      from renovados r
  )
  select p.tema_id, p.red, p.nivel, p.peso,
         p.peso * case p.nivel when 'alto' then 1 when 'medio' then 0 else -1 end,
         p.anclado, p.renovado_en,
         p.nivel = 'alto' and not p.anclado and p.peso < 0.5
    from pesados p
$$;
revoke execute on function public.interes_con_peso(text) from public, anon;
grant execute on function public.interes_con_peso(text) to authenticated, service_role;
