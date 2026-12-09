-- Change 5b-2: the voices of a material with two or more speakers. Each claim takes the author of its voice; a claim
-- whose voice is not confirmed has no author yet and stays out of the engine and the backing (they join autores).
create table public.voces (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.materiales (id) on delete cascade,
  -- The transcription provider's speaker id, e.g. speaker_0.
  etiqueta text not null,
  -- Order of first appearance in the recording, from 1.
  orden integer not null default 0,
  rol text not null check (rol in ('expositor', 'moderador', 'publico', 'coni')),
  nombre_propuesto text not null,
  -- The name was heard in the recording (or it is Coni); false for «Expositor N de …», which names nobody.
  nombre_de_claude boolean not null default false,
  -- Claude marked it as the audience in the last run, so its claims were not saved (a later change of role by Coni
  -- needs a reprocess to bring them).
  ideas_descartadas boolean not null default false,
  frase text,
  frase_segundo integer,
  certeza text not null check (certeza in ('alta', 'media', 'baja')),
  autor_id uuid references public.autores (id) on delete set null,
  estado text not null check (estado in ('propuesta', 'confirmada')),
  afirmaciones integer not null default 0,
  creada_en timestamptz not null default now(),
  -- Set only by confirmar_voz: a reprocess keeps what Coni confirmed.
  confirmada_en timestamptz,
  unique (material_id, etiqueta),
  -- The audience is never an author.
  check (estado = 'propuesta' or autor_id is not null or rol = 'publico')
);
create index voces_autor on public.voces (autor_id);

alter table public.voces enable row level security;
revoke all on public.voces from anon, authenticated;
grant select on public.voces to authenticated;
create policy "coni y wav leen voces" on public.voces for select to authenticated
  using (public.es_coni() or public.es_mantenedor());

create trigger auditar after insert or update or delete on public.voces
  for each row execute function public.registrar_evento();

-- A confirmed voice whose author is deleted (on delete set null) goes back to Coni.
create function public.voces_sin_autor() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.autor_id is null and new.estado = 'confirmada' and new.rol <> 'publico' then
    new.estado := 'propuesta';
    new.confirmada_en := null;
  end if;
  return new;
end $$;
revoke execute on function public.voces_sin_autor() from public, anon, authenticated;
create trigger voces_sin_autor before update of autor_id on public.voces
  for each row execute function public.voces_sin_autor();

alter table public.afirmaciones
  alter column autor_id drop not null,
  add column voz_id uuid references public.voces (id) on delete set null;
create index afirmaciones_voz on public.afirmaciones (voz_id);

-- Same body as 20261003000345, plus: a claim with a voice keeps the voice's author.
create or replace function public.afirmaciones_siguen_autor() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.afirmaciones set autor_id = new.autor_id where material_id = new.id and voz_id is null;
  return null;
end;
$$;

-- Coni confirms who speaks in a voice. The audience gets no author: its claims stay, without author, out of everything
-- that joins autores, and take the author again if she later names a person for the voice.
create function public.confirmar_voz(p_voz uuid, p_autor uuid default null, p_rol text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  material uuid;
begin
  if not public.es_coni() then
    raise exception using errcode = '42501', message = 'solo_coni';
  end if;
  select v.material_id into material
  from public.voces v join public.materiales m on m.id = v.material_id
  where v.id = p_voz and m.borrar_desde is null
  for update of v;
  if not found then
    raise exception using errcode = 'P0002', message = 'voz_no_existe';
  end if;
  if p_rol is null or p_rol not in ('expositor', 'moderador', 'publico', 'coni') then
    raise exception using errcode = '22023', message = 'rol_invalido';
  end if;
  if p_rol = 'publico' then
    update public.voces set rol = 'publico', autor_id = null, estado = 'confirmada', confirmada_en = now()
    where id = p_voz;
    update public.afirmaciones set autor_id = null where voz_id = p_voz;
    return;
  end if;
  if p_autor is null then
    raise exception using errcode = '22023', message = 'autor_requerido';
  end if;
  if not exists (select 1 from public.autores where id = p_autor and borrar_desde is null) then
    raise exception using errcode = 'P0002', message = 'autor_no_existe';
  end if;
  update public.voces set rol = p_rol, autor_id = p_autor, estado = 'confirmada', confirmada_en = now()
  where id = p_voz;
  update public.afirmaciones set autor_id = p_autor where voz_id = p_voz;
end $$;

revoke execute on function public.confirmar_voz(uuid, uuid, text) from public, anon;
grant execute on function public.confirmar_voz(uuid, uuid, text) to authenticated;

-- Same body as 20261003000346, plus: voices follow the merge.
create or replace function public.fusionar_autores(p_origen uuid, p_destino uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  origen public.autores;
  destino public.autores;
begin
  if not (public.es_coni() or public.es_mantenedor()) then
    raise exception using errcode = '42501', message = 'sin_permiso';
  end if;
  if exists (select 1 from public.autores where id = p_origen and tipo = 'coni') then
    raise exception using errcode = '22023', message = 'autor_coni_protegido';
  end if;
  if p_origen is not distinct from p_destino then
    raise exception using errcode = '22023', message = 'autores_iguales';
  end if;
  select * into origen from public.autores where id = p_origen for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'autor_inexistente';
  end if;
  select * into destino from public.autores where id = p_destino for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'autor_inexistente';
  end if;
  update public.materiales set autor_id = p_destino where autor_id = p_origen;
  update public.afirmaciones set autor_id = p_destino where autor_id = p_origen;
  update public.voces set autor_id = p_destino where autor_id = p_origen;
  update public.autores
  set alias = destino.alias || coalesce((
    select array_agg(nombre_alias order by ord)
    from (
      select distinct on (public.unaccent_inmutable(lower(btrim(c.nombre_alias)))) c.nombre_alias, c.ord
      from unnest(array[origen.nombre] || origen.alias) with ordinality as c(nombre_alias, ord)
      where public.unaccent_inmutable(lower(btrim(c.nombre_alias))) <> destino.nombre_normalizado
        and not exists (
          select 1 from unnest(destino.alias) d
          where public.unaccent_inmutable(lower(btrim(d))) = public.unaccent_inmutable(lower(btrim(c.nombre_alias)))
        )
      order by public.unaccent_inmutable(lower(btrim(c.nombre_alias))), c.ord
    ) unicos
  ), '{}')
  where id = p_destino;
  delete from public.autores where id = p_origen;
end $$;

revoke execute on function public.fusionar_autores(uuid, uuid) from public, anon;
grant execute on function public.fusionar_autores(uuid, uuid) to authenticated;

-- service_role (processing): writes the voices proposed for a material and answers every voice it has. A voice Coni
-- confirmed keeps its author and role; a new name becomes an author the way crear_autor finds or makes one; a proposed
-- author that is gone or marked for deletion leaves the voice proposed; voices the transcription no longer has go.
create function public.guardar_voces(p_material uuid, p_voces jsonb)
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
       certeza, autor_id, estado)
    values (
      p_material, v ->> 'etiqueta', posicion, v ->> 'rol', v ->> 'nombre_propuesto',
      coalesce((v ->> 'nombre_de_claude')::boolean, false), v ->> 'rol' = 'publico', v ->> 'frase',
      round((v ->> 'frase_segundo')::numeric)::integer, v ->> 'certeza',
      -- A proposed voice may carry a suggested author (Coni's own voice when unsure); its claims still wait.
      case when v ->> 'rol' <> 'publico' then autor end,
      case when confirmada then 'confirmada' else 'propuesta' end
    )
    on conflict (material_id, etiqueta) do update set
      orden = excluded.orden, rol = excluded.rol, nombre_propuesto = excluded.nombre_propuesto,
      nombre_de_claude = excluded.nombre_de_claude, ideas_descartadas = excluded.ideas_descartadas,
      frase = excluded.frase,
      frase_segundo = excluded.frase_segundo, certeza = excluded.certeza, autor_id = excluded.autor_id,
      estado = excluded.estado, confirmada_en = null;
  end loop;
  return query
    select vo.etiqueta, vo.id, vo.autor_id, vo.rol, vo.estado, vo.confirmada_en is not null
    from public.voces vo where vo.material_id = p_material;
end $$;

-- service_role, after the claims are replaced: each claim with a voice takes the author its voice holds now (Coni may
-- have confirmed or changed a voice while the claims were being made; the voices are what counts), and each voice
-- counts its claims.
create function public.contar_afirmaciones_de_voces(p_material uuid) returns void
language sql security definer set search_path = '' as $$
  update public.afirmaciones f
  set autor_id = case when v.estado = 'confirmada' and v.rol <> 'publico' then v.autor_id end
  from public.voces v
  where v.id = f.voz_id and f.material_id = p_material
    and f.autor_id is distinct from (case when v.estado = 'confirmada' and v.rol <> 'publico' then v.autor_id end);
  update public.voces v
  set afirmaciones = (select count(*)::integer from public.afirmaciones f where f.voz_id = v.id)
  where v.material_id = p_material;
$$;

revoke execute on function public.guardar_voces(uuid, jsonb), public.contar_afirmaciones_de_voces(uuid)
  from public, anon, authenticated;
grant execute on function public.guardar_voces(uuid, jsonb), public.contar_afirmaciones_de_voces(uuid)
  to service_role;

-- Topic counts leave out a claim whose voice has no author yet, like the engine and the backing (they join autores).
-- Same body as 20261106000100, plus `autor_id is not null` in the join and in the evidence subquery.
create or replace view public.temas_resumen with (security_invoker = true) as
select
  t.id, t.nombre, t.descripcion, t.categoria_id, t.alias, t.creado_en, t.actualizado_en,
  coalesce(r.afirmaciones, 0) as afirmaciones,
  coalesce(r.autores, 0) as autores,
  coalesce(r.evidencia, '{}'::jsonb) as evidencia,
  coalesce(r.cubierto_por_coni, false) as cubierto_por_coni,
  r.ultima_afirmacion
from public.temas t
left join lateral (
  select
    count(*)::int as afirmaciones,
    count(distinct x.autor_id)::int as autores,
    (select jsonb_object_agg(e.evidencia, e.n)
     from (
       select a2.evidencia, count(*)::int as n
       from public.afirmaciones a2
       join public.materiales m2 on m2.id = a2.material_id
       where a2.tema_id = t.id and not a2.excluida and m2.borrar_desde is null and a2.autor_id is not null
       group by a2.evidencia
     ) e) as evidencia,
    bool_or(x.rol = 'voz_propia') as cubierto_por_coni,
    max(x.creada_en) as ultima_afirmacion
  from (
    select a.autor_id, a.creada_en, m.rol
    from public.afirmaciones a
    join public.materiales m on m.id = a.material_id
    where a.tema_id = t.id and not a.excluida and m.borrar_desde is null and a.autor_id is not null
  ) x
) r on true
where t.fusionado_en is null;

-- The hooks library leaves out a claim without author. Same body as 20261128000200, plus `a.autor_id is not null`.
create or replace view public.biblioteca_de_ganchos with (security_invoker = true) as
select
  a.id as afirmacion_id,
  coalesce(g.frase_exacta, a.gancho) as frase_exacta,
  g.frase_sin_gancho,
  coalesce(g.tipo, 'sin_clasificar') as tipo,
  g.certeza,
  g.id is not null as clasificado,
  coalesce(g.creada_en, a.creada_en) as creado_en,
  a.material_id,
  m.titulo as material_titulo,
  a.ubicacion,
  au.id as autor_id,
  au.nombre as autor_nombre,
  a.tema_id,
  t.nombre as tema_nombre,
  coalesce(
    (select jsonb_agg(
              jsonb_build_object('red', tp.red, 'pilar_id', tp.pilar_id, 'nombre', coalesce(c.nombre_corto, c.nombre),
                                 'provisorio', false)
              order by tp.red, (tp.fuerza = 'alta') desc, c.orden)
       from public.tema_pilares tp
       join public.categorias c on c.id = tp.pilar_id
      where tp.tema_id = a.tema_id and not tp.es_capa and c.activa),
    (select jsonb_agg(
              jsonb_build_object('red', pp.red, 'pilar_id', pp.pilar_id, 'nombre', pp.nombre, 'provisorio', true)
              order by pp.red, pp.principal desc, pp.orden)
       from public.pilares_provisorios pp
      where pp.afirmacion_id = a.id),
    '[]'::jsonb
  ) as pilares,
  exists (select 1 from public.ganchos_favoritos f where f.afirmacion_id = a.id) as favorito
from public.afirmaciones a
join public.materiales_visibles m on m.id = a.material_id
left join public.autores_visibles au on au.id = a.autor_id
left join public.ganchos g on g.afirmacion_id = a.id
left join public.temas t on t.id = a.tema_id
where not a.excluida
  and a.autor_id is not null
  and (g.id is not null or nullif(btrim(a.gancho), '') is not null);

revoke all on public.biblioteca_de_ganchos from anon, authenticated;
grant select on public.biblioteca_de_ganchos to authenticated;

-- «Qué comparten» counts only claims with an author. Same body as 20261208000200, plus `f.autor_id is not null`.
create or replace function public.taller_comun(p_temas uuid[])
returns jsonb
language sql stable set search_path = '' as $$
  with pedidos as (
    select distinct on (coalesce(t.fusionado_en, t.id)) coalesce(t.fusionado_en, t.id) as id, p.orden
      from unnest(p_temas) with ordinality as p (id, orden)
      join public.temas t on t.id = p.id
     order by coalesce(t.fusionado_en, t.id), p.orden
  ),
  elegidos as (
    select t.id, t.nombre, pedidos.orden from pedidos join public.temas t on t.id = pedidos.id
  ),
  candidatas as (
    select f.id, f.tema_id, f.autor_id, f.evidencia
      from public.afirmaciones f
     where f.tema_id in (select id from elegidos) and not f.excluida and f.autor_id is not null
  )
  select jsonb_build_object(
    'temas', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nombre', nombre) order by orden) from elegidos), '[]'),
    'pilares', coalesce((
      select jsonb_agg(jsonb_build_object(
               'temaId', tp.tema_id, 'slug', c.slug, 'nombre', c.nombre, 'red', tp.red, 'fuerza', tp.fuerza
             ) order by e.orden, c.orden)
        from public.tema_pilares tp
        join elegidos e on e.id = tp.tema_id
        join public.categorias c on c.id = tp.pilar_id
       where not tp.es_capa and c.activa
    ), '[]'),
    'autoresEnComun', coalesce((
      select jsonb_agg(jsonb_build_object('nombre', a.nombre) order by a.nombre)
        from public.autores a
       where (select count(distinct x.tema_id) from candidatas x where x.autor_id = a.id) >= 2
    ), '[]'),
    'afirmaciones', jsonb_build_object(
      'total', (select count(*) from candidatas),
      'fuertes', (select count(*) from candidatas where evidencia in ('estudio', 'guia_consenso', 'clinica')),
      'autores', (select count(distinct autor_id) from candidatas)
    )
  )
$$;
