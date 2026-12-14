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

-- The test run: the match may change between runs, what the claim had before is taken only the first time. 5e runs on
-- materials without voices (aplicar saves them), so voz_anterior is always null and revert may delete all their voices.
create function public.registrar_atribucion(p_material uuid, p_filas jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.materiales where id = p_material for update;
  if exists (select 1 from public.voces where material_id = p_material) then
    raise exception using errcode = '55000', message = 'material_con_voces';
  end if;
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

-- Writes the decisions of one material in one statement; a null voice keeps the claim's own. The author is never the
-- caller's: without a voice the claim keeps its own, with one it follows contar_afirmaciones_de_voces (the voice's author
-- if Coni has it confirmed and it is not the audience, else none). Returns the ids of the claims that changed, so a
-- rerun after nothing changed returns none.
create function public.aplicar_atribucion(p_material uuid, p_decisiones jsonb) returns setof uuid
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.materiales where id = p_material for update;
  if exists (
    select 1 from jsonb_to_recordset(p_decisiones) as d(voz_id uuid)
    where d.voz_id is not null
      and not exists (select 1 from public.voces v where v.id = d.voz_id and v.material_id = p_material)
  ) then
    raise exception using errcode = '22023', message = 'voz_de_otro_material';
  end if;
  return query
  with d as (
    select * from jsonb_to_recordset(p_decisiones) as d(afirmacion_id uuid, ubicacion jsonb, voz_id uuid)
  ), nueva as (
    select f.id, d.ubicacion, v.id as voz_id,
           case when v.id is null then f.autor_id
                when v.estado = 'confirmada' and v.rol <> 'publico' then v.autor_id end as autor_id
    from d
    join public.afirmaciones f on f.id = d.afirmacion_id and f.material_id = p_material
    join public.atribuciones a on a.afirmacion_id = f.id and a.material_id = p_material
    left join public.voces v on v.id = coalesce(d.voz_id, f.voz_id)
  ), cambio as (
    update public.afirmaciones f
    set ubicacion = n.ubicacion, voz_id = n.voz_id, autor_id = n.autor_id
    from nueva n
    where f.id = n.id and (f.ubicacion, f.voz_id, f.autor_id) is distinct from (n.ubicacion, n.voz_id, n.autor_id)
    returning f.id
  ), marcada as (
    update public.atribuciones a set aplicada_en = now() from cambio where a.afirmacion_id = cambio.id
    returning a.afirmacion_id
  )
  select m.afirmacion_id from marcada m;
end $$;

-- Puts back only what 5e recorded: a material without rows in atribuciones (never recorded, or already reverted) is not
-- touched. Restores each claim that differs from before, deletes the voices of the recorded materials (registrar refuses a
-- material with voices, so all of them came with aplicar) and the person authors those voices brought that nothing else
-- uses, then forgets the rows.
create function public.revertir_atribucion(p_materiales uuid[])
returns table (revertidas integer, voces integer, autores integer)
language plpgsql security definer set search_path = '' as $$
declare
  registrados uuid[];
  traidos uuid[];
  desde timestamptz;
begin
  perform 1 from public.materiales where id = any (p_materiales) order by id for update;
  select coalesce(array_agg(distinct a.material_id), '{}'), min(a.creada_en)
  into registrados, desde from public.atribuciones a where a.material_id = any (p_materiales);
  revertidas := 0;
  voces := 0;
  autores := 0;
  if cardinality(registrados) = 0 then
    return next;
    return;
  end if;

  select coalesce(array_agg(distinct v.autor_id) filter (where v.autor_id is not null), '{}')
  into traidos from public.voces v where v.material_id = any (registrados);

  update public.afirmaciones f
  set ubicacion = a.ubicacion_anterior, voz_id = a.voz_anterior, autor_id = a.autor_anterior
  from public.atribuciones a
  where a.afirmacion_id = f.id and a.material_id = any (registrados)
    and (f.ubicacion, f.voz_id, f.autor_id) is distinct from (a.ubicacion_anterior, a.voz_anterior, a.autor_anterior);
  get diagnostics revertidas = row_count;

  delete from public.voces v where v.material_id = any (registrados);
  get diagnostics voces = row_count;

  delete from public.autores au
  where au.id = any (traidos) and au.tipo = 'persona' and au.creado_en >= desde
    and not exists (select 1 from public.afirmaciones f where f.autor_id = au.id)
    and not exists (select 1 from public.materiales m where m.autor_id = au.id)
    and not exists (select 1 from public.voces v where v.autor_id = au.id);
  get diagnostics autores = row_count;

  delete from public.atribuciones a where a.material_id = any (registrados);
  return next;
end $$;

revoke execute on function public.registrar_atribucion(uuid, jsonb), public.aplicar_atribucion(uuid, jsonb),
  public.revertir_atribucion(uuid[]) from public, anon, authenticated;
grant execute on function public.registrar_atribucion(uuid, jsonb), public.aplicar_atribucion(uuid, jsonb),
  public.revertir_atribucion(uuid[]) to service_role;
