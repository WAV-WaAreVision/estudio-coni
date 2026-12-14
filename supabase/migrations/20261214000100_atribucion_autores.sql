-- Change 5e, names confirmed by list: revertir_atribucion used to delete any person author of a recorded material's
-- voices created after the record, which also caught an author Coni made by hand in between. Now 5e records the
-- authors it creates itself, and only those are ever deleted, once nothing uses them.
create table public.atribucion_autores (
  autor_id uuid primary key references public.autores (id) on delete cascade,
  material_id uuid not null references public.materiales (id) on delete cascade,
  creado_en timestamptz not null default now()
);
create index atribucion_autores_material on public.atribucion_autores (material_id);

alter table public.atribucion_autores enable row level security;
revoke all on public.atribucion_autores from anon, authenticated;
grant select on public.atribucion_autores to authenticated;
create policy "wav lee atribucion_autores" on public.atribucion_autores for select to authenticated
  using (public.es_mantenedor());

-- What is already applied keeps the old rule once, so its revert deletes what it deleted before this migration.
insert into public.atribucion_autores (autor_id, material_id)
select distinct on (v.autor_id) v.autor_id, v.material_id
from public.voces v
join public.autores au on au.id = v.autor_id
join (select material_id, min(creada_en) as desde from public.atribuciones group by material_id) a
  on a.material_id = v.material_id
where au.tipo = 'persona' and au.creado_en >= a.desde
order by v.autor_id, v.material_id
on conflict (autor_id) do nothing;

-- The author guardar_voces would take for a name: a visible one by name or alias (the exact name first, then the
-- oldest), else, as `borrado`, the one marked for deletion that holds the name and would leave the voice proposed.
create function public.autor_de_nombre(p_nombre text)
returns table (id uuid, nombre text, tipo text, borrado boolean)
language sql stable security definer set search_path = '' as $$
  with n as (select public.unaccent_inmutable(lower(btrim(p_nombre))) as normalizado)
  (select a.id, a.nombre, a.tipo, false from public.autores a, n
   where a.borrar_desde is null
     and (a.nombre_normalizado = n.normalizado
          or exists (select 1 from unnest(a.alias) al where public.unaccent_inmutable(lower(btrim(al))) = n.normalizado))
   order by a.nombre_normalizado = n.normalizado desc, a.creado_en, a.id
   limit 1)
  union all
  (select a.id, a.nombre, a.tipo, true from public.autores a, n
   where a.borrar_desde is not null and a.nombre_normalizado = n.normalizado
     and not exists (
       select 1 from public.autores b
       where b.borrar_desde is null
         and (b.nombre_normalizado = n.normalizado
              or exists (select 1 from unnest(b.alias) al where public.unaccent_inmutable(lower(btrim(al))) = n.normalizado)))
   limit 1)
$$;

-- guardar_voces for aplicar_atribucion: an author created in this very transaction (its creado_en is this
-- transaction's now()) is one 5e brought, and is recorded; an author that already existed, even one made by hand a
-- second earlier, is not.
create function public.guardar_voces_de_atribucion(p_material uuid, p_voces jsonb)
returns table (etiqueta text, voz_id uuid, autor_id uuid, rol text, estado text, de_coni boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not exists (select 1 from public.atribuciones a where a.material_id = p_material) then
    raise exception using errcode = '55000', message = 'material_sin_atribucion';
  end if;
  return query select * from public.guardar_voces(p_material, p_voces);
  insert into public.atribucion_autores (autor_id, material_id)
  select distinct v.autor_id, p_material
  from public.voces v join public.autores au on au.id = v.autor_id
  where v.material_id = p_material and au.tipo = 'persona' and au.creado_en = now()
  on conflict (autor_id) do nothing;
end $$;

-- The authors 5e recorded that nothing uses any more: a name corrected by a later list, or a reverted material.
-- Their records go with them (on delete cascade); a record whose author is still in use stays for a later clean-up.
create function public.borrar_autores_sueltos_de_atribucion() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  borrados integer;
begin
  delete from public.autores au
  using public.atribucion_autores r
  where au.id = r.autor_id and au.tipo = 'persona'
    and not exists (select 1 from public.afirmaciones f where f.autor_id = au.id)
    and not exists (select 1 from public.materiales m where m.autor_id = au.id)
    and not exists (select 1 from public.voces v where v.autor_id = au.id);
  get diagnostics borrados = row_count;
  return borrados;
end $$;

-- Same as 20261213000100, except the authors: only those 5e recorded, through borrar_autores_sueltos_de_atribucion.
create or replace function public.revertir_atribucion(p_materiales uuid[])
returns table (revertidas integer, voces integer, autores integer)
language plpgsql security definer set search_path = '' as $$
declare
  registrados uuid[];
begin
  perform 1 from public.materiales where id = any (p_materiales) order by id for update;
  select coalesce(array_agg(distinct a.material_id), '{}')
  into registrados from public.atribuciones a where a.material_id = any (p_materiales);
  revertidas := 0;
  voces := 0;
  autores := 0;
  if cardinality(registrados) = 0 then
    return next;
    return;
  end if;

  update public.afirmaciones f
  set ubicacion = a.ubicacion_anterior, voz_id = a.voz_anterior, autor_id = a.autor_anterior
  from public.atribuciones a
  where a.afirmacion_id = f.id and a.material_id = any (registrados)
    and (f.ubicacion, f.voz_id, f.autor_id) is distinct from (a.ubicacion_anterior, a.voz_anterior, a.autor_anterior);
  get diagnostics revertidas = row_count;

  delete from public.voces v where v.material_id = any (registrados);
  get diagnostics voces = row_count;

  autores := public.borrar_autores_sueltos_de_atribucion();

  delete from public.atribuciones a where a.material_id = any (registrados);
  return next;
end $$;

revoke execute on function public.autor_de_nombre(text), public.guardar_voces_de_atribucion(uuid, jsonb),
  public.borrar_autores_sueltos_de_atribucion() from public, anon, authenticated;
grant execute on function public.autor_de_nombre(text), public.guardar_voces_de_atribucion(uuid, jsonb),
  public.borrar_autores_sueltos_de_atribucion() to service_role;
