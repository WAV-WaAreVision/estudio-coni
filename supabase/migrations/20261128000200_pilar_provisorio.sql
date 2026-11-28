-- Change 6c-4: a claim without topic shows the pillars of its nearest topic, marked provisional, until it enters a
-- topic. Adds columns, triggers and a view, and replaces the 6b view; changes no existing row (maintenance fills the
-- new columns on its first run).

-- The nearest topic, not its pillars: pillars are per network (tema_pilares) and are read through it, so a change to
-- that topic's pillars reaches the provisional ones at once. A plain uuid, no foreign key: a second relationship
-- between afirmaciones and temas would make every existing `temas ( ... )` embed ambiguous in PostgREST (here and in
-- conidolly-ingesta, which shares the database) between this migration and the app deploy. The trigger on temas
-- below does what «on delete set null» would.
alter table public.afirmaciones
  add column tema_provisorio_id uuid,
  add column parecido_provisorio double precision,
  add constraint provisorio_completo check ((tema_provisorio_id is null) = (parecido_provisorio is null)),
  add constraint provisorio_solo_sin_tema check (tema_id is null or tema_provisorio_id is null);

-- Deleting or merging a topic looks its provisional claims up through this index.
create index afirmaciones_tema_provisorio on public.afirmaciones (tema_provisorio_id)
  where tema_provisorio_id is not null;

-- Entering a topic drops the provisional one, and a null id takes its score with it.
create function public.soltar_tema_provisorio() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.tema_id is not null or new.tema_provisorio_id is null then
    new.tema_provisorio_id := null;
    new.parecido_provisorio := null;
  end if;
  return new;
end $$;
revoke execute on function public.soltar_tema_provisorio() from public, anon, authenticated;
create trigger soltar_tema_provisorio before update on public.afirmaciones
  for each row execute function public.soltar_tema_provisorio();

-- A deleted or merged topic stops being anyone's provisional topic; maintenance finds the next nearest one. Security
-- definer so whoever deletes or merges the topic clears every claim, whatever afirmaciones' policies let them update.
create function public.soltar_provisorios_del_tema() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.afirmaciones
     set tema_provisorio_id = null, parecido_provisorio = null
   where tema_provisorio_id = old.id;
  return null;
end $$;
revoke execute on function public.soltar_provisorios_del_tema() from public, anon, authenticated;
create trigger soltar_provisorios_al_borrar after delete on public.temas
  for each row execute function public.soltar_provisorios_del_tema();
create trigger soltar_provisorios_al_fusionar after update of fusionado_en on public.temas
  for each row when (old.fusionado_en is null and new.fusionado_en is not null)
  execute function public.soltar_provisorios_del_tema();

-- Coni's 0.5, beside the other thresholds. aplicar_prueba_de_modelo inserts named columns, so a new model's calibration
-- takes 0.5 again (not translated; to revisit when switching models). The nearest topic may have no active non-layer
-- pillar: the claim then shows none and its hook stays «Sin red» (accepted: the spec says «tema más parecido»).
alter table public.calibraciones_de_parecido
  add column pilar_provisorio numeric not null default 0.5 check (pilar_provisorio between 0 and 1);

-- The maintenance step, in one statement: every live claim with a vector and no topic takes its nearest active topic
-- from p_umbral, or none. Only rows whose value changed are written, and the update rechecks `tema_id is null`, so a
-- claim that entered a topic meanwhile keeps no provisional one. The score is the float8 tema_mas_cercano returns,
-- stored as is, so an unchanged claim compares equal. Security definer so the step does not depend on afirmaciones'
-- policies; only the service role (the Trigger job) runs it.
create function public.asignar_temas_provisorios(p_umbral numeric) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_revisadas integer;
  v_con_provisorio integer;
  v_cambiadas integer;
begin
  with nuevos as (
    select a.id, c.tema_id, c.similitud
      from public.afirmaciones a
      left join lateral public.tema_mas_cercano(a.vector, p_umbral::float) c on true
     where a.tema_id is null and not a.excluida and a.vector is not null
  ), escritas as (
    update public.afirmaciones a
       set tema_provisorio_id = n.tema_id, parecido_provisorio = n.similitud
      from nuevos n
     where n.id = a.id
       and a.tema_id is null
       and (a.tema_provisorio_id, a.parecido_provisorio) is distinct from (n.tema_id, n.similitud)
    returning a.id
  )
  select count(*), count(n.tema_id), (select count(*) from escritas)
    into v_revisadas, v_con_provisorio, v_cambiadas
    from nuevos n;
  return jsonb_build_object('revisadas', v_revisadas, 'con_provisorio', v_con_provisorio, 'cambiadas', v_cambiadas);
end $$;
revoke execute on function public.asignar_temas_provisorios(numeric) from public, anon, authenticated;
grant execute on function public.asignar_temas_provisorios(numeric) to service_role;

-- One row per claim, network and pillar of its nearest topic: only a live claim without topic, only an active topic
-- (merging clears it; this filter is a second guard), layers and retired pillars out, names as 6b gives them.
create view public.pilares_provisorios with (security_invoker = true) as
select
  a.id as afirmacion_id,
  tp.red,
  tp.pilar_id,
  coalesce(c.nombre_corto, c.nombre) as nombre,
  tp.fuerza = 'alta' as principal,
  c.orden,
  a.parecido_provisorio as parecido
from public.afirmaciones a
join public.temas t on t.id = a.tema_provisorio_id and t.fusionado_en is null
join public.tema_pilares tp on tp.tema_id = t.id and not tp.es_capa
join public.categorias c on c.id = tp.pilar_id and c.activa
where a.tema_id is null and not a.excluida;

revoke all on public.pilares_provisorios from anon, authenticated;
grant select on public.pilares_provisorios to authenticated;

-- The 6b view with one change: without real pillars (no topic), `pilares` takes the provisional ones. Every element
-- says which it is. Same columns, same order.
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
  and (g.id is not null or nullif(btrim(a.gancho), '') is not null);

revoke all on public.biblioteca_de_ganchos from anon, authenticated;
grant select on public.biblioteca_de_ganchos to authenticated;
