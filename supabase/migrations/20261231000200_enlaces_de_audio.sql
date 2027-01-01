-- Change 8b (issue #27): an audio or a video that comes from a link. The task downloads `audio_url` and only then
-- writes `archivo_clave`; `origen_url` stays the link Coni pasted. `podcast`: name, episode, date and seconds.
alter table public.materiales
  add column audio_url text,
  add column podcast jsonb,
  add constraint materiales_audio_de_enlace check (
    audio_url is null or (tipo in ('audio', 'video') and origen_url is not null and audio_url ~ '^https?://')
  ),
  add constraint materiales_podcast_objeto check (podcast is null or jsonb_typeof(podcast) = 'object');

-- Same as 20261231000100, plus the two columns above.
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
    subido_por, lote_id, huella, enlace_normalizado, repetido_aceptado_en, aviso_pacientes_revisado_en, leer_pantalla,
    audio_url, podcast
  ) values (
    p_id, p_datos ->> 'tipo', p_datos ->> 'titulo', (p_datos ->> 'autor_id')::uuid, p_datos ->> 'rol',
    p_datos ->> 'origen_url', p_datos ->> 'archivo_clave', p_datos ->> 'texto_pegado', now(),
    auth.uid(), (p_datos ->> 'lote_id')::uuid, p_datos ->> 'huella', v_enlace,
    case when v_igual then now() end,
    case when (p_datos ->> 'aviso_revisado')::boolean then now() end,
    coalesce((p_datos ->> 'leer_pantalla')::boolean, false),
    p_datos ->> 'audio_url', nullif(p_datos -> 'podcast', 'null'::jsonb)
  );
  insert into public.materiales_archivos (material_id, orden, archivo_clave, huella)
  select p_id, (a ->> 'orden')::smallint, a ->> 'archivo_clave', a ->> 'huella' from jsonb_array_elements(p_archivos) a;
  if p_datos ->> 'fuente_id' is not null then
    perform public.asignar_fuente(p_id, (p_datos ->> 'fuente_id')::uuid);
  end if;
  return jsonb_build_object('estado', 'creado');
end $$;
