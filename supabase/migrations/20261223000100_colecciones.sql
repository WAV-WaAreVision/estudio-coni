-- Change 1-C: collections of saved ideas, the «guardado» event of a search result and its row in the register.

create table public.colecciones (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (char_length(btrim(nombre)) between 1 and 120),
  creada_en timestamptz not null default now(),
  actualizada_en timestamptz not null default now()
);
create unique index colecciones_nombre_unico on public.colecciones (lower(btrim(nombre)));

create table public.coleccion_afirmaciones (
  coleccion_id uuid not null references public.colecciones (id) on delete cascade,
  afirmacion_id uuid not null references public.afirmaciones (id) on delete cascade,
  -- The topic a connection came through; the idea stays if the topic goes.
  tema_puente_id uuid references public.temas (id) on delete set null,
  agregada_en timestamptz not null default now(),
  primary key (coleccion_id, afirmacion_id)
);
create index coleccion_afirmaciones_afirmacion on public.coleccion_afirmaciones (afirmacion_id);

-- Only ideas with a confirmed author go into a collection: they are meant for pieces.
create function public.coleccion_sin_por_confirmar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.afirmaciones a where a.id = new.afirmacion_id and a.autor_id is null) then
    raise exception 'autor_por_confirmar' using errcode = '22023';
  end if;
  return new;
end $$;
revoke execute on function public.coleccion_sin_por_confirmar() from public, anon, authenticated;

-- A saved idea can still lose its author later (confirmar_voz with rol 'publico' sets autor_id null), so every
-- read of coleccion_afirmaciones must left join autores and show it as por confirmar, never inner join.
create trigger coleccion_sin_por_confirmar
  before insert on public.coleccion_afirmaciones
  for each row execute function public.coleccion_sin_por_confirmar();

create function public.coleccion_renombrada() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.actualizada_en := now();
  return new;
end $$;
revoke execute on function public.coleccion_renombrada() from public, anon, authenticated;

create trigger coleccion_renombrada
  before update of nombre on public.colecciones
  for each row
  when (old.nombre is distinct from new.nombre)
  execute function public.coleccion_renombrada();

-- Definer: Coni may only update the name, and adding or taking out an idea still moves the date.
create function public.coleccion_tocada() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_coleccion uuid;
begin
  if tg_op = 'DELETE' then
    v_coleccion := old.coleccion_id;
  else
    v_coleccion := new.coleccion_id;
  end if;
  update public.colecciones set actualizada_en = now() where id = v_coleccion;
  return null;
end $$;
revoke execute on function public.coleccion_tocada() from public, anon, authenticated;

create trigger coleccion_tocada
  after insert or delete on public.coleccion_afirmaciones
  for each row execute function public.coleccion_tocada();

alter table public.colecciones enable row level security;
alter table public.coleccion_afirmaciones enable row level security;
revoke all on public.colecciones, public.coleccion_afirmaciones from anon, authenticated;
grant select, delete on public.colecciones, public.coleccion_afirmaciones to authenticated;
-- Only the name: the dates are the database's.
grant insert (nombre), update (nombre) on public.colecciones to authenticated;
grant insert (coleccion_id, afirmacion_id, tema_puente_id) on public.coleccion_afirmaciones to authenticated;
grant all on public.colecciones, public.coleccion_afirmaciones to service_role;

create policy "coni lee sus colecciones" on public.colecciones for select to authenticated
  using (public.es_coni());
create policy "coni crea colecciones" on public.colecciones for insert to authenticated
  with check (public.es_coni());
create policy "coni renombra sus colecciones" on public.colecciones for update to authenticated
  using (public.es_coni()) with check (public.es_coni());
create policy "coni borra sus colecciones" on public.colecciones for delete to authenticated
  using (public.es_coni());
create policy "coni lee lo que guardo" on public.coleccion_afirmaciones for select to authenticated
  using (public.es_coni());
create policy "coni guarda ideas" on public.coleccion_afirmaciones for insert to authenticated
  with check (public.es_coni());
create policy "coni quita ideas" on public.coleccion_afirmaciones for delete to authenticated
  using (public.es_coni());

alter table public.busqueda_eventos drop constraint busqueda_eventos_tipo_check;
alter table public.busqueda_eventos
  add constraint busqueda_eventos_tipo_check check (tipo in ('abierto', 'guardado'));

insert into public.inventario_de_datos
  (clave, orden, dato, para_que, proveedor, pais, plazo, regla_de_borrado, plazo_dias)
values (
  'colecciones', 13, 'Las ideas que guardas en colecciones',
  'Tenerlas a mano para tus piezas y combinarlas en el Taller.', 'Supabase', 'Estados Unidos',
  'Se borran cuando borras la colección o la idea, o cuando se borra su material. El respaldo nocturno guarda una copia hasta 30 días.',
  null, null
)
on conflict (clave) do nothing;
