-- Change 21a: the Taller de combinaciones. A combination is 2 or 3 topics Coni picked; every paid call to Claude is a
-- round of it; every round writes 4 to 6 options, visible or rejected by the validator with its reason.

create function public.sin_repetidos(p uuid[]) returns boolean
language sql immutable set search_path = '' as $$
  select count(distinct x) = count(*) from unnest(p) as x
$$;

create table public.combinaciones (
  id uuid primary key default gen_random_uuid(),
  temas uuid[] not null,
  -- buscador, cerebro and sugerencia are reserved for changes 1, 19 and 21b.
  entrada text not null check (entrada in ('temas', 'idea', 'taller', 'buscador', 'cerebro', 'sugerencia')),
  propuesta_por text not null default 'coni' check (propuesta_por in ('coni', 'sugerencia')),
  idea_origen uuid references public.ideas (id) on delete set null,
  creada_por uuid not null,
  creada_en timestamptz not null default now(),
  constraint combinaciones_temas_validos check (
    cardinality(temas) between 2 and 3 and array_position(temas, null) is null and public.sin_repetidos(temas)
  )
);
create index combinaciones_creada_en on public.combinaciones (creada_en desc);

-- One row per paid call. `intento` changes on every retry and is part of the task's idempotency key.
create table public.rondas_taller (
  id uuid primary key default gen_random_uuid(),
  combinacion_id uuid not null references public.combinaciones (id) on delete cascade,
  numero int not null check (numero >= 1),
  estado text not null default 'pedida' check (estado in ('pedida', 'generando', 'lista', 'fallida')),
  intento int not null default 1 check (intento >= 1),
  motivo_fallo text,
  costo_usd numeric(10, 4),
  pedida_en timestamptz not null default now(),
  tomada_en timestamptz,
  terminada_en timestamptz,
  unique (combinacion_id, numero),
  constraint rondas_taller_fallida_con_motivo check ((estado = 'fallida') = (motivo_fallo is not null))
);

create table public.opciones_taller (
  id uuid primary key default gen_random_uuid(),
  ronda_id uuid not null references public.rondas_taller (id) on delete cascade,
  orden int not null check (orden >= 1),
  enfoque text not null
    check (enfoque in ('contraste', 'mito_y_evidencia', 'escena', 'pregunta_espejo', 'caso', 'serie', 'otro')),
  red text check (red in ('instagram', 'linkedin')),
  formato text check (formato in ('reel', 'carrusel', 'texto')),
  pilar text references public.categorias (slug),
  nivel_evidencia text check (nivel_evidencia in ('alto', 'medio', 'debil')),
  advertencias text[] not null default '{}',
  gancho text not null check (length(btrim(gancho)) > 0),
  desarrollo text not null,
  visible boolean not null,
  motivo_rechazo text,
  reaccion text check (reaccion in ('guardada', 'descartada')),
  motivo_descarte text check (motivo_descarte in ('muy_obvia', 'no_es_mi_tono', 'debil', 'repetida', 'otro')),
  idea_id uuid references public.ideas (id) on delete set null,
  reaccionada_en timestamptz,
  unique (ronda_id, orden),
  constraint opciones_taller_visible_sin_motivo check (visible = (motivo_rechazo is null)),
  constraint opciones_taller_visible_completa check (
    not visible or (red is not null and formato is not null and pilar is not null and nivel_evidencia is not null)
  ),
  constraint opciones_taller_descarte_con_motivo check ((reaccion = 'descartada') = (motivo_descarte is not null)),
  constraint opciones_taller_reaccion_visible check (reaccion is null or visible),
  constraint opciones_taller_reaccion_con_fecha check ((reaccion is null) = (reaccionada_en is null))
);
create index opciones_taller_idea on public.opciones_taller (idea_id);

create table public.opcion_afirmaciones (
  opcion_id uuid not null references public.opciones_taller (id) on delete cascade,
  afirmacion_id uuid not null references public.afirmaciones (id) on delete cascade,
  aporte text not null,
  primary key (opcion_id, afirmacion_id)
);
create index opcion_afirmaciones_afirmacion on public.opcion_afirmaciones (afirmacion_id);

alter table public.ideas add column combinacion_id uuid references public.combinaciones (id) on delete set null;
create index ideas_combinacion on public.ideas (combinacion_id);

-- not valid + validate: adding the check skips the scan, and validate scans under a lock that lets reads and writes
-- go on. Inside one migration transaction the add's exclusive lock still lasts until commit.
alter table public.ideas drop constraint ideas_origen_check;
alter table public.ideas
  add constraint ideas_origen_check check (origen in ('importada', 'propuesta', 'propia', 'motor', 'taller')) not valid;
alter table public.ideas validate constraint ideas_origen_check;
alter table public.teorias drop constraint teorias_origen_check;
alter table public.teorias add constraint teorias_origen_check check (origen in ('manual', 'motor', 'taller')) not valid;
alter table public.teorias validate constraint teorias_origen_check;

alter table public.combinaciones enable row level security;
alter table public.rondas_taller enable row level security;
alter table public.opciones_taller enable row level security;
alter table public.opcion_afirmaciones enable row level security;

-- Members only read; every write goes through the RPCs (Coni) or the service role (the task).
revoke all on public.combinaciones, public.rondas_taller, public.opciones_taller, public.opcion_afirmaciones
  from anon, authenticated;
grant select on public.combinaciones, public.rondas_taller, public.opciones_taller, public.opcion_afirmaciones
  to authenticated;
grant all on public.combinaciones, public.rondas_taller, public.opciones_taller, public.opcion_afirmaciones
  to service_role;

create policy "coni y wav leen combinaciones" on public.combinaciones for select to authenticated
  using (public.es_coni() or public.es_mantenedor());
create policy "coni y wav leen rondas del taller" on public.rondas_taller for select to authenticated
  using (public.es_coni() or public.es_mantenedor());
create policy "coni y wav leen opciones del taller" on public.opciones_taller for select to authenticated
  using (public.es_coni() or public.es_mantenedor());
create policy "coni y wav leen respaldo de opciones" on public.opcion_afirmaciones for select to authenticated
  using (public.es_coni() or public.es_mantenedor());

create trigger auditar after insert or update or delete on public.combinaciones
  for each row execute function public.registrar_evento();
create trigger auditar after insert or update or delete on public.opciones_taller
  for each row execute function public.registrar_evento();
