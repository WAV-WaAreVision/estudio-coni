-- Change 5c: where a voice's proposed name came from and when the voice is first heard, so Coni can check a name
-- Gemini read on screen against the video. Written only by guardar_voces (service role); Coni only reads them, like
-- every other column of voces (select grant, no update grant).
alter table public.voces
  -- 'dicho': heard in the transcription (frase); 'pantalla': read on screen by Gemini; null: no name from the recording.
  add column origen_del_nombre text check (origen_del_nombre in ('dicho', 'pantalla')),
  -- Second of the recording where the voice is first heard.
  add column primer_segundo integer check (primer_segundo >= 0);

-- Same body as 20261210000100, plus origen_del_nombre and primer_segundo.
create or replace function public.guardar_voces(p_material uuid, p_voces jsonb)
returns table (etiqueta text, voz_id uuid, autor_id uuid, rol text, estado text, de_coni boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v jsonb;
  posicion bigint;
  autor uuid;
  normalizado text;
  confirmada boolean;
begin
  delete from public.voces vo
  where vo.material_id = p_material
    and vo.etiqueta not in (select e ->> 'etiqueta' from jsonb_array_elements(p_voces) e);
  for v, posicion in select e, n from jsonb_array_elements(p_voces) with ordinality as x(e, n) loop
    -- Coni's voices keep their claims in this run, even as the audience.
    update public.voces vo set orden = posicion, ideas_descartadas = false
    where vo.material_id = p_material and vo.etiqueta = v ->> 'etiqueta' and vo.confirmada_en is not null;
    if found then
      continue;
    end if;
    autor := nullif(v ->> 'autor_id', '')::uuid;
    if autor is not null and not exists (select 1 from public.autores a where a.id = autor and a.borrar_desde is null) then
      autor := null;
    end if;
    normalizado := public.unaccent_inmutable(lower(btrim(coalesce(v ->> 'crear', ''))));
    if autor is null and normalizado <> '' then
      -- Only visible authors; the exact name wins over an alias, then the oldest, so the same name always lands the same.
      select a.id into autor from public.autores a
      where a.borrar_desde is null
        and (a.nombre_normalizado = normalizado
             or exists (select 1 from unnest(a.alias) al where public.unaccent_inmutable(lower(btrim(al))) = normalizado))
      order by a.nombre_normalizado = normalizado desc, a.creado_en, a.id
      limit 1;
      if autor is null then
        -- Atomic: a concurrent run with the same name conflicts here instead of raising.
        insert into public.autores (nombre, tipo) values (btrim(v ->> 'crear'), 'persona')
        on conflict (nombre_normalizado) do nothing
        returning id into autor;
        -- Taken by a concurrent run (reuse it) or by an author marked for deletion (the voice stays proposed).
        if autor is null then
          select a.id into autor from public.autores a
          where a.nombre_normalizado = normalizado and a.borrar_desde is null;
        end if;
      end if;
    end if;
    confirmada := v ->> 'estado' = 'confirmada' and (autor is not null or v ->> 'rol' = 'publico');
    insert into public.voces as vo
      (material_id, etiqueta, orden, rol, nombre_propuesto, nombre_de_claude, ideas_descartadas, frase, frase_segundo,
       certeza, autor_id, estado, origen_del_nombre, primer_segundo)
    values (
      p_material, v ->> 'etiqueta', posicion, v ->> 'rol', v ->> 'nombre_propuesto',
      coalesce((v ->> 'nombre_de_claude')::boolean, false), v ->> 'rol' = 'publico', v ->> 'frase',
      round((v ->> 'frase_segundo')::numeric)::integer, v ->> 'certeza',
      -- A proposed voice may carry a suggested author (Coni's own voice when unsure); its claims still wait.
      case when v ->> 'rol' <> 'publico' then autor end,
      case when confirmada then 'confirmada' else 'propuesta' end,
      v ->> 'origen_del_nombre', round((v ->> 'primer_segundo')::numeric)::integer
    )
    on conflict (material_id, etiqueta) do update set
      orden = excluded.orden, rol = excluded.rol, nombre_propuesto = excluded.nombre_propuesto,
      nombre_de_claude = excluded.nombre_de_claude, ideas_descartadas = excluded.ideas_descartadas,
      frase = excluded.frase,
      frase_segundo = excluded.frase_segundo, certeza = excluded.certeza, autor_id = excluded.autor_id,
      estado = excluded.estado, confirmada_en = null, origen_del_nombre = excluded.origen_del_nombre,
      primer_segundo = excluded.primer_segundo;
  end loop;
  return query
    select vo.etiqueta, vo.id, vo.autor_id, vo.rol, vo.estado, vo.confirmada_en is not null
    from public.voces vo where vo.material_id = p_material;
end $$;

revoke execute on function public.guardar_voces(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.guardar_voces(uuid, jsonb) to service_role;
