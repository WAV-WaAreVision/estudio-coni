-- Change 5b-1: the event a material comes from (symposium, congress, talk, course, panel). Optional and shared by
-- materials. Written only through the functions below, like autores.
create table public.fuentes (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (btrim(nombre) <> ''),
  nombre_normalizado text generated always as (public.unaccent_inmutable(lower(btrim(nombre)))) stored unique,
  anio smallint check (anio between 1900 and 2100),
  organizador text,
  enlace text check (enlace ~ '^https?://'),
  creado_por uuid default auth.uid() references auth.users (id),
  creado_en timestamptz not null default now()
);

alter table public.fuentes enable row level security;
revoke all on public.fuentes from anon, authenticated;
grant select on public.fuentes to authenticated;
create policy "coni y wav leen fuentes" on public.fuentes for select to authenticated
  using (public.es_coni() or public.es_mantenedor());

create trigger auditar after insert or update or delete on public.fuentes
  for each row execute function public.registrar_evento();

-- Not in the column grants: only asignar_fuente writes it.
alter table public.materiales add column fuente_id uuid references public.fuentes (id) on delete restrict;
create index materiales_fuente on public.materiales (fuente_id);

-- A material without year takes its event's year; a year it already has is never overwritten.
create function public.materiales_anio_del_evento() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.fuente_id is not null and new.anio is null then
    select f.anio into new.anio from public.fuentes f where f.id = new.fuente_id;
  end if;
  return new;
end $$;
revoke execute on function public.materiales_anio_del_evento() from public, anon, authenticated;
create trigger materiales_anio_del_evento before insert or update of fuente_id on public.materiales
  for each row execute function public.materiales_anio_del_evento();

create function public.crear_fuente(
  p_nombre text, p_anio smallint default null, p_organizador text default null, p_enlace text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  normalizado text := public.unaccent_inmutable(lower(btrim(coalesce(p_nombre, ''))));
  existente uuid;
begin
  if not public.es_coni() then
    raise exception using errcode = '42501', message = 'solo_coni';
  end if;
  if normalizado = '' then
    raise exception using errcode = '22023', message = 'fuente_vacia';
  end if;
  select id into existente from public.fuentes where nombre_normalizado = normalizado;
  if existente is not null then
    return existente;
  end if;
  -- Atomic: a concurrent call with the same name conflicts here instead of raising.
  insert into public.fuentes (nombre, anio, organizador, enlace)
  values (btrim(p_nombre), p_anio, nullif(btrim(coalesce(p_organizador, '')), ''), nullif(btrim(coalesce(p_enlace, '')), ''))
  on conflict (nombre_normalizado) do nothing
  returning id into existente;
  if existente is null then
    select id into existente from public.fuentes where nombre_normalizado = normalizado;
  end if;
  return existente;
end $$;

-- Materials keep their own year: editing the event's year does not reach them.
create function public.editar_fuente(
  p_id uuid, p_nombre text, p_anio smallint default null, p_organizador text default null, p_enlace text default null
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.es_coni() then
    raise exception using errcode = '42501', message = 'solo_coni';
  end if;
  if btrim(coalesce(p_nombre, '')) = '' then
    raise exception using errcode = '22023', message = 'fuente_vacia';
  end if;
  begin
    update public.fuentes
    set nombre = btrim(p_nombre), anio = p_anio,
        organizador = nullif(btrim(coalesce(p_organizador, '')), ''), enlace = nullif(btrim(coalesce(p_enlace, '')), '')
    where id = p_id;
  exception when unique_violation then
    raise exception using errcode = '23505', message = 'fuente_repetida';
  end;
  if not found then
    raise exception using errcode = 'P0002', message = 'fuente_no_existe';
  end if;
end $$;

-- A null event removes it. A material marked for deletion counts as gone.
create function public.asignar_fuente(p_material uuid, p_fuente uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.es_coni() then
    raise exception using errcode = '42501', message = 'solo_coni';
  end if;
  if p_fuente is not null and not exists (select 1 from public.fuentes where id = p_fuente) then
    raise exception using errcode = 'P0002', message = 'fuente_no_existe';
  end if;
  update public.materiales set fuente_id = p_fuente where id = p_material and borrar_desde is null;
  if not found then
    raise exception using errcode = 'P0002', message = 'material_no_existe';
  end if;
end $$;

-- How many visible materials share the event, for the warning when editing it. Read by whoever reads fuentes.
create function public.materiales_de_fuente(p_id uuid) returns integer
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.es_coni() or public.es_mantenedor()) then
    raise exception using errcode = '42501', message = 'sin_permiso';
  end if;
  return (select count(*)::integer from public.materiales where fuente_id = p_id and borrar_desde is null);
end $$;

revoke execute on function public.crear_fuente(text, smallint, text, text),
  public.editar_fuente(uuid, text, smallint, text, text), public.asignar_fuente(uuid, uuid),
  public.materiales_de_fuente(uuid) from public, anon;
grant execute on function public.crear_fuente(text, smallint, text, text),
  public.editar_fuente(uuid, text, smallint, text, text), public.asignar_fuente(uuid, uuid),
  public.materiales_de_fuente(uuid) to authenticated;
