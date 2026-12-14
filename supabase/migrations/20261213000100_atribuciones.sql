-- Change 5e: the symposium claims take minute, voice and author from a Gemini transcript without being reprocessed.
-- One row per claim: what the match found, and what the claim had before, so it can be put back exactly.
create table public.atribuciones (
  afirmacion_id uuid primary key references public.afirmaciones (id) on delete cascade,
  material_id uuid not null references public.materiales (id) on delete cascade,
  clase text not null check (clase in ('seguro', 'dudoso', 'sin_calce')),
  puntaje numeric(4, 3) not null,
  segundo_puntaje numeric(4, 3) not null,
  etiqueta text,
  segundo integer,
  hasta integer,
  voz_anterior uuid,
  autor_anterior uuid,
  ubicacion_anterior jsonb not null,
  aplicada_en timestamptz,
  creada_en timestamptz not null default now()
);
create index atribuciones_material on public.atribuciones (material_id);

alter table public.atribuciones enable row level security;
revoke all on public.atribuciones from anon, authenticated;
grant select on public.atribuciones to authenticated;
create policy "wav lee atribuciones" on public.atribuciones for select to authenticated using (public.es_mantenedor());

-- The test run: the match may change between runs, what the claim had before is taken only the first time.
create function public.registrar_atribucion(p_material uuid, p_filas jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.atribuciones as a
    (afirmacion_id, material_id, clase, puntaje, segundo_puntaje, etiqueta, segundo, hasta,
     voz_anterior, autor_anterior, ubicacion_anterior)
  select f.id, f.material_id, r.clase, r.puntaje, r.segundo_puntaje, r.etiqueta, floor(r.segundo)::integer,
         ceil(r.hasta)::integer, f.voz_id, f.autor_id, f.ubicacion
  from jsonb_to_recordset(p_filas) as r(afirmacion_id uuid, clase text, puntaje numeric, segundo_puntaje numeric,
                                        etiqueta text, segundo numeric, hasta numeric)
  join public.afirmaciones f on f.id = r.afirmacion_id and f.material_id = p_material
  on conflict (afirmacion_id) do update
    set clase = excluded.clase, puntaje = excluded.puntaje, segundo_puntaje = excluded.segundo_puntaje,
        etiqueta = excluded.etiqueta, segundo = excluded.segundo, hasta = excluded.hasta;
end $$;

-- Writes the decisions of one material in one statement; a null voice or author keeps the claim's own. Returns how many
-- claims changed, so a rerun after nothing changed reports 0.
create function public.aplicar_atribucion(p_material uuid, p_decisiones jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  cambiadas integer;
begin
  with d as (
    select * from jsonb_to_recordset(p_decisiones) as d(afirmacion_id uuid, ubicacion jsonb, voz_id uuid, autor_id uuid)
  ), cambio as (
    update public.afirmaciones f
    set ubicacion = d.ubicacion, voz_id = coalesce(d.voz_id, f.voz_id), autor_id = coalesce(d.autor_id, f.autor_id)
    from d
    join public.atribuciones a on a.afirmacion_id = d.afirmacion_id
    where f.id = d.afirmacion_id and f.material_id = p_material and a.material_id = p_material
      and (f.ubicacion, f.voz_id, f.autor_id)
          is distinct from (d.ubicacion, coalesce(d.voz_id, f.voz_id), coalesce(d.autor_id, f.autor_id))
    returning f.id
  )
  update public.atribuciones a set aplicada_en = now() from cambio where a.afirmacion_id = cambio.id;
  get diagnostics cambiadas = row_count;
  return cambiadas;
end $$;

-- Puts every recorded claim back, deletes the voices of those materials (they had none before 5e) and the person
-- authors those voices brought that nothing else uses, then forgets the rows.
create function public.revertir_atribucion(p_materiales uuid[])
returns table (revertidas integer, voces integer, autores integer)
language plpgsql security definer set search_path = '' as $$
declare
  traidos uuid[];
  desde timestamptz;
begin
  select coalesce(array_agg(distinct v.autor_id) filter (where v.autor_id is not null), '{}')
  into traidos from public.voces v where v.material_id = any (p_materiales);
  select min(a.creada_en) into desde from public.atribuciones a where a.material_id = any (p_materiales);

  update public.afirmaciones f
  set ubicacion = a.ubicacion_anterior, voz_id = null, autor_id = a.autor_anterior
  from public.atribuciones a
  where a.afirmacion_id = f.id and a.material_id = any (p_materiales);
  get diagnostics revertidas = row_count;

  delete from public.voces v where v.material_id = any (p_materiales);
  get diagnostics voces = row_count;

  delete from public.autores au
  where au.id = any (traidos) and au.tipo = 'persona' and au.creado_en >= desde
    and not exists (select 1 from public.afirmaciones f where f.autor_id = au.id)
    and not exists (select 1 from public.materiales m where m.autor_id = au.id)
    and not exists (select 1 from public.voces v where v.autor_id = au.id);
  get diagnostics autores = row_count;

  delete from public.atribuciones a where a.material_id = any (p_materiales);
  return next;
end $$;

revoke execute on function public.registrar_atribucion(uuid, jsonb), public.aplicar_atribucion(uuid, jsonb),
  public.revertir_atribucion(uuid[]) from public, anon, authenticated;
grant execute on function public.registrar_atribucion(uuid, jsonb), public.aplicar_atribucion(uuid, jsonb),
  public.revertir_atribucion(uuid[]) to service_role;
