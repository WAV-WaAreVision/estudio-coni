-- Change 7a: the claims extracted before 6a get their marks and hook from the free text they already carry
-- (spec 2026-11-28-traducir-etiquetas-7a-design.md). Two functions for the Trigger tasks; no table, no row changes.

-- FUNCTIONS. All `create or replace`: a fix during development re-runs this part alone, never a reset.

-- One old claim's translated marks and hook, in one transaction, and the claim becomes new. A claim that is gone or
-- already new gets nothing (false), so a second run never duplicates. Anything invalid, checked like
-- corregir_etiqueta does and under its error names, rolls the whole claim back. The versions are the vigente ones at
-- the time of the write. A JSON null hook is no hook.
create or replace function public.aplicar_traduccion(p_afirmacion uuid, p_marcas jsonb, p_gancho jsonb)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  a public.afirmaciones;
  m jsonb;
  v_marca text;
  v_red text;
  v_valor text;
  v_frase text;
  v_por_que text;
  v_certeza text;
  v_lista text;
  v_version integer;
begin
  select * into a from public.afirmaciones where id = p_afirmacion for no key update;
  if a.id is null or not a.etiquetas_antiguas then
    return false;
  end if;

  for m in select value from jsonb_array_elements(coalesce(p_marcas, '[]'::jsonb)) loop
    v_marca := m->>'marca';
    v_red := m->>'red';
    v_valor := nullif(btrim(m->>'valor'), '');
    v_frase := nullif(btrim(m->>'frase'), '');
    v_por_que := nullif(btrim(m->>'por_que'), '');
    v_certeza := m->>'certeza';
    if v_marca is null or v_marca not in ('problema', 'solucion', 'emocion', 'publico', 'dato', 'caso') then
      raise exception using errcode = '22023', message = 'campo_desconocido';
    end if;
    if v_red is null or v_red not in ('linkedin', 'instagram', 'todas')
       or (v_marca in ('dato', 'caso')) <> (v_red = 'todas') then
      raise exception using errcode = '22023', message = 'red_invalida';
    end if;
    if v_certeza is null or v_certeza not in ('alta', 'media', 'baja') then
      raise exception using errcode = '22023', message = 'certeza_invalida';
    end if;
    v_lista := public.etiqueta_lista_de_campo(v_marca);
    if v_lista is null then
      -- dato and caso have no list: a blank short label falls back to the phrase, as in corregir_etiqueta.
      v_valor := coalesce(v_valor, v_frase);
      if v_valor is null then
        raise exception using errcode = '22023', message = 'falta_frase';
      end if;
      v_version := null;
    else
      v_version := public.etiqueta_version_vigente(v_lista, v_red);
      -- otro and otra are the fallbacks the normalization writes: retiring them from a list must not block aplicar.
      if v_valor is null or not (
        public.etiqueta_en_lista(v_version, v_valor)
        or (v_valor = 'otro' and v_lista in ('dolor', 'publico'))
        or (v_valor = 'otra' and v_lista = 'emocion')
      ) then
        raise exception using errcode = '22023', message = 'valor_fuera_de_lista';
      end if;
    end if;
    if v_valor in ('otro', 'otra') and v_por_que is null then
      raise exception using errcode = '22023', message = 'falta_por_que';
    end if;
    insert into public.afirmacion_marcas (afirmacion_id, marca, red, valor, frase, certeza, por_que, version_id, origen)
    values (a.id, v_marca, v_red, v_valor, v_frase, v_certeza, v_por_que, v_version, 'traduccion');
  end loop;

  if p_gancho is not null and jsonb_typeof(p_gancho) <> 'null' then
    if jsonb_typeof(p_gancho) <> 'object' then
      raise exception using errcode = '22023', message = 'gancho_invalido';
    end if;
    if nullif(btrim(p_gancho->>'frase_exacta'), '') is null
       or nullif(btrim(p_gancho->>'frase_sin_gancho'), '') is null then
      raise exception using errcode = '22023', message = 'falta_frase';
    end if;
    v_certeza := p_gancho->>'certeza';
    if v_certeza is null or v_certeza not in ('alta', 'media', 'baja') then
      raise exception using errcode = '22023', message = 'certeza_invalida';
    end if;
    v_version := public.etiqueta_version_vigente('gancho', 'todas');
    v_valor := p_gancho->>'tipo';
    if v_valor is null or not (v_valor = 'ninguno' or public.etiqueta_en_lista(v_version, v_valor)) then
      raise exception using errcode = '22023', message = 'valor_fuera_de_lista';
    end if;
    insert into public.ganchos (afirmacion_id, frase_exacta, frase_sin_gancho, tipo, certeza, version_id, origen)
    values (
      a.id, p_gancho->>'frase_exacta', p_gancho->>'frase_sin_gancho', v_valor, v_certeza, v_version, 'traduccion'
    );
  end if;

  update public.afirmaciones set etiquetas_antiguas = false where id = a.id;
  return true;
end
$$;

-- Undoes the translation written since p_desde on every claim with no sign of Coni since then: no row of hers in the
-- log, no mark or hook of hers. Batch items of a deleted mark keep their row with a null mark id (6c-2: done).
create or replace function public.revertir_traduccion(p_desde timestamptz)
returns table (revertidas integer, omitidas integer)
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_revertidas integer := 0;
  v_omitidas integer := 0;
begin
  if p_desde is null then
    raise exception using errcode = '22023', message = 'falta_desde';
  end if;
  for v_id in
    select x.afirmacion_id from (
      select mk.afirmacion_id from public.afirmacion_marcas mk where mk.origen = 'traduccion' and mk.creada_en >= p_desde
      union
      select g.afirmacion_id from public.ganchos g where g.origen = 'traduccion' and g.creada_en >= p_desde
    ) x
  loop
    perform 1 from public.afirmaciones f where f.id = v_id for no key update;
    if exists (
         select 1 from public.correcciones_de_etiqueta c where c.afirmacion_id = v_id and c.creada_en >= p_desde
       )
       or exists (select 1 from public.afirmacion_marcas mk where mk.afirmacion_id = v_id and mk.origen = 'coni')
       or exists (select 1 from public.ganchos g where g.afirmacion_id = v_id and g.origen = 'coni') then
      v_omitidas := v_omitidas + 1;
      continue;
    end if;
    delete from public.afirmacion_marcas mk where mk.afirmacion_id = v_id and mk.origen = 'traduccion';
    delete from public.ganchos g where g.afirmacion_id = v_id and g.origen = 'traduccion';
    update public.afirmaciones f set etiquetas_antiguas = true where f.id = v_id;
    v_revertidas := v_revertidas + 1;
  end loop;
  return query select v_revertidas, v_omitidas;
end
$$;

-- Only the Trigger tasks (service_role) translate or revert; no session can.
revoke execute on function
  public.aplicar_traduccion(uuid, jsonb, jsonb),
  public.revertir_traduccion(timestamptz)
from public, anon, authenticated;
grant execute on function
  public.aplicar_traduccion(uuid, jsonb, jsonb),
  public.revertir_traduccion(timestamptz)
to service_role;
