-- 3b replaces 3a's calificar_tema: same checks and errors, plus the origin and the guess it replaces.
drop function public.calificar_tema(uuid, text, text);
create function public.calificar_tema(p_tema uuid, p_red text, p_nivel text, p_origen text default 'temas')
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_actual text;
  v_adivinado text;
begin
  if not public.es_coni() then
    raise exception using errcode = '42501', message = 'solo_coni';
  end if;
  if p_red is null or p_red not in ('instagram', 'linkedin') then
    raise exception using errcode = '22023', message = 'red_invalida';
  end if;
  if p_nivel is null or p_nivel not in ('alto', 'medio', 'bajo', 'sin') then
    raise exception using errcode = '22023', message = 'nivel_invalido';
  end if;
  if p_origen is null or p_origen not in ('temas', 'preguntas') then
    raise exception using errcode = '22023', message = 'origen_invalido';
  end if;
  -- See 3a: no key update serializes two taps and keeps a merge from taking the topic before the insert.
  perform 1 from public.temas where id = p_tema and fusionado_en is null for no key update;
  if not found then
    raise exception using errcode = 'P0002', message = 'tema_no_disponible';
  end if;
  v_actual := coalesce((public.calificacion_actual(p_tema, p_red)).nivel, 'sin');
  if v_actual = p_nivel then
    return;
  end if;
  -- Only a first rating (nothing or «sin» before) is a guess put to the test.
  if v_actual = 'sin' then
    select a.nivel into v_adivinado from public.adivinar_interes(p_tema, p_red) a;
  end if;
  insert into public.tema_calificaciones (tema_id, red, nivel, origen, nivel_adivinado)
  values (p_tema, p_red, p_nivel, p_origen, v_adivinado);
end $$;
revoke execute on function public.calificar_tema(uuid, text, text, text) from public, anon;
grant execute on function public.calificar_tema(uuid, text, text, text) to authenticated;

-- «Este mes acerté N de M»: first ratings with a guess in the Santiago month. A row undone within 30 s (3a's 8 s
-- toast) does not count.
create function public.aciertos_del_mes(p_red text, p_mes date)
returns table (aciertos int, total int)
language sql stable set search_path = '' as $$
  select (count(*) filter (where c.nivel = c.nivel_adivinado))::int, count(*)::int
    from public.tema_calificaciones c
   where c.red = p_red
     and c.nivel_adivinado is not null
     and c.origen in ('temas', 'carta', 'preguntas')
     and (c.creada_en at time zone 'America/Santiago') >= date_trunc('month', p_mes::timestamp)
     and (c.creada_en at time zone 'America/Santiago') < date_trunc('month', p_mes::timestamp) + interval '1 month'
     and not exists (
       select 1 from public.tema_calificaciones n
        where n.tema_id = c.tema_id and n.red = c.red
          and n.creada_en > c.creada_en and n.creada_en < c.creada_en + interval '30 seconds'
     )
$$;
revoke execute on function public.aciertos_del_mes(text, date) from public, anon;
grant execute on function public.aciertos_del_mes(text, date) to authenticated;
