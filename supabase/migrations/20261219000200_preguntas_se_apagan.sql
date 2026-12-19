-- Change 3c (issue 25), decision 4: fading «alto» topics go first in 3b's weekly batch, inside its 5 slots.
alter table public.lote_de_preguntas_items
  add column tipo text not null default 'adivinanza' check (tipo in ('adivinanza', 'se_apaga'));

-- Order (Federico, 19-12-2026: fading «alto» go first): last week's fading items still fading, then new fading «alto»
-- topics (oldest renewal first), then last week's guesses still unrated, then 3b's guesses and new territory. The
-- 10-rating minimum of 3b applies to guesses only.
create or replace function public.llenar_lote_de_preguntas(p_lote uuid, p_semana date) returns void
language sql set search_path = '' as $$
  with apagandose as materialized (
    select w.tema_id, w.red, w.renovado_en from public.interes_con_peso() w where w.se_apaga
  ),
  anteriores as (
    select i.tema_id, i.red, i.tipo, case i.tipo when 'se_apaga' then 0 else 2 end as prioridad,
           i.posicion::numeric as orden, t.creado_en
      from public.lote_de_preguntas_items i
      join public.lotes_de_preguntas l on l.id = i.lote_id
      join public.temas t on t.id = i.tema_id
     where l.semana = (select max(x.semana) from public.lotes_de_preguntas x where x.semana < p_semana)
       and case i.tipo
             when 'se_apaga' then exists (select 1 from apagandose a where a.tema_id = i.tema_id and a.red = i.red)
             else public.pregunta_pendiente(i.tema_id, i.red)
           end
  ),
  se_apagan as (
    select a.tema_id, a.red, 'se_apaga'::text as tipo, 1 as prioridad,
           extract(epoch from a.renovado_en)::numeric as orden, t.creado_en
      from apagandose a
      join public.temas t on t.id = a.tema_id
  ),
  adivinadas as (
    select a.tema_id, a.red, 'adivinanza'::text as tipo,
           case when a.motivo in ('adivinado', 'sin_adivinar') then 3 else 4 end as prioridad,
           case when a.motivo in ('adivinado', 'sin_adivinar') then abs(a.seguridad - 0.6) else 0 end as orden,
           t.creado_en
      from public.tema_interes_adivinado a
      join public.temas t on t.id = a.tema_id
     where a.motivo in ('adivinado', 'sin_adivinar', 'territorio_nuevo')
  ),
  todas as (
    select distinct on (u.tema_id, u.red) u.tema_id, u.red, u.tipo, u.prioridad, u.orden, u.creado_en
      from (
        select * from anteriores
        union all select * from se_apagan
        union all select * from adivinadas
      ) u
     order by u.tema_id, u.red, u.prioridad
  ),
  elegidas as (
    select * from todas order by prioridad, orden, creado_en, tema_id, red limit 5
  )
  insert into public.lote_de_preguntas_items (lote_id, posicion, tema_id, red, tipo)
  select p_lote, (row_number() over (order by e.prioridad, e.orden, e.creado_en, e.tema_id, e.red))::smallint,
         e.tema_id, e.red, e.tipo
    from elegidas e
$$;

-- The return type grows (tipo, renovado_en): drop and create again, with 3b's grants.
drop function public.preguntas_de_la_semana();
-- estado of an adivinanza: as 3b. Of a se_apaga: no_esta (merged); respondida (a confirmacion or preguntas row since
-- the batch); anclada (anchored: a fading item never is, so it came after); pendiente (still fading); calificada.
create function public.preguntas_de_la_semana()
returns table (posicion smallint, tema_id uuid, red text, tipo text, estado text, renovado_en timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_semana date := date_trunc('week', now() at time zone 'America/Santiago')::date;
  v_lote uuid;
begin
  if not public.es_coni() then
    raise exception using errcode = '42501', message = 'solo_coni';
  end if;
  insert into public.lotes_de_preguntas (semana) values (v_semana)
  on conflict (semana) do nothing
  returning id into v_lote;
  if v_lote is not null then
    perform public.llenar_lote_de_preguntas(v_lote, v_semana);
  end if;

  return query
  with pesos as materialized (select w.tema_id, w.red, w.renovado_en, w.se_apaga from public.interes_con_peso() w)
  select i.posicion, i.tema_id, i.red, i.tipo,
         case
           when t.fusionado_en is not null then 'no_esta'
           when i.tipo = 'adivinanza' then
             case
               when public.pregunta_pendiente(i.tema_id, i.red) then 'pendiente'
               when (public.calificacion_actual(i.tema_id, i.red)).origen = 'preguntas' then 'respondida'
               else 'calificada'
             end
           when exists (
             select 1 from public.tema_calificaciones c
              where c.tema_id = i.tema_id and c.red = i.red
                and c.origen in ('confirmacion', 'preguntas') and c.creada_en >= l.creado_en
           ) then 'respondida'
           when exists (select 1 from public.tema_anclas a where a.tema_id = i.tema_id and a.red = i.red) then 'anclada'
           when coalesce(w.se_apaga, false) then 'pendiente'
           else 'calificada'
         end,
         case when i.tipo = 'se_apaga' then w.renovado_en end
    from public.lote_de_preguntas_items i
    join public.lotes_de_preguntas l on l.id = i.lote_id
    join public.temas t on t.id = i.tema_id
    left join pesos w on w.tema_id = i.tema_id and w.red = i.red
   where l.semana = v_semana
   order by i.posicion;
end
$$;
revoke execute on function public.preguntas_de_la_semana() from public, anon;
grant execute on function public.preguntas_de_la_semana() to authenticated;
