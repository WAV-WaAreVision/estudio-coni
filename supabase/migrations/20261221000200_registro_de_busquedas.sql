-- Change 1-A (#28), part 2: what Coni searched and opened (kept 12 months, spec decision 4) and the cached vectors of
-- her phrases. Coni writes and reads her log; WAV sees nothing; service_role deletes (nightly step `busquedas`).

create table public.busquedas (
  id uuid primary key default gen_random_uuid(),
  -- Null when the phrase looked like a person's name (decision 6): the rest of the row is kept.
  frase text check (frase is null or char_length(frase) between 1 and 300),
  filtros jsonb not null default '{}'::jsonb check (jsonb_typeof(filtros) = 'object'),
  ver_ocultas boolean not null default false,
  modo text not null check (modo in ('completo', 'solo_palabras')),
  motivo_modo text check (motivo_modo in ('limite', 'proveedor', 'sin_llave')),
  con_reranker boolean not null default false,
  costo_usd numeric(10, 4) not null default 0 check (costo_usd >= 0),
  creada_en timestamptz not null default now(),
  constraint modo_con_motivo check ((modo = 'completo') = (motivo_modo is null))
);
create index busquedas_creada_en on public.busquedas (creada_en);

-- Every ranked candidate (up to 50), not only the 20 shown: 1c studies the threshold with `bajo_umbral`.
create table public.busqueda_resultados (
  busqueda_id uuid not null references public.busquedas (id) on delete cascade,
  afirmacion_id uuid not null references public.afirmaciones (id) on delete cascade,
  puesto smallint not null check (puesto between 1 and 50),
  puesto_sin_reranker smallint not null check (puesto_sin_reranker between 1 and 50),
  via text not null check (via in ('palabra', 'significado', 'ambas')),
  similitud double precision,
  puntaje_reranker double precision,
  bajo_umbral boolean not null default false,
  primary key (busqueda_id, afirmacion_id)
);
create index busqueda_resultados_afirmacion on public.busqueda_resultados (afirmacion_id);

-- Only a result of that search can be opened. «guardado» arrives with 1-C.
create table public.busqueda_eventos (
  id uuid primary key default gen_random_uuid(),
  busqueda_id uuid not null,
  afirmacion_id uuid not null,
  tipo text not null check (tipo in ('abierto')),
  creado_en timestamptz not null default now(),
  foreign key (busqueda_id, afirmacion_id)
    references public.busqueda_resultados (busqueda_id, afirmacion_id) on delete cascade
);
create index busqueda_eventos_resultado on public.busqueda_eventos (busqueda_id, afirmacion_id);

alter table public.busquedas enable row level security;
alter table public.busqueda_resultados enable row level security;
alter table public.busqueda_eventos enable row level security;
revoke all on public.busquedas, public.busqueda_resultados, public.busqueda_eventos from anon, authenticated;
grant select, insert on public.busquedas, public.busqueda_resultados, public.busqueda_eventos to authenticated;
grant select, insert, update, delete on public.busquedas, public.busqueda_resultados, public.busqueda_eventos
  to service_role;
create policy "coni anota sus busquedas" on public.busquedas for insert to authenticated with check (public.es_coni());
create policy "coni lee sus busquedas" on public.busquedas for select to authenticated using (public.es_coni());
create policy "coni anota sus resultados" on public.busqueda_resultados for insert to authenticated
  with check (public.es_coni());
create policy "coni lee sus resultados" on public.busqueda_resultados for select to authenticated
  using (public.es_coni());
create policy "coni anota lo que abre" on public.busqueda_eventos for insert to authenticated
  with check (public.es_coni());
create policy "coni lee lo que abre" on public.busqueda_eventos for select to authenticated using (public.es_coni());

-- The vector of a normalized phrase, so the same search does not pay Voyage twice. Server only. A row of an older
-- model is replaced on its next use (usar_termino answers null, the server embeds again and anotar_termino upserts).
create table public.busqueda_terminos (
  id uuid primary key default gen_random_uuid(),
  texto_normalizado text not null unique check (char_length(texto_normalizado) between 1 and 300),
  vector extensions.vector(1024) not null,
  modelo text not null,
  veces_usado integer not null default 1 check (veces_usado >= 1),
  creado_en timestamptz not null default now(),
  usado_en timestamptz not null default now()
);
create index busqueda_terminos_usado_en on public.busqueda_terminos (usado_en);
alter table public.busqueda_terminos enable row level security;
revoke all on public.busqueda_terminos from anon, authenticated;
grant select, insert, update, delete on public.busqueda_terminos to service_role;

create function public.anotar_termino(p_texto text, p_vector extensions.vector, p_modelo text) returns void
language sql set search_path = '' as $$
  insert into public.busqueda_terminos (texto_normalizado, vector, modelo)
  values (p_texto, p_vector, p_modelo)
  on conflict (texto_normalizado) do update
    set vector = excluded.vector,
        modelo = excluded.modelo,
        veces_usado = public.busqueda_terminos.veces_usado + 1,
        usado_en = now()
$$;
revoke execute on function public.anotar_termino(text, extensions.vector, text) from public, anon, authenticated;
grant execute on function public.anotar_termino(text, extensions.vector, text) to service_role;

create function public.usar_termino(p_texto text, p_modelo text) returns text
language sql set search_path = '' as $$
  update public.busqueda_terminos
     set veces_usado = veces_usado + 1, usado_en = now()
   where texto_normalizado = p_texto and modelo = p_modelo
  returning vector::text
$$;
revoke execute on function public.usar_termino(text, text) from public, anon, authenticated;
grant execute on function public.usar_termino(text, text) to service_role;

-- The register (spec, «Personal data»): Voyage reads the phrase; the log stays in the database 12 months.
insert into public.inventario_de_datos
  (clave, orden, dato, para_que, proveedor, pais, plazo, regla_de_borrado, plazo_dias)
values
  ('busquedas', 12, 'Lo que buscas en tu biblioteca y lo que abres',
   'Mejorar el buscador y, más adelante, mostrarte tu historial.',
   'Supabase; Voyage lee la frase para buscar por significado', 'Estados Unidos',
   'Se borra a los 12 meses. El respaldo nocturno guarda una copia hasta 30 días.', 'busquedas', 365)
on conflict (clave) do nothing;
