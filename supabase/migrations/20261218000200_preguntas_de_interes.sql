-- Change 3b (issue 25): up to 5 questions a week about her interest, the 6c-2 batch pattern
-- (supabase/migrations/20261114000900_*.sql). Built on Coni's first read of the Chilean week, no Trigger task.

create table public.lotes_de_preguntas (
  id uuid primary key default gen_random_uuid(),
  semana date not null unique,
  creado_en timestamptz not null default now()
);

create table public.lote_de_preguntas_items (
  lote_id uuid not null references public.lotes_de_preguntas (id) on delete cascade,
  posicion smallint not null check (posicion between 1 and 5),
  -- Cascade: a deleted topic's question has nothing to show.
  tema_id uuid not null references public.temas (id) on delete cascade,
  red text not null check (red in ('instagram', 'linkedin')),
  primary key (lote_id, posicion),
  unique (lote_id, tema_id, red)
);
create index lote_de_preguntas_items_tema on public.lote_de_preguntas_items (tema_id);

alter table public.lotes_de_preguntas enable row level security;
alter table public.lote_de_preguntas_items enable row level security;
revoke all on public.lotes_de_preguntas, public.lote_de_preguntas_items from anon, authenticated;
grant select on public.lotes_de_preguntas, public.lote_de_preguntas_items to service_role;

-- An item is pending while the topic is live and unrated in that network.
create function public.pregunta_pendiente(p_tema uuid, p_red text) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.temas t where t.id = p_tema and t.fusionado_en is null)
     and coalesce((public.calificacion_actual(p_tema, p_red)).nivel, 'sin') = 'sin'
$$;

-- Order: last week's unanswered items, then guesses with seguridad closest to 0.6 (either side), then new territory;
-- the older topic first at equal standing.
create function public.llenar_lote_de_preguntas(p_lote uuid, p_semana date) returns void
language sql set search_path = '' as $$
  with anteriores as (
    select i.tema_id, i.red, 0 as prioridad, i.posicion::numeric as orden, t.creado_en
      from public.lote_de_preguntas_items i
      join public.lotes_de_preguntas l on l.id = i.lote_id
      join public.temas t on t.id = i.tema_id
     where l.semana = (select max(x.semana) from public.lotes_de_preguntas x where x.semana < p_semana)
       and public.pregunta_pendiente(i.tema_id, i.red)
  ),
  adivinadas as (
    select a.tema_id, a.red,
           case when a.motivo in ('adivinado', 'sin_adivinar') then 1 else 2 end as prioridad,
           case when a.motivo in ('adivinado', 'sin_adivinar') then abs(a.seguridad - 0.6) else 0 end as orden,
           t.creado_en
      from public.tema_interes_adivinado a
      join public.temas t on t.id = a.tema_id
     where a.motivo in ('adivinado', 'sin_adivinar', 'territorio_nuevo')
  ),
  todas as (
    select distinct on (u.tema_id, u.red) u.tema_id, u.red, u.prioridad, u.orden, u.creado_en
      from (select * from anteriores union all select * from adivinadas) u
     order by u.tema_id, u.red, u.prioridad
  ),
  elegidas as (
    select * from todas order by prioridad, orden, creado_en, tema_id, red limit 5
  )
  insert into public.lote_de_preguntas_items (lote_id, posicion, tema_id, red)
  select p_lote, (row_number() over (order by e.prioridad, e.orden, e.creado_en, e.tema_id, e.red))::smallint,
         e.tema_id, e.red
    from elegidas e
$$;

-- estado: pendiente, respondida (from this page), calificada (from Temas), no_esta (merged).
create function public.preguntas_de_la_semana()
returns table (posicion smallint, tema_id uuid, red text, estado text)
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
  select i.posicion, i.tema_id, i.red,
         case
           when t.fusionado_en is not null then 'no_esta'
           when public.pregunta_pendiente(i.tema_id, i.red) then 'pendiente'
           when (public.calificacion_actual(i.tema_id, i.red)).origen = 'preguntas' then 'respondida'
           else 'calificada'
         end
    from public.lote_de_preguntas_items i
    join public.lotes_de_preguntas l on l.id = i.lote_id
    join public.temas t on t.id = i.tema_id
   where l.semana = v_semana
   order by i.posicion;
end
$$;

revoke execute on function
  public.pregunta_pendiente(uuid, text),
  public.llenar_lote_de_preguntas(uuid, date)
from public, anon, authenticated;
revoke execute on function public.preguntas_de_la_semana() from public, anon;
grant execute on function public.preguntas_de_la_semana() to authenticated;
