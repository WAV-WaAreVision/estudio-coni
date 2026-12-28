-- Issue 179: the switch to another model wrote the new calibration without `territorio_nuevo` (added later, by change
-- 3b), so the cut silently went back to its default. The dry run does not measure that cut: it is carried over as is.
-- `pilar_provisorio` still goes back to its default on purpose (20261128000200: revisit it when switching models).
-- Same function as 20261111000200 otherwise; the way back already restores the whole previous row.

create or replace function public.aplicar_prueba_de_modelo(p_prueba uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  prueba public.pruebas_de_modelo;
  anterior public.calibraciones_de_parecido;
  nueva int;
  antes text;
begin
  select * into prueba from public.pruebas_de_modelo where id = p_prueba for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'prueba_inexistente';
  end if;
  if prueba.estado <> 'lista' then
    raise exception using errcode = '22023', message = 'prueba_no_lista';
  end if;
  if prueba.creada_en < now() - interval '30 days' then
    raise exception using errcode = '22023', message = 'prueba_vencida';
  end if;
  select * into anterior from public.calibraciones_de_parecido where vigente for update;
  if anterior.modelo = prueba.modelo then
    raise exception using errcode = '22023', message = 'modelo_ya_vigente';
  end if;
  -- Writers of vectors and centroids wait for this transaction; what they computed with the old model is dropped
  -- (claims) or refused (topics) by the stamp triggers once it commits.
  lock table public.afirmaciones, public.temas in share row exclusive mode;
  if exists (
    select 1 from public.afirmaciones a
    where a.vector is not null
      and not exists (select 1 from public.huellas_candidatas h where h.prueba_id = p_prueba and h.afirmacion_id = a.id and h.modelo = prueba.modelo)
  ) then
    raise exception using errcode = '22023', message = 'faltan_candidatas';
  end if;
  antes := public.huella_de_asignaciones();

  insert into public.huellas_anteriores (prueba_id, afirmacion_id, modelo, vector, version_calibracion)
  select p_prueba, a.id, a.modelo_vector, a.vector, anterior.version from public.afirmaciones a where a.vector is not null;
  insert into public.huellas_anteriores (prueba_id, tema_id, modelo, vector, version_calibracion)
  select p_prueba, t.id, t.modelo_centroide, t.centroide, anterior.version from public.temas t;

  -- The new model is vigente from here on, so the stamp triggers accept what follows.
  select max(version) + 1 into nueva from public.calibraciones_de_parecido;
  update public.calibraciones_de_parecido set vigente = false where version = anterior.version;
  insert into public.calibraciones_de_parecido
    (version, modelo, tema, grupo, fusion, puente_min, puente_max, territorio_nuevo, vigente, prueba_id, motivo)
  values (
    nueva, prueba.modelo,
    (prueba.umbrales ->> 'tema')::numeric, (prueba.umbrales ->> 'grupo')::numeric,
    (prueba.umbrales ->> 'fusion')::numeric, (prueba.umbrales ->> 'puente_min')::numeric,
    (prueba.umbrales ->> 'puente_max')::numeric,
    anterior.territorio_nuevo,
    true, p_prueba, 'Traslado por percentil de la prueba ' || p_prueba
  );

  update public.afirmaciones a set vector = h.vector, modelo_vector = h.modelo
  from public.huellas_candidatas h
  where h.prueba_id = p_prueba and h.afirmacion_id = a.id and a.vector is not null;

  -- Centroids: the plain mean of the new vectors (20261003000351), which also counts claims assigned after the dry
  -- run; then a merged topic takes the centroid of the topic it points at.
  update public.temas t set centroide = m.media, modelo_centroide = prueba.modelo
  from (
    select a.tema_id, extensions.avg(a.vector) as media
    from public.afirmaciones a
    where a.tema_id is not null and not a.excluida and a.vector is not null
    group by a.tema_id
  ) m
  where t.id = m.tema_id;
  update public.temas t set centroide = d.centroide, modelo_centroide = prueba.modelo
  from public.temas d
  where t.fusionado_en = d.id and t.modelo_centroide <> prueba.modelo and d.modelo_centroide = prueba.modelo;
  if exists (select 1 from public.temas where modelo_centroide <> prueba.modelo) then
    raise exception using errcode = '22023', message = 'falta_centroide';
  end if;

  update public.pruebas_de_modelo
     set estado = 'aplicada', aplicada_en = now(), version_anterior = anterior.version
   where id = p_prueba;
  return jsonb_build_object(
    'asignaciones_antes', antes, 'asignaciones_despues', public.huella_de_asignaciones(), 'version', nueva);
end $$;
