-- Change 8a-2 (issue #27): follow a folder. Additive.
-- Lock order in every function here: the duplicates' advisory lock, the folder, its materials.

alter table public.lotes
  add column subida_cerrada_en timestamptz,
  add column sin_subir integer not null default 0 check (sin_subir >= 0),
  -- The maintenance closed the upload: nobody knows how many files never went up.
  add column subida_cortada boolean not null default false,
  add column pausado_en timestamptz,
  add column motivo_pausa text check (motivo_pausa in ('coni', 'desvio')),
  add column cancelado_en timestamptz,
  add column terminado_en timestamptz,
  -- Null until she goes on after the brake: 1.2 times the maximum (tope_de_lote).
  add column tope_usd numeric(10, 4),
  add constraint lotes_pausa_con_motivo check ((pausado_en is null) = (motivo_pausa is null));
update public.lotes set subida_cerrada_en = creado_en, terminado_en = creado_en;

-- Set when a ready material goes through the process again. From then on it no longer follows its folder: no pause,
-- brake or cancellation reaches it, its spend is not the folder's, and it neither keeps the folder open nor opens it.
alter table public.materiales add column reprocesado_en timestamptz;

-- The spend of a folder, which must outlive its materials: the key only names the material.
alter table public.gastos add column lote_id uuid references public.lotes (id) on delete set null;
create index gastos_lote on public.gastos (lote_id) where lote_id is not null;

create function public.gastos_de_su_lote() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.clave ~ '^material:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}:' then
    -- Only while it is open, and never what she reprocesses.
    select l.id into new.lote_id
      from public.materiales m join public.lotes l on l.id = m.lote_id
     where m.id = split_part(new.clave, ':', 2)::uuid and m.reprocesado_en is null
       and l.terminado_en is null and l.cancelado_en is null;
  end if;
  return new;
end $$;
revoke execute on function public.gastos_de_su_lote() from public, anon, authenticated;
create trigger gastos_de_su_lote before insert on public.gastos
  for each row execute function public.gastos_de_su_lote();

-- The reason of a material that waits for its folder. MOTIVO_LOTE_EN_PAUSA in the app is this same text.
create function public.motivo_lote_en_pausa() returns text
language sql immutable set search_path = '' as $$ select 'La carpeta está en pausa.' $$;
revoke execute on function public.motivo_lote_en_pausa() from public, anon, authenticated;

create function public.gastado_de_lote(p_lote uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(real_usd), 0) from public.gastos where lote_id = p_lote and estado = 'confirmado'
$$;
revoke execute on function public.gastado_de_lote(uuid) from public, anon, authenticated;

create function public.tope_de_lote(p_lote public.lotes) returns numeric
language sql immutable set search_path = '' as $$
  select coalesce(p_lote.tope_usd, p_lote.estimado_max_usd * 1.2)
$$;
revoke execute on function public.tope_de_lote(public.lotes) from public, anon, authenticated;

-- Internal: the caller holds the folder. What no run holds waits with the reason; a run stops by itself.
create function public.detener_lote(p_lote uuid, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.lotes set pausado_en = now(), motivo_pausa = p_motivo where id = p_lote;
  update public.materiales set motivo_fallo = public.motivo_lote_en_pausa(), corrida_desde = null
   where lote_id = p_lote and estado = 'procesando' and confirmado_en is not null and motivo_fallo is null
     and corrida_id is null and borrar_desde is null and reprocesado_en is null;
end $$;
revoke execute on function public.detener_lote(uuid, text) from public, anon, authenticated;

-- service_role: asked before taking a material and before each paid step. Two runs arriving together pause it once.
-- A run that comes after its folder ended (it waited too long in the queue) opens it, so the brake still holds.
create function public.revisar_lote(p_material uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_lote public.lotes;
begin
  select l.* into v_lote from public.lotes l
   where l.id = (select lote_id from public.materiales where id = p_material and reprocesado_en is null) for update;
  if not found then return 'sigue'; end if;
  if v_lote.cancelado_en is not null then return 'cancelado'; end if;
  if v_lote.pausado_en is not null then return 'pausado'; end if;
  if v_lote.terminado_en is not null then
    update public.lotes set terminado_en = null where id = v_lote.id;
  end if;
  if public.gastado_de_lote(v_lote.id) > public.tope_de_lote(v_lote) then
    perform public.detener_lote(v_lote.id, 'desvio');
    return 'pausado';
  end if;
  return 'sigue';
end $$;
revoke execute on function public.revisar_lote(uuid) from public, anon, authenticated;
grant execute on function public.revisar_lote(uuid) to service_role;

-- service_role: a run that met the pause lets go. 'sigue' when she tapped Seguir meanwhile: the task starts another run.
create function public.soltar_material_de_lote(p_material uuid, p_corrida text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_pausado boolean;
begin
  select l.pausado_en is not null into v_pausado from public.lotes l
   where l.id = (select lote_id from public.materiales where id = p_material) for update;
  update public.materiales
     set corrida_id = null,
         corrida_desde = case when v_pausado then null else now() end,
         motivo_fallo = case when v_pausado then public.motivo_lote_en_pausa() end
   where id = p_material and estado = 'procesando' and corrida_id = p_corrida;
  if not found then return 'ajeno'; end if;
  return case when v_pausado then 'pausado' else 'sigue' end;
end $$;
revoke execute on function public.soltar_material_de_lote(uuid, text) from public, anon, authenticated;
grant execute on function public.soltar_material_de_lote(uuid, text) to service_role;

-- service_role: the folder ends when its upload is closed and nothing works or waits.
create function public.terminar_lote(p_lote uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.lotes where id = p_lote for update;
  update public.lotes set terminado_en = now()
   where id = p_lote and subida_cerrada_en is not null and terminado_en is null and pausado_en is null
     and cancelado_en is null
     and not exists (select 1 from public.materiales where lote_id = p_lote and estado = 'procesando'
                        and motivo_fallo is null and borrar_desde is null and reprocesado_en is null);
  return found;
end $$;
revoke execute on function public.terminar_lote(uuid) from public, anon, authenticated;
grant execute on function public.terminar_lote(uuid) to service_role;

-- service_role (ten-minute maintenance): closes the uploads of a closed tab and ends what the tasks could not.
create function public.mantener_lotes() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_terminados integer := 0;
begin
  for v_id in select id from public.lotes where terminado_en is null and cancelado_en is null loop
    perform 1 from public.lotes where id = v_id for update;
    update public.lotes l set subida_cerrada_en = now(), subida_cortada = true
     where l.id = v_id and l.subida_cerrada_en is null and l.creado_en < now() - interval '30 minutes'
       and not exists (select 1 from public.materiales m where m.lote_id = v_id
                          and ((m.estado = 'procesando' and m.confirmado_en is null and m.motivo_fallo is null)
                            or greatest(m.creado_en, m.confirmado_en) > now() - interval '30 minutes'));
    if public.terminar_lote(v_id) then v_terminados := v_terminados + 1; end if;
  end loop;
  return v_terminados;
end $$;
revoke execute on function public.mantener_lotes() from public, anon, authenticated;
grant execute on function public.mantener_lotes() to service_role;

-- Internal: only Coni, and the folder locked.
create function public.tomar_lote(p_lote uuid) returns public.lotes
language plpgsql security definer set search_path = '' as $$
declare
  v_lote public.lotes;
begin
  if not public.es_coni() then raise exception using errcode = '42501', message = 'sin_permiso'; end if;
  select * into v_lote from public.lotes where id = p_lote for update;
  if not found then raise exception using errcode = 'P0002', message = 'lote_inexistente'; end if;
  return v_lote;
end $$;
revoke execute on function public.tomar_lote(uuid) from public, anon, authenticated;

create function public.cerrar_subida_de_lote(p_lote uuid, p_sin_subir integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.tomar_lote(p_lote);
  -- A cancelled one too: «Deshacer» may bring it back.
  update public.lotes set subida_cerrada_en = now(), sin_subir = p_sin_subir, subida_cortada = false where id = p_lote;
  perform public.terminar_lote(p_lote);
end $$;

create function public.pausar_lote(p_lote uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_lote public.lotes := public.tomar_lote(p_lote);
begin
  if v_lote.pausado_en is not null or v_lote.cancelado_en is not null or v_lote.terminado_en is not null then
    raise exception using errcode = '22023', message = 'lote_no_pausable';
  end if;
  perform public.detener_lote(p_lote, 'coni');
end $$;

-- The materials to start again. After the brake, the ceiling leaves room for another 20% of the maximum, or US$ 1.
create function public.seguir_lote(p_lote uuid) returns uuid[]
language plpgsql security definer set search_path = '' as $$
declare
  v_lote public.lotes := public.tomar_lote(p_lote);
  v_ids uuid[];
begin
  if v_lote.pausado_en is null then
    raise exception using errcode = '22023', message = 'lote_no_pausado';
  end if;
  update public.lotes
     set pausado_en = null, motivo_pausa = null,
         tope_usd = case when v_lote.motivo_pausa = 'desvio'
           then public.gastado_de_lote(p_lote) + greatest(v_lote.estimado_max_usd * 0.2, 1) else tope_usd end
   where id = p_lote;
  with listos as (
    update public.materiales set motivo_fallo = null, en_cola_desde = now(), corrida_desde = null
     where lote_id = p_lote and estado = 'procesando' and motivo_fallo = public.motivo_lote_en_pausa()
       and corrida_id is null and borrar_desde is null
    returning id
  ) select coalesce(array_agg(id), '{}') into v_ids from listos;
  perform public.terminar_lote(p_lote);
  return v_ids;
end $$;

-- What is ready stays; the rest is marked to delete, so the same folder can be uploaded again. Answers how many go.
create function public.cancelar_lote(p_lote uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_lote public.lotes;
  v_cuantos integer;
begin
  perform pg_advisory_xact_lock(hashtext('materiales:repetidos'));
  v_lote := public.tomar_lote(p_lote);
  if v_lote.cancelado_en is not null or v_lote.terminado_en is not null then
    raise exception using errcode = '22023', message = 'lote_no_cancelable';
  end if;
  update public.lotes set cancelado_en = now(), pausado_en = null, motivo_pausa = null where id = p_lote;
  -- Same instant as cancelado_en: it is how the undo knows them from one she deleted before.
  update public.materiales set borrar_desde = now()
   where lote_id = p_lote and estado <> 'listo' and borrar_desde is null and reprocesado_en is null;
  get diagnostics v_cuantos = row_count;
  return v_cuantos;
end $$;

-- «Deshacer»: back, but paused, so nothing is spent until she taps Seguir.
create function public.deshacer_cancelacion_de_lote(p_lote uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_lote public.lotes;
  v_id uuid;
  v_alguno boolean := false;
begin
  perform pg_advisory_xact_lock(hashtext('materiales:repetidos'));
  v_lote := public.tomar_lote(p_lote);
  for v_id in select id from public.materiales where lote_id = p_lote and borrar_desde = v_lote.cancelado_en loop
    perform public.marcar_material_para_borrar(v_id, false);
    v_alguno := true;
  end loop;
  if not v_alguno then raise exception using errcode = '22023', message = 'ya_no_se_puede_deshacer'; end if;
  update public.lotes set cancelado_en = null, pausado_en = now(), motivo_pausa = 'coni' where id = p_lote;
  -- A run that met the deletion left its own reason: they all wait for the folder now.
  update public.materiales set motivo_fallo = public.motivo_lote_en_pausa(), corrida_desde = null
   where lote_id = p_lote and estado = 'procesando' and confirmado_en is not null and corrida_id is null
     and borrar_desde is null and reprocesado_en is null;
end $$;

-- Every material that failed or stopped with a reason, as one tap. A copy of something uploaded since is left as it is.
create function public.reintentar_lote(p_lote uuid) returns uuid[]
language plpgsql security definer set search_path = '' as $$
declare
  v_lote public.lotes;
  v_id uuid;
  v_ids uuid[] := '{}';
begin
  perform pg_advisory_xact_lock(hashtext('materiales:repetidos'));
  v_lote := public.tomar_lote(p_lote);
  if v_lote.cancelado_en is not null or v_lote.pausado_en is not null then
    raise exception using errcode = '22023', message = 'lote_no_reintentable';
  end if;
  for v_id in select id from public.materiales
               where lote_id = p_lote and borrar_desde is null
                 and (estado = 'fallido' or (estado = 'procesando' and motivo_fallo is not null)) loop
    begin
      perform public.reintentar_material(v_id);
      v_ids := v_ids || v_id;
    exception when invalid_parameter_value then
      if sqlerrm <> 'material_repetido' then raise; end if;
    end;
  end loop;
  return v_ids;
end $$;

revoke execute on function public.cerrar_subida_de_lote(uuid, integer), public.pausar_lote(uuid),
  public.seguir_lote(uuid), public.cancelar_lote(uuid), public.deshacer_cancelacion_de_lote(uuid),
  public.reintentar_lote(uuid) from public, anon;
grant execute on function public.cerrar_subida_de_lote(uuid, integer), public.pausar_lote(uuid),
  public.seguir_lote(uuid), public.cancelar_lote(uuid), public.deshacer_cancelacion_de_lote(uuid),
  public.reintentar_lote(uuid) to authenticated;

-- Same as 20261230000100, plus its folder: a cancelled one refuses, a closed one opens.
create or replace function public.registrar_material(p_id uuid, p_datos jsonb, p_archivos jsonb default '[]'::jsonb)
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
  -- A material of a folder opens it again; a cancelled one takes nothing more.
  if p_datos ->> 'lote_id' is not null then
    perform 1 from public.lotes where id = (p_datos ->> 'lote_id')::uuid and cancelado_en is not null for update;
    if found then raise exception using errcode = '22023', message = 'lote_cancelado'; end if;
    update public.lotes set subida_cerrada_en = null, terminado_en = null where id = (p_datos ->> 'lote_id')::uuid;
  end if;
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

-- Same as 20261230000100, plus its folder: cancelled refuses, paused makes it wait.
create or replace function public.poner_material_en_cola(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  actualizado int;
  v_lote public.lotes;
begin
  if not (public.es_coni() or public.es_mantenedor()) then
    raise exception using errcode = '42501', message = 'sin_permiso';
  end if;
  perform pg_advisory_xact_lock(hashtext('materiales:repetidos'));
  select l.* into v_lote from public.lotes l
   where l.id = (select lote_id from public.materiales where id = p_id) for update;
  if v_lote.cancelado_en is not null then
    raise exception using errcode = '22023', message = 'lote_cancelado';
  end if;
  perform 1 from public.materiales
   where id = p_id and subido_por = auth.uid() and estado = 'procesando' and borrar_desde is null
     for update;
  if not found then return false; end if;
  perform public.exigir_material_sin_repetir(p_id);
  update public.materiales
     set en_cola_desde = now(), confirmado_en = coalesce(confirmado_en, now()),
         motivo_fallo = case when v_lote.pausado_en is not null then public.motivo_lote_en_pausa() end
   where id = p_id;
  get diagnostics actualizado = row_count;
  return actualizado > 0;
end $$;

-- Same as 20261230000100, plus its folder: a paused one is continued from the folder, a finished one opens.
create or replace function public.reintentar_material(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  actualizado int;
  v_lote public.lotes;
begin
  if not (public.es_coni() or public.es_mantenedor()) then
    raise exception using errcode = '42501', message = 'sin_permiso';
  end if;
  perform pg_advisory_xact_lock(hashtext('materiales:repetidos'));
  select l.* into v_lote from public.lotes l
   where l.id = (select lote_id from public.materiales where id = p_id and reprocesado_en is null) for update;
  if v_lote.pausado_en is not null then
    raise exception using errcode = '22023', message = 'lote_en_pausa';
  end if;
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
  update public.lotes set terminado_en = null where id = v_lote.id and terminado_en is not null;
end $$;

-- Same as 20261109000100, plus the mark that takes the material out of its folder's rules.
create or replace function public.reprocesar_material(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  actualizado int;
  tema uuid;
  afectados uuid[];
  rol_actual text;
begin
  if not (public.es_coni() or public.es_mantenedor()) then
    raise exception using errcode = '42501', message = 'sin_permiso';
  end if;
  update public.materiales
     set estado = 'procesando', motivo_fallo = null, costo_estimado_usd = null, costo_confirmado_en = null,
         en_cola_desde = now(), reprocesado_en = now()
   where id = p_id and estado = 'listo'
  returning rol into rol_actual;
  get diagnostics actualizado = row_count;
  if actualizado = 0 then
    raise exception using errcode = '22023', message = 'no_reprocesable';
  end if;

  select coalesce(array_agg(distinct tema_id), '{}') into afectados
    from public.afirmaciones where material_id = p_id and tema_id is not null;
  delete from public.afirmaciones where material_id = p_id;

  -- The delete trigger already recalculates these; the explicit pass keeps the contract visible and is idempotent.
  foreach tema in array afectados loop
    perform public.recalcular_tema(tema);
  end loop;

  if rol_actual <> 'estrategia' then
    delete from public.fichas where material_id = p_id;
  end if;
end $$;

-- `lote_en_pausa`: the brake stopped a folder. The full list (20261107000100 plus this kind).
alter table public.avisos drop constraint avisos_tipo_check;
alter table public.avisos add constraint avisos_tipo_check check (tipo in (
  'ideas_propuestas', 'guion_listo', 'video_listo', 'error_definitivo', 'publicado', 'tope_alcanzado',
  'instagram_por_vencer', 'recordatorio_48h', 'listo_para_subir', 'linkedin_por_vencer', 'revision_de_inventario',
  'limite_alcanzado', 'equilibrio_de_angulo', 'pausa_cerrada', 'lote_en_pausa'
));
