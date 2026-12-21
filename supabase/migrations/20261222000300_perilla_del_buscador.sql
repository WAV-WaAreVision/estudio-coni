-- Change 1-B (#28), decision 1: the «Cerca ↔ Explorar» slider lives in Coni's account, and each search logs the step
-- it ran with and the block of each result. Coni reads ajustes through «coni y wav leen ajustes».
-- numeric(3, 2) rounds before the check runs (0.749 is stored as 0.75), so cambiar_perilla_del_buscador validates the
-- raw value first and refuses anything that is not exactly a step.
alter table public.ajustes
  add column perilla_del_buscador numeric(3, 2) not null default 0.5
    constraint perilla_del_buscador_en_pasos check (perilla_del_buscador in (0, 0.25, 0.5, 0.75, 1));

create function public.cambiar_perilla_del_buscador(p_valor numeric) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.es_coni() then
    raise exception using errcode = '42501', message = 'solo_coni';
  end if;
  if p_valor is null or p_valor not in (0, 0.25, 0.5, 0.75, 1) then
    raise exception using errcode = '22023', message = 'perilla_invalida';
  end if;
  update public.ajustes set perilla_del_buscador = p_valor where id;
end $$;
revoke execute on function public.cambiar_perilla_del_buscador(numeric) from public, anon;
grant execute on function public.cambiar_perilla_del_buscador(numeric) to authenticated;

-- Null for the searches logged before 1-B.
alter table public.busquedas
  add column perilla numeric(3, 2) constraint perilla_en_pasos check (perilla in (0, 0.25, 0.5, 0.75, 1));

-- Deviation 16: a search the slider ran again is told apart from a phrase she sent, so 1c does not count it twice.
alter table public.busquedas
  add column origen text not null default 'frase' constraint origen_valido check (origen in ('frase', 'perilla'));

-- A claim sits in one block per search (deviation 3), so busqueda_eventos keeps its key (busqueda_id, afirmacion_id).
alter table public.busqueda_resultados
  add column bloque text not null default 'cercano' constraint bloque_valido check (bloque in ('cercano', 'conexion')),
  add column camino jsonb,
  alter column via drop not null,
  alter column puesto_sin_reranker drop not null,
  add constraint resultado_segun_bloque check (
    (bloque = 'cercano' and via is not null and puesto_sin_reranker is not null and camino is null)
    -- «camino is not null» first: a check that evaluates to null passes, and jsonb_typeof(null) is null.
    or (bloque = 'conexion' and via is null and puesto_sin_reranker is null
        and camino is not null and jsonb_typeof(camino) = 'object')
  );
