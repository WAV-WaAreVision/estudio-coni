-- Change 8a-1 (issue #27): folders of material, exact duplicates and confirmed uploads. Additive.

create table public.lotes (
  id uuid primary key default gen_random_uuid(),
  autor_id uuid references public.autores (id) on delete set null,
  fuente_id uuid references public.fuentes (id) on delete set null,
  rol text not null check (rol in ('voz_propia', 'referente', 'evidencia', 'estrategia')),
  archivos integer not null check (archivos > 0),
  repetidos integer not null default 0 check (repetidos >= 0),
  estimado_min_usd numeric(10, 4) not null check (estimado_min_usd >= 0),
  estimado_max_usd numeric(10, 4) not null,
  desglose jsonb not null,
  declaracion_sin_pacientes_en timestamptz not null default now(),
  creado_por uuid not null default auth.uid() references auth.users (id),
  creado_en timestamptz not null default now(),
  constraint lotes_rango check (estimado_max_usd >= estimado_min_usd)
);
create index lotes_autor on public.lotes (autor_id);
create index lotes_fuente on public.lotes (fuente_id);
create index lotes_creado_por on public.lotes (creado_por);
alter table public.lotes enable row level security;
revoke all on public.lotes from anon, authenticated;
grant select on public.lotes to authenticated;
create policy "coni lee lotes" on public.lotes for select to authenticated using ((select public.es_coni()));

alter table public.materiales
  add column lote_id uuid references public.lotes (id) on delete set null,
  add column huella text constraint materiales_huella_hex check (huella ~ '^[0-9a-f]{64}$'),
  add column enlace_normalizado text,
  -- When the upload was confirmed: the sweep only deletes what never was (it used to go by age alone).
  add column confirmado_en timestamptz,
  add column repetido_aceptado_en timestamptz,
  add column aviso_pacientes_revisado_en timestamptz,
  -- Only for videos: she asked for the screen, or it was read because there is almost no speech.
  add column leer_pantalla boolean not null default false;
create index materiales_lote on public.materiales (lote_id);

alter table public.materiales_archivos
  add column huella text constraint materiales_archivos_huella_hex check (huella ~ '^[0-9a-f]{64}$');
create index materiales_archivos_huella on public.materiales_archivos (huella) where huella is not null;

-- Up to 200 images: 01..99, then 100..200.
alter table public.materiales_archivos drop constraint materiales_archivos_orden_check;
alter table public.materiales_archivos
  add constraint materiales_archivos_orden_check check (orden between 1 and 200);
alter table public.materiales drop constraint materiales_archivo_en_su_carpeta;
alter table public.materiales add constraint materiales_archivo_en_su_carpeta check (
  archivo_clave is null
  or archivo_clave ~ ('^materiales/' || id::text
    || '/original(-(0[1-9]|[1-9][0-9]|1[0-9][0-9]|200))?\.(pdf|docx|mp3|m4a|wav|mp4|mov|txt|jpg|jpeg|png|webp|heic)$')
);
alter table public.materiales_archivos drop constraint materiales_archivos_en_su_carpeta;
alter table public.materiales_archivos add constraint materiales_archivos_en_su_carpeta check (
  archivo_clave ~ ('^materiales/' || material_id::text
    || '/original(-(0[1-9]|[1-9][0-9]|1[0-9][0-9]|200))?\.(pdf|docx|mp3|m4a|wav|mp4|mov|txt|jpg|jpeg|png|webp|heic)$')
);

-- Backfill: everything a run took, or that says why it stopped, was confirmed.
update public.materiales set confirmado_en = creado_en
 where estado <> 'procesando' or corrida_id is not null or corrida_desde is not null
    or motivo_fallo is not null or costo_estimado_usd is not null;
update public.materiales
   set enlace_normalizado = 'youtube:' || substring(origen_url from '(?:youtu\.be/|[?&]v=|/shorts/|/embed/|/live/)([A-Za-z0-9_-]{11})')
 where tipo = 'link' and origen_url ~* '^https?://([a-z0-9-]+\.)*(youtube\.com|youtu\.be|youtube-nocookie\.com)/';
-- Until today every video had its screen read.
update public.materiales set leer_pantalla = true where tipo = 'video' and estado = 'listo';
-- Staging holds copies of the same video: the oldest stays as the one to compare with.
update public.materiales m set repetido_aceptado_en = now()
 where enlace_normalizado is not null and confirmado_en is not null and borrar_desde is null
   and exists (select 1 from public.materiales o
                where o.enlace_normalizado = m.enlace_normalizado and o.confirmado_en is not null
                  and o.borrar_desde is null and (o.creado_en, o.id) < (m.creado_en, m.id));

create unique index materiales_huella_unica on public.materiales (huella)
  where huella is not null and confirmado_en is not null and repetido_aceptado_en is null and borrar_desde is null;
create unique index materiales_enlace_unico on public.materiales (enlace_normalizado)
  where enlace_normalizado is not null and confirmado_en is not null and repetido_aceptado_en is null
    and borrar_desde is null;

-- The confirmed materials, not marked to delete, that hold one of these fingerprints or links. Internal: no grants.
create function public.materiales_repetidos(p_huellas text[], p_enlaces text[], p_menos uuid default null)
returns table (huella text, enlace text, material_id uuid, titulo text, estado text, subido_en timestamptz)
language sql stable security definer set search_path = '' as $$
  select m.huella, null::text, m.id, m.titulo, m.estado, m.confirmado_en from public.materiales m
   where m.huella = any (p_huellas) and m.confirmado_en is not null and m.borrar_desde is null
     and m.id is distinct from p_menos
  union all
  select a.huella, null, m.id, m.titulo, m.estado, m.confirmado_en
    from public.materiales_archivos a join public.materiales m on m.id = a.material_id
   where a.huella = any (p_huellas) and m.confirmado_en is not null and m.borrar_desde is null
     and m.id is distinct from p_menos
  union all
  select null, m.enlace_normalizado, m.id, m.titulo, m.estado, m.confirmado_en from public.materiales m
   where m.enlace_normalizado = any (p_enlaces) and m.confirmado_en is not null and m.borrar_desde is null
     and m.id is distinct from p_menos
$$;
revoke execute on function public.materiales_repetidos(text[], text[], uuid) from public, anon, authenticated;

-- One jsonb value, not rows: PostgREST cuts a set at 1000 rows without an error.
create function public.buscar_repetidos(p_huellas text[], p_enlaces text[]) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.es_coni() then raise exception using errcode = '42501', message = 'sin_permiso'; end if;
  if coalesce(cardinality(p_huellas), 0) + coalesce(cardinality(p_enlaces), 0) > 500 then
    raise exception using errcode = '22023', message = 'demasiados';
  end if;
  return (select coalesce(jsonb_agg(to_jsonb(r) order by r.subido_en), '[]'::jsonb)
            from public.materiales_repetidos(p_huellas, p_enlaces) r);
end $$;
revoke execute on function public.buscar_repetidos(text[], text[]) from public, anon;
grant execute on function public.buscar_repetidos(text[], text[]) to authenticated;

create function public.crear_lote(
  p_autor uuid, p_rol text, p_declaracion boolean, p_archivos integer, p_repetidos integer,
  p_min numeric, p_max numeric, p_desglose jsonb, p_fuente uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.es_coni() then raise exception using errcode = '42501', message = 'sin_permiso'; end if;
  if p_declaracion is not true then raise exception using errcode = '22023', message = 'falta_declaracion'; end if;
  insert into public.lotes (autor_id, fuente_id, rol, archivos, repetidos, estimado_min_usd, estimado_max_usd, desglose)
  values (p_autor, p_fuente, p_rol, p_archivos, p_repetidos, p_min, p_max, p_desglose) returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.crear_lote(uuid, text, boolean, integer, integer, numeric, numeric, jsonb, uuid) from public, anon;
grant execute on function public.crear_lote(uuid, text, boolean, integer, integer, numeric, numeric, jsonb, uuid) to authenticated;

-- The one door of Conidolly's uploads: the declaration, the duplicates, the row, its images and its event together.
create function public.registrar_material(p_id uuid, p_datos jsonb, p_archivos jsonb default '[]'::jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_huellas text[];
  v_enlace text := p_datos ->> 'enlace_normalizado';
  v_igual boolean := coalesce((p_datos ->> 'subir_igual')::boolean, false);
  v_repetidos jsonb;
begin
  if not public.es_coni() then raise exception using errcode = '42501', message = 'sin_permiso'; end if;
  if (p_datos ->> 'declaracion')::boolean is not true then
    raise exception using errcode = '22023', message = 'falta_declaracion';
  end if;
  perform pg_advisory_xact_lock(hashtext('materiales:repetidos'));
  select array_agg(h) into v_huellas from (
    select p_datos ->> 'huella' as h union all select a ->> 'huella' from jsonb_array_elements(p_archivos) a
  ) t where h is not null;
  if not v_igual then
    select jsonb_agg(to_jsonb(r) order by r.subido_en) into v_repetidos
      from public.materiales_repetidos(v_huellas, array[v_enlace]) r;
    if v_repetidos is not null then
      return jsonb_build_object('estado', 'repetido', 'repetidos', v_repetidos);
    end if;
  end if;
  insert into public.materiales (
    id, tipo, titulo, autor_id, rol, origen_url, archivo_clave, texto_pegado, declaracion_sin_pacientes_en,
    subido_por, lote_id, huella, enlace_normalizado, repetido_aceptado_en, aviso_pacientes_revisado_en, leer_pantalla
  ) values (
    p_id, p_datos ->> 'tipo', p_datos ->> 'titulo', (p_datos ->> 'autor_id')::uuid, p_datos ->> 'rol',
    p_datos ->> 'origen_url', p_datos ->> 'archivo_clave', p_datos ->> 'texto_pegado', now(),
    auth.uid(), (p_datos ->> 'lote_id')::uuid, p_datos ->> 'huella', v_enlace,
    case when v_igual then now() end,
    case when (p_datos ->> 'aviso_revisado')::boolean then now() end,
    coalesce((p_datos ->> 'leer_pantalla')::boolean, false)
  );
  insert into public.materiales_archivos (material_id, orden, archivo_clave, huella)
  select p_id, (a ->> 'orden')::smallint, a ->> 'archivo_clave', a ->> 'huella' from jsonb_array_elements(p_archivos) a;
  if p_datos ->> 'fuente_id' is not null then
    perform public.asignar_fuente(p_id, (p_datos ->> 'fuente_id')::uuid);
  end if;
  return jsonb_build_object('estado', 'creado');
end $$;
revoke execute on function public.registrar_material(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.registrar_material(uuid, jsonb, jsonb) to authenticated;

-- Internal: no grants. For the two ways into the confirmation, which already hold the lock and the row.
create function public.exigir_material_sin_repetir(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_material public.materiales;
  v_huellas text[];
begin
  select * into v_material from public.materiales where id = p_id;
  if v_material.confirmado_en is null and v_material.repetido_aceptado_en is null then
    select array_agg(h) into v_huellas from (
      select v_material.huella as h
      union all select huella from public.materiales_archivos where material_id = p_id
    ) t where h is not null;
    if exists (select 1 from public.materiales_repetidos(v_huellas, array[v_material.enlace_normalizado], p_id)) then
      raise exception using errcode = '22023', message = 'material_repetido';
    end if;
  end if;
end $$;
revoke execute on function public.exigir_material_sin_repetir(uuid) from public, anon, authenticated;

-- Same as 20261109000200, plus the confirmation and a second look for duplicates (two tabs, the same folder twice).
create or replace function public.poner_material_en_cola(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  actualizado int;
begin
  if not (public.es_coni() or public.es_mantenedor()) then
    raise exception using errcode = '42501', message = 'sin_permiso';
  end if;
  perform pg_advisory_xact_lock(hashtext('materiales:repetidos'));
  perform 1 from public.materiales
   where id = p_id and subido_por = auth.uid() and estado = 'procesando' and borrar_desde is null
     for update;
  if not found then return false; end if;
  perform public.exigir_material_sin_repetir(p_id);
  update public.materiales
     set en_cola_desde = now(), motivo_fallo = null, confirmado_en = coalesce(confirmado_en, now())
   where id = p_id;
  get diagnostics actualizado = row_count;
  return actualizado > 0;
end $$;

-- Same as 20261109000100, plus the confirmation: a failed start can leave a reason on a material nobody confirmed yet.
create or replace function public.reintentar_material(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  actualizado int;
begin
  if not (public.es_coni() or public.es_mantenedor()) then
    raise exception using errcode = '42501', message = 'sin_permiso';
  end if;
  perform pg_advisory_xact_lock(hashtext('materiales:repetidos'));
  perform 1 from public.materiales where id = p_id for update;
  if exists (select 1 from public.materiales
              where id = p_id and (estado = 'fallido' or (estado = 'procesando' and motivo_fallo is not null))) then
    perform public.exigir_material_sin_repetir(p_id);
  end if;
  update public.materiales
     set estado = 'procesando', motivo_fallo = null, en_cola_desde = now(),
         confirmado_en = coalesce(confirmado_en, now())
   where id = p_id
     and (estado = 'fallido' or (estado = 'procesando' and motivo_fallo is not null));
  get diagnostics actualizado = row_count;
  if actualizado = 0 then
    raise exception using errcode = '22023', message = 'no_reintentable';
  end if;
end $$;

-- Same as 20261106000100, plus: a restored material whose file was uploaded again stays as an accepted duplicate.
create or replace function public.marcar_material_para_borrar(p_id uuid, p_borrar boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (public.es_coni() or public.es_mantenedor()) then
    raise exception using errcode = '42501', message = 'sin_permiso';
  end if;
  perform pg_advisory_xact_lock(hashtext('materiales:repetidos'));
  update public.materiales m
     set borrar_desde = case when p_borrar then now() end,
         repetido_aceptado_en = case
           when not p_borrar and m.repetido_aceptado_en is null
             and exists (select 1 from public.materiales_repetidos(array[m.huella], array[m.enlace_normalizado], m.id))
           then now() else m.repetido_aceptado_en end
  where m.id = p_id and (public.es_coni() or m.subido_por = auth.uid())
    and (p_borrar = (m.borrar_desde is null));
  if not found then
    raise exception using errcode = '22023', message = 'no_se_pudo_marcar';
  end if;
  -- Deshacer: a recovered material never shows a hidden author, its own or the author of one of its ideas.
  if not p_borrar then
    update public.autores set borrar_desde = null
    where borrar_desde is not null
      and (id = (select autor_id from public.materiales where id = p_id)
           or id in (select autor_id from public.afirmaciones where material_id = p_id));
  end if;
end $$;

-- «Leer también la pantalla» on a finished video: the transcription stays paid; the screen and the ideas are redone.
create function public.pedir_lectura_de_pantalla(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.es_coni() then raise exception using errcode = '42501', message = 'sin_permiso'; end if;
  update public.materiales set leer_pantalla = true
   where id = p_id and tipo = 'video' and estado = 'listo' and not leer_pantalla and borrar_desde is null;
  if not found then raise exception using errcode = '22023', message = 'no_reprocesable'; end if;
  perform public.reprocesar_material(p_id);
end $$;
revoke execute on function public.pedir_lectura_de_pantalla(uuid) from public, anon;
grant execute on function public.pedir_lectura_de_pantalla(uuid) to authenticated;

-- Same as 20261003000351 (plain mean), plus the row lock: two materials ending together no longer lose one of the changes. The
-- lock is its own statement, so the average that follows sees what the other run just committed.
create or replace function public.recalcular_tema(p_tema uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.temas where id = p_tema for update;
  if exists (select 1 from public.afirmaciones where tema_id = p_tema and not excluida) then
    update public.temas
       set centroide = coalesce(
             (select extensions.avg(a.vector) from public.afirmaciones a
               where a.tema_id = p_tema and not a.excluida and a.vector is not null),
             centroide),
           actualizado_en = now()
     where id = p_tema;
  elsif not exists (select 1 from public.afirmaciones where tema_id = p_tema) then
    delete from public.temas where fusionado_en = p_tema;
    delete from public.temas where id = p_tema;
  end if;
end $$;
