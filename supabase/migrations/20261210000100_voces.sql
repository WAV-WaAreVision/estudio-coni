-- Change 5b-2: the voices of a material with two or more speakers. Each claim takes the author of its voice; a claim
-- whose voice is not confirmed has no author yet and stays out of the engine and the backing (they join autores).
create table public.voces (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.materiales (id) on delete cascade,
  -- The transcription provider's speaker id, e.g. speaker_0.
  etiqueta text not null,
  rol text not null check (rol in ('expositor', 'moderador', 'publico', 'coni')),
  nombre_propuesto text not null,
  frase text,
  frase_segundo integer,
  certeza text not null check (certeza in ('alta', 'media', 'baja')),
  autor_id uuid references public.autores (id) on delete set null,
  estado text not null check (estado in ('propuesta', 'confirmada')),
  afirmaciones integer not null default 0,
  creada_en timestamptz not null default now(),
  -- Set only by confirmar_voz: a reprocess keeps what Coni confirmed.
  confirmada_en timestamptz,
  unique (material_id, etiqueta),
  -- The audience is never an author.
  check (estado = 'propuesta' or autor_id is not null or rol = 'publico')
);
create index voces_autor on public.voces (autor_id);

alter table public.voces enable row level security;
revoke all on public.voces from anon, authenticated;
grant select on public.voces to authenticated;
create policy "coni y wav leen voces" on public.voces for select to authenticated
  using (public.es_coni() or public.es_mantenedor());

create trigger auditar after insert or update or delete on public.voces
  for each row execute function public.registrar_evento();

-- A confirmed voice whose author is deleted (on delete set null) goes back to Coni.
create function public.voces_sin_autor() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.autor_id is null and new.estado = 'confirmada' and new.rol <> 'publico' then
    new.estado := 'propuesta';
    new.confirmada_en := null;
  end if;
  return new;
end $$;
revoke execute on function public.voces_sin_autor() from public, anon, authenticated;
create trigger voces_sin_autor before update of autor_id on public.voces
  for each row execute function public.voces_sin_autor();

alter table public.afirmaciones
  alter column autor_id drop not null,
  add column voz_id uuid references public.voces (id) on delete set null;
create index afirmaciones_voz on public.afirmaciones (voz_id);

-- Same body as 20261003000345, plus: a claim with a voice keeps the voice's author.
create or replace function public.afirmaciones_siguen_autor() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.afirmaciones set autor_id = new.autor_id where material_id = new.id and voz_id is null;
  return null;
end;
$$;

-- Coni confirms who speaks in a voice. The audience loses its claims instead of getting an author.
create function public.confirmar_voz(p_voz uuid, p_autor uuid default null, p_rol text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  material uuid;
begin
  if not public.es_coni() then
    raise exception using errcode = '42501', message = 'solo_coni';
  end if;
  select v.material_id into material
  from public.voces v join public.materiales m on m.id = v.material_id
  where v.id = p_voz and m.borrar_desde is null
  for update of v;
  if not found then
    raise exception using errcode = 'P0002', message = 'voz_no_existe';
  end if;
  if p_rol is null or p_rol not in ('expositor', 'moderador', 'publico', 'coni') then
    raise exception using errcode = '22023', message = 'rol_invalido';
  end if;
  if p_rol = 'publico' then
    delete from public.afirmaciones where voz_id = p_voz;
    update public.voces
    set rol = 'publico', autor_id = null, estado = 'confirmada', confirmada_en = now(), afirmaciones = 0
    where id = p_voz;
    return;
  end if;
  if p_autor is null then
    raise exception using errcode = '22023', message = 'autor_requerido';
  end if;
  if not exists (select 1 from public.autores where id = p_autor and borrar_desde is null) then
    raise exception using errcode = 'P0002', message = 'autor_no_existe';
  end if;
  update public.voces set rol = p_rol, autor_id = p_autor, estado = 'confirmada', confirmada_en = now()
  where id = p_voz;
  update public.afirmaciones set autor_id = p_autor where voz_id = p_voz;
end $$;

revoke execute on function public.confirmar_voz(uuid, uuid, text) from public, anon;
grant execute on function public.confirmar_voz(uuid, uuid, text) to authenticated;

-- Same body as 20261003000346, plus: voices follow the merge.
create or replace function public.fusionar_autores(p_origen uuid, p_destino uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  origen public.autores;
  destino public.autores;
begin
  if not (public.es_coni() or public.es_mantenedor()) then
    raise exception using errcode = '42501', message = 'sin_permiso';
  end if;
  if exists (select 1 from public.autores where id = p_origen and tipo = 'coni') then
    raise exception using errcode = '22023', message = 'autor_coni_protegido';
  end if;
  if p_origen is not distinct from p_destino then
    raise exception using errcode = '22023', message = 'autores_iguales';
  end if;
  select * into origen from public.autores where id = p_origen for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'autor_inexistente';
  end if;
  select * into destino from public.autores where id = p_destino for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'autor_inexistente';
  end if;
  update public.materiales set autor_id = p_destino where autor_id = p_origen;
  update public.afirmaciones set autor_id = p_destino where autor_id = p_origen;
  update public.voces set autor_id = p_destino where autor_id = p_origen;
  update public.autores
  set alias = destino.alias || coalesce((
    select array_agg(nombre_alias order by ord)
    from (
      select distinct on (public.unaccent_inmutable(lower(btrim(c.nombre_alias)))) c.nombre_alias, c.ord
      from unnest(array[origen.nombre] || origen.alias) with ordinality as c(nombre_alias, ord)
      where public.unaccent_inmutable(lower(btrim(c.nombre_alias))) <> destino.nombre_normalizado
        and not exists (
          select 1 from unnest(destino.alias) d
          where public.unaccent_inmutable(lower(btrim(d))) = public.unaccent_inmutable(lower(btrim(c.nombre_alias)))
        )
      order by public.unaccent_inmutable(lower(btrim(c.nombre_alias))), c.ord
    ) unicos
  ), '{}')
  where id = p_destino;
  delete from public.autores where id = p_origen;
end $$;

revoke execute on function public.fusionar_autores(uuid, uuid) from public, anon;
grant execute on function public.fusionar_autores(uuid, uuid) to authenticated;
