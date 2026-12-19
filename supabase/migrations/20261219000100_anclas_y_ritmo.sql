-- Change 3c (issue 25): ratings fade unless anchored or used. This part: the rhythm per network, anchors and the
-- confirmation. Spec docs/superpowers/specs/2026-12-19-territorio-3c-design.md, plan
-- docs/superpowers/plans/2026-12-19-territorio-3c.md.

-- Decision 2: one rhythm per network. Coni's session can still update these columns through «coni edita ajustes»
-- (a table-level grant); the checks keep any write valid, and the app writes through cambiar_ritmo_de_interes.
alter table public.ajustes
  add column ritmo_interes_instagram smallint not null default 3
    constraint ritmo_interes_instagram_valido check (ritmo_interes_instagram in (1, 3, 6, 12)),
  add column ritmo_interes_linkedin smallint not null default 3
    constraint ritmo_interes_linkedin_valido check (ritmo_interes_linkedin in (1, 3, 6, 12));

create function public.cambiar_ritmo_de_interes(p_red text, p_meses smallint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.es_coni() then
    raise exception using errcode = '42501', message = 'solo_coni';
  end if;
  if p_red is null or p_red not in ('instagram', 'linkedin') then
    raise exception using errcode = '22023', message = 'red_invalida';
  end if;
  if p_meses is null or p_meses not in (1, 3, 6, 12) then
    raise exception using errcode = '22023', message = 'ritmo_invalido';
  end if;
  update public.ajustes
     set ritmo_interes_instagram = case when p_red = 'instagram' then p_meses else ritmo_interes_instagram end,
         ritmo_interes_linkedin = case when p_red = 'linkedin' then p_meses else ritmo_interes_linkedin end
   where id;
end $$;
revoke execute on function public.cambiar_ritmo_de_interes(text, smallint) from public, anon;
grant execute on function public.cambiar_ritmo_de_interes(text, smallint) to authenticated;

-- The weekly motor reads weights with service_role; members read them too. As calibracion_de_territorio (3b): a
-- definer with its own gate, so interes_con_peso (invoker) gets the rhythm only for Coni, WAV and the service.
create function public.ritmos_de_interes()
returns table (red text, meses smallint)
language sql stable security definer set search_path = '' as $$
  select r.red, case r.red when 'instagram' then a.ritmo_interes_instagram else a.ritmo_interes_linkedin end
    from public.ajustes a
   cross join (values ('instagram'), ('linkedin')) as r (red)
   where a.id and (public.es_coni() or public.es_mantenedor() or auth.role() = 'service_role')
$$;
revoke execute on function public.ritmos_de_interes() from public, anon;
grant execute on function public.ritmos_de_interes() to authenticated, service_role;

-- Decision 3: an anchored topic never fades in that network. A merged topic keeps its row (it does not apply while
-- merged; undoing the merge brings it back). Cascade: a deleted topic's anchor means nothing.
create table public.tema_anclas (
  tema_id uuid not null references public.temas (id) on delete cascade,
  red text not null check (red in ('instagram', 'linkedin')),
  anclada_en timestamptz not null default now(),
  primary key (tema_id, red)
);
alter table public.tema_anclas enable row level security;
revoke all on public.tema_anclas from anon, authenticated;
grant select on public.tema_anclas to authenticated, service_role;
create policy "coni y wav leen anclas" on public.tema_anclas for select to authenticated
  using (public.es_coni() or public.es_mantenedor());

create function public.anclar_tema(p_tema uuid, p_red text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.es_coni() then
    raise exception using errcode = '42501', message = 'solo_coni';
  end if;
  if p_red is null or p_red not in ('instagram', 'linkedin') then
    raise exception using errcode = '22023', message = 'red_invalida';
  end if;
  -- As calificar_tema: a merge cannot take the topic away before the insert.
  perform 1 from public.temas where id = p_tema and fusionado_en is null for no key update;
  if not found then
    raise exception using errcode = 'P0002', message = 'tema_no_disponible';
  end if;
  if exists (select 1 from public.tema_anclas where tema_id = p_tema and red = p_red) then
    return;
  end if;
  if coalesce((public.calificacion_actual(p_tema, p_red)).nivel, 'sin') = 'sin' then
    raise exception using errcode = '22023', message = 'sin_calificar';
  end if;
  -- Two tabs anchoring two topics at once must not both pass the count.
  perform pg_advisory_xact_lock(hashtext('tema_anclas:' || p_red));
  -- Only anchors that apply count: a live topic with a current rating (tema_interes_vigente), as the screen counts.
  if (select count(*)
        from public.tema_anclas a
        join public.tema_interes_vigente v on v.tema_id = a.tema_id and v.red = a.red
       where a.red = p_red) >= 10 then
    raise exception using errcode = '22023', message = 'limite_de_anclas';
  end if;
  -- The topic lock above already serializes two tabs on one topic; on conflict keeps the second a no-op regardless.
  insert into public.tema_anclas (tema_id, red) values (p_tema, p_red) on conflict (tema_id, red) do nothing;
end $$;
revoke execute on function public.anclar_tema(uuid, text) from public, anon;
grant execute on function public.anclar_tema(uuid, text) to authenticated;

create function public.soltar_tema(p_tema uuid, p_red text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.es_coni() then
    raise exception using errcode = '42501', message = 'solo_coni';
  end if;
  if p_red is null or p_red not in ('instagram', 'linkedin') then
    raise exception using errcode = '22023', message = 'red_invalida';
  end if;
  delete from public.tema_anclas where tema_id = p_tema and red = p_red;
end $$;
revoke execute on function public.soltar_tema(uuid, text) from public, anon;
grant execute on function public.soltar_tema(uuid, text) to authenticated;

-- «Sí, me sigue interesando»: a new «alto» that resets the clock. Every origin is listed (3a, 3b and this one).
alter table public.tema_calificaciones drop constraint tema_calificaciones_origen_check;
alter table public.tema_calificaciones add constraint tema_calificaciones_origen_check
  check (origen in ('temas', 'carta', 'fusion', 'deshacer_fusion', 'preguntas', 'confirmacion'));

create function public.confirmar_interes(p_tema uuid, p_red text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.es_coni() then
    raise exception using errcode = '42501', message = 'solo_coni';
  end if;
  if p_red is null or p_red not in ('instagram', 'linkedin') then
    raise exception using errcode = '22023', message = 'red_invalida';
  end if;
  perform 1 from public.temas where id = p_tema and fusionado_en is null for no key update;
  if not found then
    raise exception using errcode = 'P0002', message = 'tema_no_disponible';
  end if;
  if coalesce((public.calificacion_actual(p_tema, p_red)).nivel, 'sin') <> 'alto' then
    raise exception using errcode = '22023', message = 'no_es_alto';
  end if;
  -- Never a first rating, so never a guess put to the test: nivel_adivinado stays null.
  insert into public.tema_calificaciones (tema_id, red, nivel, origen) values (p_tema, p_red, 'alto', 'confirmacion');
end $$;
revoke execute on function public.confirmar_interes(uuid, text) from public, anon;
grant execute on function public.confirmar_interes(uuid, text) to authenticated;

-- 3c replaces 3b's calificar_tema (same signature): removing her rating («sin») also removes the anchor in that network.
create or replace function public.calificar_tema(p_tema uuid, p_red text, p_nivel text, p_origen text default 'temas')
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
  -- 3c: before the early return, so «sin» on a topic already at «sin» (an undone merge) also drops its anchor.
  if p_nivel = 'sin' then
    delete from public.tema_anclas where tema_id = p_tema and red = p_red;
  end if;
  v_actual := coalesce((public.calificacion_actual(p_tema, p_red)).nivel, 'sin');
  if v_actual = p_nivel then
    return;
  end if;
  -- Only a first rating (nothing or «sin» before) is a guess put to the test.
  if v_actual = 'sin' then
    select a.nivel into v_adivinado from public.adivinar_interes(p_red, p_tema) a;
  end if;
  insert into public.tema_calificaciones (tema_id, red, nivel, origen, nivel_adivinado)
  values (p_tema, p_red, p_nivel, p_origen, v_adivinado);
end $$;

-- 3c: a confirmation is her own rating, so it stays in the guess's base (spec, «Confirmation»).
create or replace function public.base_de_adivinanza(p_red text)
returns table (id uuid, nombre text, centroide extensions.vector, nivel text)
language sql stable set search_path = '' as $$
  with ultimas as (
    select distinct on (c.tema_id) c.tema_id, c.nivel, c.origen
      from public.tema_calificaciones c
     where c.red = p_red
     order by c.tema_id, c.creada_en desc, c.id desc
  )
  select t.id, t.nombre, t.centroide, u.nivel
    from ultimas u
    join public.temas t on t.id = u.tema_id
    join public.calibracion_de_territorio() k on t.modelo_centroide = k.modelo
   where t.fusionado_en is null
     and u.nivel <> 'sin' and u.origen in ('temas', 'carta', 'preguntas', 'deshacer_fusion', 'confirmacion')
$$;

