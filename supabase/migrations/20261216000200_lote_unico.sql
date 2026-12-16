-- Change 5d-3: one weekly batch of at most five items, the proposed voices first and the doubtful tags after them.
-- Positions are unique across both item tables of a batch: only llenar_lote_de_etiquetas writes them.
create table public.lote_de_voces_items (
  lote_id uuid not null references public.lotes_de_etiquetas (id) on delete cascade,
  posicion smallint not null check (posicion between 1 and 5),
  voz_id uuid not null references public.voces (id) on delete cascade,
  primary key (lote_id, posicion),
  unique (lote_id, voz_id)
);
create index lote_de_voces_items_voz on public.lote_de_voces_items (voz_id);

alter table public.lote_de_voces_items enable row level security;
revoke all on public.lote_de_voces_items from anon, authenticated;
grant select on public.lote_de_voces_items to authenticated;
grant all on public.lote_de_voces_items to service_role;
create policy "coni y wav leen voces de lotes" on public.lote_de_voces_items
  for select to authenticated using (public.es_coni() or public.es_mantenedor());

-- 20261203000100's filler (tags unchanged), now in plpgsql: first up to five proposed voices of visible materials
-- (most ideas first, then the oldest, then by id; the audience never waits for her, as esPorConfirmar), then up to
-- five minus those voices in tags, at the positions after them.
create or replace function public.llenar_lote_de_etiquetas(p_lote uuid, p_semana date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_voces integer;
begin
  insert into public.lote_de_voces_items (lote_id, posicion, voz_id)
  select p_lote, (row_number() over (order by e.afirmaciones desc, e.creada_en, e.id))::smallint, e.id
  from (
    select v.id, v.afirmaciones, v.creada_en
    from public.voces v
    join public.materiales_visibles m on m.id = v.material_id
    where v.estado = 'propuesta' and v.rol <> 'publico'
    order by v.afirmaciones desc, v.creada_en, v.id
    limit 5
  ) e;
  get diagnostics v_voces = row_count;

  with dudosas as (
    select * from public.etiquetas_dudosas()
  ),
  anterior as (
    select i.posicion, i.afirmacion_id, i.campo, i.red, i.marca_id
    from public.lote_de_etiquetas_items i
    where i.lote_id = (
      select l.id from public.lotes_de_etiquetas l where l.semana < p_semana order by l.semana desc limit 1
    )
  ),
  candidatos as (
    select 0 as prioridad, a.posicion::integer as orden, d.creada_en,
           d.afirmacion_id, d.campo, d.red, d.marca_id, d.motivo
    from anterior a
    join dudosas d on d.afirmacion_id = a.afirmacion_id and d.campo = a.campo and d.red = a.red
      and d.marca_id is not distinct from a.marca_id
    union all
    select 1, array_position(array['sin_clasificar', 'otro', 'retirado', 'gancho', 'certeza_baja'], d.motivo),
           d.creada_en, d.afirmacion_id, d.campo, d.red, d.marca_id, d.motivo
    from dudosas d
  ),
  uno_por_afirmacion as (
    select distinct on (c.afirmacion_id) c.*
    from candidatos c
    order by c.afirmacion_id, c.prioridad, c.orden,
      array_position(
        array['tipo', 'evidencia', 'problema', 'solucion', 'emocion', 'publico', 'dato', 'caso', 'tipo_de_gancho'],
        c.campo
      ),
      c.red, c.marca_id
  ),
  elegidos as (
    select u.* from uno_por_afirmacion u
    order by u.prioridad, u.orden, u.creada_en, u.afirmacion_id
    limit 5 - v_voces
  )
  insert into public.lote_de_etiquetas_items (lote_id, posicion, afirmacion_id, campo, red, marca_id, motivo)
  select p_lote, (v_voces + row_number() over (order by e.prioridad, e.orden, e.creada_en, e.afirmacion_id))::smallint,
         e.afirmacion_id, e.campo, e.red, e.marca_id, e.motivo
  from elegidos e;
end
$$;

-- The week's voices, read only: lote_de_la_semana builds the batch on Coni's first read and the page calls it first.
-- Done when the voice is confirmed now, whichever screen confirmed it. A voice of a material deleted since is gone.
create function public.voces_de_la_semana()
returns table (posicion smallint, voz_id uuid, hecha boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_semana date := date_trunc('week', now() at time zone 'America/Santiago')::date;
begin
  if not (public.es_coni() or public.es_mantenedor()) then
    raise exception using errcode = '42501', message = 'solo_coni';
  end if;
  return query
  select i.posicion, i.voz_id, v.estado = 'confirmada'
  from public.lote_de_voces_items i
  join public.lotes_de_etiquetas l on l.id = i.lote_id
  join public.voces v on v.id = i.voz_id
  join public.materiales_visibles m on m.id = v.material_id
  where l.semana = v_semana
  order by i.posicion;
end
$$;

-- As 20261114000900: the filler runs only inside lote_de_la_semana (as its owner); sessions read through the functions.
revoke execute on function public.llenar_lote_de_etiquetas(uuid, date) from public, anon, authenticated;
revoke execute on function public.voces_de_la_semana() from public, anon;
grant execute on function public.voces_de_la_semana() to authenticated;
