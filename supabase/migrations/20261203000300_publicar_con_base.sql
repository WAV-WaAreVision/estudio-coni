-- Change 6d: publishing takes the draft the screen showed. The app checked the draft's operation count before calling
-- publicar_lista, so a save landing between that read and the call still published content Coni never saw. The count
-- now travels with the call and is checked under the draft's lock, as guardar_borrador_de_lista does. Null skips it
-- (WAV's SQL and the tests publish what is there).
drop function public.publicar_lista(text, text, text);

create function public.publicar_lista(p_lista text, p_red text, p_motivo text, p_base_cambios integer default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_vigente public.versiones_de_vocabulario;
  v_borrador public.versiones_de_vocabulario;
  v_motivo text := nullif(btrim(p_motivo), '');
  v_por_que text := 'Fusión al publicar la lista ' || p_lista || case when p_red = 'todas' then '' else ' de ' || p_red end;
  v_resultado jsonb := '[]'::jsonb;
  c jsonb;
  v_movidas integer;
begin
  perform public.lista_exigir(p_lista, p_red, true);
  -- The vigente row first, as the save: a publication waits for a save in progress and then reads its draft.
  select * into v_vigente from public.versiones_de_vocabulario
  where lista = p_lista and red = p_red and estado = 'vigente'
  for no key update;
  if v_vigente.id is null then
    raise exception using errcode = 'P0002', message = 'sin_lista_vigente';
  end if;
  select * into v_borrador from public.versiones_de_vocabulario
  where lista = p_lista and red = p_red and estado = 'propuesta'
  for no key update;
  if v_borrador.id is null then
    raise exception using errcode = 'P0002', message = 'sin_borrador';
  end if;
  if p_base_cambios is not null and p_base_cambios <> jsonb_array_length(v_borrador.cambios) then
    raise exception using errcode = '40001', message = 'borrador_cambiado';
  end if;
  if v_motivo is null then
    raise exception using errcode = '22023', message = 'falta_motivo';
  end if;
  perform public.lista_validar(p_lista, p_red, v_vigente.valores, v_borrador.valores, v_borrador.cambios);

  -- The unique vigente index is checked per statement: the old version steps down before the draft steps up.
  update public.versiones_de_vocabulario set estado = 'anterior' where id = v_vigente.id;
  update public.versiones_de_vocabulario
     set estado = 'vigente', motivo = v_motivo, aprobada_en = now(), aprobada_por = auth.uid()
   where id = v_borrador.id;

  for c in select value from jsonb_array_elements(v_borrador.cambios) loop
    v_movidas := 0;
    if c->>'accion' = 'fusiona' then
      v_movidas := public.lista_fusionar(p_lista, p_red, c->>'valor', c->>'destino', v_borrador.id, v_por_que);
    elsif c->>'accion' = 'agrega' and jsonb_typeof(c->'marcas') = 'array' then
      v_movidas := public.lista_asignar(
        p_lista, p_red, array(select x::uuid from jsonb_array_elements_text(c->'marcas') x), c->>'valor'
      );
    end if;
    v_resultado := v_resultado || jsonb_build_array(jsonb_build_object(
      'accion', c->>'accion', 'valor', c->>'valor', 'destino', c->'destino', 'movidas', v_movidas
    ));
  end loop;
  return v_resultado;
end
$$;

-- As 20261203000200: only for a session.
revoke execute on function public.publicar_lista(text, text, text, integer) from public, anon;
grant execute on function public.publicar_lista(text, text, text, integer) to authenticated;
