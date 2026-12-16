-- Change 3a (issue 25): Coni rates her interest in a topic per network. Spec
-- docs/superpowers/specs/2026-12-16-territorio-3a-design.md, plan docs/superpowers/plans/2026-12-16-territorio-3a.md.
-- Append-only: every tap is a row, «sin» included, so 3b («acerté») and 3c (half-life) can read the story.

create table public.tema_calificaciones (
  id uuid primary key default gen_random_uuid(),
  -- Cascade: recalcular_tema and the nightly cleanups delete topics; a deleted topic's ratings mean nothing.
  tema_id uuid not null references public.temas (id) on delete cascade,
  red text not null check (red in ('instagram', 'linkedin')),
  nivel text not null check (nivel in ('alto', 'medio', 'bajo', 'sin')),
  -- carta: change 11's idea card (#36) writes here too.
  origen text not null check (origen in ('temas', 'carta', 'fusion', 'deshacer_fusion')),
  -- clock_timestamp, not now(): a merge and its undo in one transaction still have an order.
  creada_en timestamptz not null default clock_timestamp(),
  -- Set null, not cascade: deleting a topic deletes its merges, and the other topic's history must stay.
  fusion_id uuid references public.fusiones (id) on delete set null,
  constraint fusion_solo_en_filas_de_fusion check (fusion_id is null or origen in ('fusion', 'deshacer_fusion'))
);
create index tema_calificaciones_por_tema on public.tema_calificaciones (tema_id, red, creada_en desc);
create index tema_calificaciones_por_fusion on public.tema_calificaciones (fusion_id) where fusion_id is not null;

alter table public.tema_calificaciones enable row level security;
revoke all on public.tema_calificaciones from anon, authenticated;
grant select on public.tema_calificaciones to authenticated, service_role;
create policy "coni y wav leen calificaciones" on public.tema_calificaciones for select to authenticated
  using (public.es_coni() or public.es_mantenedor());

-- The latest row of a topic in a network (any level, «sin» included); null when it was never rated.
create function public.calificacion_actual(p_tema uuid, p_red text) returns public.tema_calificaciones
language sql stable set search_path = '' as $$
  select c.* from public.tema_calificaciones c
   where c.tema_id = p_tema and c.red = p_red
   order by c.creada_en desc, c.id desc
   limit 1
$$;
revoke execute on function public.calificacion_actual(uuid, text) from public, anon, authenticated;

create view public.tema_interes_vigente with (security_invoker = true) as
select v.id, v.tema_id, v.red, v.nivel, v.creada_en
  from (
    select distinct on (c.tema_id, c.red) c.id, c.tema_id, c.red, c.nivel, c.creada_en
      from public.tema_calificaciones c
     order by c.tema_id, c.red, c.creada_en desc, c.id desc
  ) v
  join public.temas t on t.id = v.tema_id and t.fusionado_en is null
 where v.nivel <> 'sin';
revoke all on public.tema_interes_vigente from anon, authenticated;
grant select on public.tema_interes_vigente to authenticated, service_role;

create function public.calificar_tema(p_tema uuid, p_red text, p_nivel text) returns void
language plpgsql security definer set search_path = '' as $$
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
  -- No key update, not share: it also serializes two simultaneous taps (two tabs), so the second one reads the
  -- first one's row below; and it keeps a merge from taking the topic away before the insert. The insert's foreign
  -- key check takes key share, which this lock allows.
  perform 1 from public.temas where id = p_tema and fusionado_en is null for no key update;
  if not found then
    raise exception using errcode = 'P0002', message = 'tema_no_disponible';
  end if;
  -- Tapping the level she has (or removing what is not there) writes nothing: two tabs agree.
  if coalesce((public.calificacion_actual(p_tema, p_red)).nivel, 'sin') = p_nivel then
    return;
  end if;
  insert into public.tema_calificaciones (tema_id, red, nivel, origen) values (p_tema, p_red, p_nivel, 'temas');
end $$;
revoke execute on function public.calificar_tema(uuid, text, text) from public, anon;
grant execute on function public.calificar_tema(uuid, text, text) to authenticated;
