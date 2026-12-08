-- Change 21b: the Taller's suggestions of the week. Computed (free) the first time Coni opens the Taller in a week and
-- stored here, so the rest of the week reuses them and two tabs never store a pair twice. Writes go through the RPCs.

create table public.taller_sugerencias (
  id uuid primary key default gen_random_uuid(),
  -- The Monday of the week in America/Santiago.
  semana date not null check (extract(isodow from semana) = 1),
  temas uuid[] not null,
  razon text not null check (char_length(btrim(razon)) between 1 and 300),
  exploracion boolean not null default false,
  -- vigilancia is reserved for change 24 (neighbours found by the weekly watch).
  origen text not null default 'aprendizaje' check (origen in ('aprendizaje', 'vigilancia')),
  puntaje real not null default 0,
  estado text not null default 'nueva' check (estado in ('nueva', 'combinada', 'descartada')),
  creada_en timestamptz not null default now(),
  unique (semana, temas),
  constraint taller_sugerencias_par_ordenado check (
    cardinality(temas) = 2 and array_position(temas, null) is null and temas[1] < temas[2]
  )
);

alter table public.combinaciones
  add column sugerencia_id uuid references public.taller_sugerencias (id) on delete set null;
create index combinaciones_sugerencia on public.combinaciones (sugerencia_id);
-- One way only: deleting a suggestion sets the link null and the combination stays «propuesta por sugerencia».
alter table public.combinaciones
  add constraint combinaciones_sugerencia_propuesta check (sugerencia_id is null or propuesta_por = 'sugerencia');

alter table public.taller_sugerencias enable row level security;
revoke all on public.taller_sugerencias from anon, authenticated;
grant select on public.taller_sugerencias to authenticated;
grant all on public.taller_sugerencias to service_role;
create policy "coni y wav leen sugerencias del taller" on public.taller_sugerencias for select to authenticated
  using (public.es_coni() or public.es_mantenedor());

create trigger auditar after insert or update or delete on public.taller_sugerencias
  for each row execute function public.registrar_evento();

-- The Monday of the current week in America/Santiago: the only clock for `taller_sugerencias.semana`. The app reads the
-- week through it too, so a client's clock never files suggestions under another week.
create function public.semana_del_taller()
returns date
language sql stable set search_path = '' as $$
  select date_trunc('week', now() at time zone 'America/Santiago')::date
$$;

-- The current week's suggestions, sorted pair by pair here; a week that already has its set keeps it and stores
-- nothing more. Returns how many rows it inserted. Every pair must be two different live topics, or nothing is stored. The origin is always
-- `aprendizaje`: `vigilancia` belongs to change 24's own writer, never to the client.
create function public.guardar_sugerencias(p_sugerencias jsonb)
returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_guardadas int;
begin
  if not public.es_coni() then
    raise exception using errcode = '42501', message = 'sin_permiso';
  end if;
  -- A case, not an or: it checks the shape before jsonb_array_length can fail on a value that is not an array.
  if exists (
    select 1
      from jsonb_array_elements(p_sugerencias) as s
     where case
             when jsonb_typeof(s -> 'temas') is distinct from 'array' then true
             when jsonb_array_length(s -> 'temas') <> 2 then true
             else (select count(distinct t.id)
                     from jsonb_array_elements_text(s -> 'temas') as x (id)
                     join public.temas t on t.id = x.id::uuid
                    where t.fusionado_en is null) <> 2
           end
  ) then
    raise exception 'sugerencias_invalidas';
  end if;
  -- Two tabs computing the week at once: the second waits here, then finds the first one's set and keeps it whole.
  perform pg_advisory_xact_lock(hashtext('taller_sugerencias:' || public.semana_del_taller()));
  if exists (select 1 from public.taller_sugerencias where semana = public.semana_del_taller()) then
    return 0;
  end if;
  insert into public.taller_sugerencias (semana, temas, razon, exploracion, origen, puntaje)
  select public.semana_del_taller(),
         array(select x::uuid from jsonb_array_elements_text(s -> 'temas') as x order by x::uuid),
         s ->> 'razon',
         coalesce((s ->> 'exploracion')::boolean, false),
         'aprendizaje',
         coalesce((s ->> 'puntaje')::real, 0)
    from jsonb_array_elements(p_sugerencias) as s
  on conflict (semana, temas) do nothing;
  get diagnostics v_guardadas = row_count;
  return v_guardadas;
end;
$$;

-- «No me interesa»: only a new suggestion, and it only marks the row. The app reads the mark: `sugerir` never offers the
-- pair again and `aprender` counts each discard as one negative point for the pair.
create function public.descartar_sugerencia(p_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.es_coni() then
    raise exception using errcode = '42501', message = 'sin_permiso';
  end if;
  update public.taller_sugerencias set estado = 'descartada' where id = p_id and estado = 'nueva';
  if not found then
    raise exception 'sugerencia_no_disponible';
  end if;
end;
$$;

revoke execute on function public.semana_del_taller(), public.guardar_sugerencias(jsonb),
  public.descartar_sugerencia(uuid) from public, anon;
grant execute on function public.semana_del_taller(), public.guardar_sugerencias(jsonb),
  public.descartar_sugerencia(uuid) to authenticated;
