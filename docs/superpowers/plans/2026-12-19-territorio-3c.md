# Change 3c (interest fades, anchors, «¿Te sigue interesando?») Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Coni's ratings lose half their strength every rhythm (1, 3, 6 or 12 months per network) unless she anchors the topic or combines it in the Taller; fading «alto» topics come first in the weekly questions, where she confirms them; the Taller and «Qué subir después» use the current value.

**Architecture:** Everything is computed in Postgres on read, as in 3b: `interes_con_peso(p_red)` returns weight, value, anchor, renewal date and «se apaga» for each live rated topic. Anchors live in `tema_anclas`, the rhythm in two `ajustes` columns, the confirmation is a new rating origin. The weekly batch of 3b gets an item kind `se_apaga`. The app reads weights through `lib/datos/interes-con-peso.ts`; the weekly motor (Trigger) reads them with service_role.

**Tech Stack:** Next 16 App Router, React 19, Supabase (Postgres 17), Vitest (`pnpm test <file>`, `pnpm test:db <file>`), Playwright, Biome, zod 4, pnpm.

Spec: `docs/superpowers/specs/2026-12-19-territorio-3c-design.md`. Read it first. Model of this plan: `docs/superpowers/plans/2026-12-17-territorio-3b.md` and the «Deviations» of `docs/superpowers/specs/2026-12-17-territorio-3b-design.md`.

## Notes for Federico

Places where the spec does not fit the code as it is, and how the plan resolves them:

1. **WAV does not enter Conidolly (cambio 30).** Temas, the topic page, the weekly questions and Ajustes all call `exigirConi` and answer 404 to anyone else. «WAV sees the marks but no controls» has nothing to apply to in the app; the plan keeps every control Coni-only and the database functions refuse WAV (`solo_coni`). WAV can read `tema_anclas` and `interes_con_peso` in the database (RLS «coni y wav leen»), as with every 3a/3b table.
2. **«Written only through `cambiar_ritmo_de_interes`».** Coni's session can update any column of `ajustes` through the existing policy «coni edita ajustes» (a table-level grant; a column-level revoke has no effect over it). The plan adds the RPC with clean errors and a check constraint `in (1, 3, 6, 12)` on each column, so a direct write can never store a bad value. No grant change.
3. **The limit of 10 counts anchors that apply** (live topic and a current rating other than «sin», through `tema_interes_vigente`), not every row of a live topic. Undoing a merge can write «sin» on the winner through the 3a trigger without passing through `calificar_tema`; its anchor then stays but does not apply. Counting only anchors that apply keeps the database and the screen's count (from `interes_con_peso`) equal. `calificar_tema` with «sin» deletes the anchor before its early return, so it also cleans such an orphan the next time she removes the rating.
4. **«Qué subir después»: unrated topics count as 0**, the same as «medio», when ordering by the highest current value. A topic rated only «bajo» goes below the unrated ones. The marks are a snapshot stored in the run's summary (`queSubir.interes`), as the names are; a summary written before 3c reads with no marks.
5. **«Hace N meses» uses 30-day months**, the formula's month, rounded down with a floor of 1. Calendar months would say «hace 0 meses» for a topic that already fades at rhythm 1.
6. **The weekly card says «Lo calificaste alto hace N meses»** from `renovado_en`, which can be a Taller combination rather than a rating. With renewal only by the Taller this is rare (a combination renews the clock, so the topic stops fading); the copy stays as the spec says.
7. **State precedence of a `se_apaga` item:** `no_esta` (merged), `respondida` (a row `confirmacion` or `preguntas` at or after the batch's `creado_en`), `anclada` (an anchor exists: a fading item is never anchored, so any anchor came after the batch), `pendiente` (still fading), else `calificada`.
8. **`preguntas_de_la_semana()` changes its return type** (adds `tipo`, `renovado_en`), so it is dropped and created again. Between `db push` and the Vercel deploy the old app reads it: zod drops the extra columns, and only a week that already has an `anclada` item would fail to parse. The rollout merges right after the push to keep that window short.
9. **Trigger:** only Task 13 touches code that runs in Trigger (`lib/motor/datos.ts`, `lib/motor/puntaje.ts`, `lib/motor/semanal.ts`, run by `trigger/motor-semanal.ts`). The Taller's suggestions (`lib/datos/taller.ts`) run in the app (`lib/taller/panel.ts`), not in `trigger/taller-combinar.ts`. One Trigger deploy, with your OK, after the merge.

## Ground rules (every task)

- Work in a new worktree on branch `feat/territorio-3c` created from `docs/spec-3c` (`git worktree add .worktrees/territorio-3c -b feat/territorio-3c docs/spec-3c`).
- Strict TDD: failing test, run it red, minimal code, run it green, commit. Stage files explicitly (`git add <paths>`), never `git add -A`.
- Local Supabase is shared (API 54421, DB 54422). Apply migrations with `supabase migration up`; then `pnpm db:types`. Never `supabase db reset`. Never edit a migration once applied: each migration task owns a new file.
- `pnpm test:db` one file at a time.
- Never `biome --unsafe`. After touching a client file, check line 1 is still `"use client"`.
- Copy: Spanish of Chile, «tú», no em dashes (`rg -n '[–—]' <files>` must print nothing).
- Desktop screens use the width: check 768, 1024 and 1280 (Task 15 and Task 16).
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## File map

| File | Responsibility |
|---|---|
| `supabase/migrations/20261219000100_anclas_y_ritmo.sql` | rhythm columns and RPC, `ritmos_de_interes`, `tema_anclas`, `anclar_tema`, `soltar_tema`, origin `confirmacion`, `confirmar_interes`, `calificar_tema` (sin drops the anchor), `base_de_adivinanza` |
| `supabase/migrations/20261219000150_interes_con_peso.sql` | `interes_con_peso` |
| `supabase/migrations/20261219000200_preguntas_se_apagan.sql` | `tipo` of a batch item, `llenar_lote_de_preguntas`, `preguntas_de_la_semana` |
| `lib/dominio/interes-con-peso.ts` | types, rhythms, copy of months, marks, limit |
| `lib/datos/interes-con-peso.ts` | read `interes_con_peso` |
| `lib/acciones/interes.ts` | anchor, release, confirm, rhythm |
| `app/(app)/biblioteca/acciones.ts`, `app/(app)/ajustes/acciones.ts` | server actions |
| `lib/datos/taller.ts` | Taller uses `valor` |
| `app/(app)/biblioteca/temas/marca-de-peso.tsx` | «Anclado» / «Se apaga» mark |
| `app/(app)/biblioteca/temas/ancla-del-tema.tsx` | «Anclar», «Soltar», the limit, «Se está apagando…» |
| `app/(app)/biblioteca/temas/*.tsx`, `[id]/*.tsx` | wiring in Temas, panel, card, table, topic page |
| `lib/dominio/biblioteca/preguntas-de-interes.ts`, `lib/datos/preguntas-de-interes.ts` | item kind, `anclada`, `renovadoEn` |
| `app/(app)/biblioteca/temas/preguntas/foco-de-respuesta.ts` | focus after answering, shared by both cards |
| `app/(app)/biblioteca/temas/preguntas/tarjeta-que-se-apaga.tsx` | the `se_apaga` card |
| `app/(app)/ajustes/tu-interes.tsx`, `app/(app)/ajustes/page.tsx` | «Tu interés» |
| `lib/motor/datos.ts`, `lib/motor/puntaje.ts`, `lib/motor/semanal.ts` | **Trigger:** read weights, order and mark «Qué subir después» |
| `lib/dominio/biblioteca/semana.ts`, `lib/datos/semana.ts`, `app/(app)/biblioteca/semana/vista-de-semana.tsx` | read and show the marks |
| `tests/e2e/se-apaga-escena.ts`, `biblioteca-se-apaga.spec.ts`, `biblioteca-anclas.escritorio.ts`, `ajustes.spec.ts` | end to end |

---

### Task 1: Rhythm, anchors, confirmation (migration 1)

**Files:**
- Create: `supabase/migrations/20261219000100_anclas_y_ritmo.sql`
- Test: `tests/integration/anclas-y-ritmo.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import type pg from "pg"
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest"
import {
  asumir,
  como,
  comoConi,
  comoMantenedor,
  comoOtra,
  comoPostgres,
  comoServicio,
  fallaCon,
  pool,
} from "./db"
import { limpiarFusiones, tema, vec } from "./fusiones-comun"

afterAll(() => pool.end())
beforeEach(limpiarFusiones)
afterEach(limpiarFusiones)

const calificar = (c: pg.PoolClient, temaId: string, red: string, nivel: string) =>
  c.query("select public.calificar_tema($1, $2, $3)", [temaId, red, nivel])
const anclar = (c: pg.PoolClient, temaId: string, red = "linkedin") =>
  c.query("select public.anclar_tema($1, $2)", [temaId, red])

/** The anchors of `red`, read as postgres; the session goes back to Coni. */
async function anclas(c: pg.PoolClient, red = "linkedin"): Promise<string[]> {
  await asumir(c, comoPostgres)
  const { rows } = await c.query<{ tema_id: string }>(
    "select tema_id from public.tema_anclas where red = $1 order by tema_id",
    [red],
  )
  await asumir(c, comoConi)
  return rows.map((r) => r.tema_id)
}

async function filas(c: pg.PoolClient, temaId: string) {
  await asumir(c, comoPostgres)
  const { rows } = await c.query<{ nivel: string; origen: string; nivel_adivinado: string | null }>(
    "select nivel, origen, nivel_adivinado from public.tema_calificaciones where tema_id = $1 and red = 'linkedin' order by creada_en, id",
    [temaId],
  )
  await asumir(c, comoConi)
  return rows
}

describe("ritmo de interés", () => {
  it("starts at 3 months per network and Coni changes one network at a time", async () => {
    await como(comoConi, async (c) => {
      const antes = await c.query("select red, meses from public.ritmos_de_interes() order by red")
      expect(antes.rows).toEqual([
        { red: "instagram", meses: 3 },
        { red: "linkedin", meses: 3 },
      ])
      await c.query("select public.cambiar_ritmo_de_interes('instagram', 6::smallint)")
      const despues = await c.query("select red, meses from public.ritmos_de_interes() order by red")
      expect(despues.rows).toEqual([
        { red: "instagram", meses: 6 },
        { red: "linkedin", meses: 3 },
      ])
    })
  })

  it("refuses another rhythm, another network and anyone but Coni", async () => {
    await como(comoConi, async (c) => {
      expect((await fallaCon(c, "select public.cambiar_ritmo_de_interes('linkedin', 2::smallint)")).message).toBe(
        "ritmo_invalido",
      )
      expect((await fallaCon(c, "select public.cambiar_ritmo_de_interes('tiktok', 3::smallint)")).message).toBe(
        "red_invalida",
      )
    })
    await como(comoMantenedor, async (c) => {
      const error = await fallaCon(c, "select public.cambiar_ritmo_de_interes('linkedin', 6::smallint)")
      expect([error.code, error.message]).toEqual(["42501", "solo_coni"])
    })
  })

  it("gives the rhythms to Coni, WAV and the service, and nothing to another account", async () => {
    for (const [sesion, n] of [
      [comoConi, 2],
      [comoMantenedor, 2],
      [comoServicio, 2],
      [comoOtra, 0],
    ] as const) {
      await como(sesion, async (c) => {
        expect((await c.query("select * from public.ritmos_de_interes()")).rows).toHaveLength(n)
      })
    }
  })

  it("keeps a direct write inside 1, 3, 6 and 12", async () => {
    await como(comoPostgres, async (c) => {
      const error = await fallaCon(c, "update public.ajustes set ritmo_interes_linkedin = 2 where id")
      expect(error.code).toBe("23514")
    })
  })
})

describe("anclar_tema y soltar_tema", () => {
  it("anchors a rated topic once and releases it", async () => {
    const t = await tema("T", vec({ 0: 1 }))
    await como(comoConi, async (c) => {
      await calificar(c, t, "linkedin", "alto")
      await anclar(c, t)
      await anclar(c, t)
      expect(await anclas(c)).toEqual([t])
      expect(await anclas(c, "instagram")).toEqual([])
      await c.query("select public.soltar_tema($1, 'linkedin')", [t])
      await c.query("select public.soltar_tema($1, 'linkedin')", [t])
      expect(await anclas(c)).toEqual([])
    })
  })

  it("refuses a topic not rated in that network, a merged one and another network", async () => {
    const t = await tema("T", vec({ 0: 1 }))
    const g = await tema("G", vec({ 1: 1 }))
    await como(comoConi, async (c) => {
      await calificar(c, t, "instagram", "alto")
      const sin = await fallaCon(c, "select public.anclar_tema($1, 'linkedin')", [t])
      expect([sin.code, sin.message]).toEqual(["22023", "sin_calificar"])
      expect((await fallaCon(c, "select public.anclar_tema($1, 'tiktok')", [t])).message).toBe("red_invalida")
      await asumir(c, comoPostgres)
      await c.query("update public.temas set fusionado_en = $1 where id = $2", [g, t])
      await asumir(c, comoConi)
      expect((await fallaCon(c, "select public.anclar_tema($1, 'instagram')", [t])).message).toBe(
        "tema_no_disponible",
      )
    })
  })

  it("refuses anyone but Coni, and nobody writes the table directly", async () => {
    const t = await tema("T", vec({ 0: 1 }))
    await como(comoMantenedor, async (c) => {
      expect((await fallaCon(c, "select public.anclar_tema($1, 'linkedin')", [t])).message).toBe("solo_coni")
      expect((await fallaCon(c, "select public.soltar_tema($1, 'linkedin')", [t])).message).toBe("solo_coni")
    })
    await como(comoConi, async (c) => {
      const error = await fallaCon(c, "insert into public.tema_anclas (tema_id, red) values ($1, 'linkedin')", [t])
      expect(error.code).toBe("42501")
    })
  })

  it("stops at 10 anchors of live topics per network; a merged topic's anchor does not count", async () => {
    const ids: string[] = []
    for (let i = 0; i < 11; i++) ids.push(await tema(`A${i}`, vec({ [i]: 1 })))
    const [primero, , , , , , , , , , once] = ids
    if (!primero || !once) throw new Error("faltan temas")
    await como(comoConi, async (c) => {
      for (const id of ids) await calificar(c, id, "linkedin", "alto")
      for (const id of ids.slice(0, 10)) await anclar(c, id)
      const error = await fallaCon(c, "select public.anclar_tema($1, 'linkedin')", [once])
      expect([error.code, error.message]).toEqual(["22023", "limite_de_anclas"])
      await calificar(c, once, "instagram", "medio")
      await anclar(c, once, "instagram")
      await asumir(c, comoPostgres)
      await c.query("update public.temas set fusionado_en = $1 where id = $2", [once, primero])
      await asumir(c, comoConi)
      await anclar(c, once)
      expect(await anclas(c)).toHaveLength(11)
    })
  })

  it("removing her rating («sin») removes the anchor in that network only", async () => {
    const t = await tema("T", vec({ 0: 1 }))
    await como(comoConi, async (c) => {
      await calificar(c, t, "linkedin", "alto")
      await calificar(c, t, "instagram", "bajo")
      await anclar(c, t, "linkedin")
      await anclar(c, t, "instagram")
      await calificar(c, t, "linkedin", "sin")
      expect(await anclas(c, "linkedin")).toEqual([])
      expect(await anclas(c, "instagram")).toEqual([t])
    })
  })
})

describe("confirmar_interes", () => {
  it("writes «alto» with origin confirmacion only when the current level is «alto»", async () => {
    const t = await tema("T", vec({ 0: 1 }))
    await como(comoConi, async (c) => {
      await calificar(c, t, "linkedin", "medio")
      const error = await fallaCon(c, "select public.confirmar_interes($1, 'linkedin')", [t])
      expect([error.code, error.message]).toEqual(["22023", "no_es_alto"])
      await calificar(c, t, "linkedin", "alto")
      await c.query("select public.confirmar_interes($1, 'linkedin')", [t])
      expect((await filas(c, t)).at(-1)).toEqual({ nivel: "alto", origen: "confirmacion", nivel_adivinado: null })
    })
  })

  it("refuses anyone but Coni and a merged topic", async () => {
    const t = await tema("T", vec({ 0: 1 }))
    const g = await tema("G", vec({ 1: 1 }))
    await como(comoMantenedor, async (c) => {
      expect((await fallaCon(c, "select public.confirmar_interes($1, 'linkedin')", [t])).message).toBe("solo_coni")
    })
    await como(comoConi, async (c) => {
      await calificar(c, t, "linkedin", "alto")
      await asumir(c, comoPostgres)
      await c.query("update public.temas set fusionado_en = $1 where id = $2", [g, t])
      await asumir(c, comoConi)
      expect((await fallaCon(c, "select public.confirmar_interes($1, 'linkedin')", [t])).message).toBe(
        "tema_no_disponible",
      )
    })
  })

  it("accepts every origin in the rewritten check and counts a confirmation in the guess's base", async () => {
    const ts: string[] = []
    for (let i = 0; i < 6; i++) ts.push(await tema(`O${i}`, vec({ [i]: 1 })))
    await como(comoPostgres, async (c) => {
      const origenes = ["temas", "carta", "preguntas", "fusion", "deshacer_fusion", "confirmacion"]
      for (const [i, origen] of origenes.entries()) {
        await c.query(
          "insert into public.tema_calificaciones (tema_id, red, nivel, origen) values ($1, 'linkedin', 'alto', $2)",
          [ts[i], origen],
        )
      }
      expect((await fallaCon(c, "insert into public.tema_calificaciones (tema_id, red, nivel, origen) values ($1, 'linkedin', 'alto', 'otro')", [ts[0]])).code).toBe("23514")
      await asumir(c, comoConi)
      const { rows } = await c.query<{ n: number }>("select public.calificados_para_adivinar('linkedin') as n")
      // fusion is the only one left out of the base (3b decision 2).
      expect(rows[0]?.n).toBe(5)
    })
  })
})
```

- [ ] **Step 2: Run it red**

Run: `pnpm test:db tests/integration/anclas-y-ritmo.test.ts`
Expected: FAIL (`function public.ritmos_de_interes() does not exist`).

- [ ] **Step 3: Write the migration**

`supabase/migrations/20261219000100_anclas_y_ritmo.sql`:

```sql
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
  insert into public.tema_anclas (tema_id, red) values (p_tema, p_red);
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
```

Then `calificar_tema`, the full 3b body from `supabase/migrations/20261218000150_calificar_con_adivinanza.sql` with one addition (marked `-- 3c`) right after the topic lock and before the early return, so «sin» also cleans an anchor that no longer applies:

```sql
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
```

(`create or replace` keeps the 3b grants: execute revoked from public and anon, granted to authenticated.)

And `base_de_adivinanza`, the 3b body from `20261218000100_adivinar_interes.sql` with `'confirmacion'` added to the origins (same signature and return type, so `create or replace` works and keeps its grants):

```sql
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
```

`aciertos_del_mes` is not touched: it counts rows with `nivel_adivinado`, and a confirmation never has one.

- [ ] **Step 4: Apply, regenerate types, run green**

Run: `supabase migration up && pnpm db:types && pnpm test:db tests/integration/anclas-y-ritmo.test.ts`
Expected: PASS. Then the 3a/3b files one at a time: `pnpm test:db tests/integration/tema-calificaciones.test.ts`, `pnpm test:db tests/integration/adivinar-interes.test.ts` (both PASS).

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261219000100_anclas_y_ritmo.sql lib/supabase/database.types.ts tests/integration/anclas-y-ritmo.test.ts
git commit -m "Add the interest rhythm, anchors and confirmation (3c)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Current weight (migration 2)

**Files:**
- Create: `supabase/migrations/20261219000150_interes_con_peso.sql`
- Test: `tests/integration/interes-con-peso.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import type pg from "pg"
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest"
import { asumir, CONI, como, comoConi, comoMantenedor, comoOtra, comoPostgres, comoServicio, pool } from "./db"
import { limpiarFusiones, tema, vec } from "./fusiones-comun"

afterAll(() => pool.end())
beforeEach(limpiarFusiones)
afterEach(limpiarFusiones)

interface Peso {
  tema_id: string
  red: string
  nivel: string
  peso: string
  valor: string
  anclado: boolean
  renovado_en: Date
  se_apaga: boolean
}

/** A rating `dias` days old, written as postgres (calificar_tema stamps the present); back to Coni after. */
async function calificadoHace(
  c: pg.PoolClient,
  temaId: string,
  red: string,
  nivel: string,
  dias: number,
  origen = "temas",
) {
  await asumir(c, comoPostgres)
  await c.query(
    `insert into public.tema_calificaciones (tema_id, red, nivel, origen, creada_en)
     values ($1, $2, $3, $4, now() - make_interval(days => $5::int))`,
    [temaId, red, nivel, origen, dias],
  )
  await asumir(c, comoConi)
}

async function combinadoHace(c: pg.PoolClient, temas: string[], dias: number) {
  await asumir(c, comoPostgres)
  await c.query(
    `insert into public.combinaciones (temas, entrada, creada_por, creada_en)
     values ($1, 'temas', $2, now() - make_interval(days => $3::int))`,
    [temas, CONI, dias],
  )
  await asumir(c, comoConi)
}

const pesos = async (c: pg.PoolClient, red?: string) =>
  (
    await c.query<Peso>(
      red ? "select * from public.interes_con_peso($1)" : "select * from public.interes_con_peso()",
      red ? [red] : [],
    )
  ).rows
const de = (filas: Peso[], temaId: string, red = "linkedin") => {
  const fila = filas.find((f) => f.tema_id === temaId && f.red === red)
  if (!fila) throw new Error(`sin peso para ${temaId} en ${red}`)
  return fila
}

describe("interes_con_peso", () => {
  it("halves the weight every rhythm (3 months by default) and moves «alto» and «bajo» toward neutral", async () => {
    const hoy = await tema("Hoy", vec({ 0: 1 }))
    const uno = await tema("Uno", vec({ 1: 1 }))
    const dos = await tema("Dos", vec({ 2: 1 }))
    await como(comoConi, async (c) => {
      await calificadoHace(c, hoy, "linkedin", "alto", 0)
      await calificadoHace(c, uno, "linkedin", "alto", 90)
      await calificadoHace(c, dos, "linkedin", "bajo", 180)
      const filas = await pesos(c)
      expect([Number(de(filas, hoy).peso), Number(de(filas, hoy).valor)]).toEqual([1, 1])
      expect([Number(de(filas, uno).peso), Number(de(filas, uno).valor)]).toEqual([0.5, 0.5])
      expect([Number(de(filas, dos).peso), Number(de(filas, dos).valor)]).toEqual([0.25, -0.25])
      // Exactly half is not fading yet; «bajo» never fades.
      expect(de(filas, uno).se_apaga).toBe(false)
      expect(de(filas, dos).se_apaga).toBe(false)
    })
  })

  it("marks a fading «alto» below half, and an anchor gives 1 and never fades", async () => {
    const viejo = await tema("Viejo", vec({ 0: 1 }))
    const anclado = await tema("Anclado", vec({ 1: 1 }))
    await como(comoConi, async (c) => {
      await calificadoHace(c, viejo, "linkedin", "alto", 91)
      await calificadoHace(c, anclado, "linkedin", "alto", 400)
      await c.query("select public.anclar_tema($1, 'linkedin')", [anclado])
      const filas = await pesos(c)
      expect(de(filas, viejo).se_apaga).toBe(true)
      expect(de(filas, anclado)).toMatchObject({ peso: "1", valor: "1", anclado: true, se_apaga: false })
    })
  })

  it("follows each network's rhythm", async () => {
    const t = await tema("T", vec({ 0: 1 }))
    await como(comoConi, async (c) => {
      await c.query("select public.cambiar_ritmo_de_interes('linkedin', 1::smallint)")
      await calificadoHace(c, t, "linkedin", "alto", 30)
      await calificadoHace(c, t, "instagram", "alto", 30)
      const filas = await pesos(c)
      expect(Number(de(filas, t, "linkedin").peso)).toBe(0.5)
      expect(Number(de(filas, t, "instagram").peso)).toBeCloseTo(0.7937, 4)
    })
  })

  it("renews both networks when the topic is combined in the Taller", async () => {
    const t = await tema("T", vec({ 0: 1 }))
    const otro = await tema("Otro", vec({ 1: 1 }))
    await como(comoConi, async (c) => {
      await calificadoHace(c, t, "linkedin", "alto", 200)
      await calificadoHace(c, t, "instagram", "alto", 200)
      await combinadoHace(c, [t, otro], 9)
      const filas = await pesos(c)
      for (const red of ["linkedin", "instagram"]) {
        expect(Number(de(filas, t, red).peso)).toBeCloseTo(0.5 ** (9 / 90), 4)
        expect(de(filas, t, red).se_apaga).toBe(false)
      }
    })
  })

  it("resets the clock with any newer row of the topic, a merge's included", async () => {
    const t = await tema("T", vec({ 0: 1 }))
    await como(comoConi, async (c) => {
      await calificadoHace(c, t, "linkedin", "alto", 200)
      await calificadoHace(c, t, "linkedin", "alto", 0, "fusion")
      expect(Number(de(await pesos(c), t).peso)).toBe(1)
    })
  })

  it("leaves out «sin», merged topics and the other network when asked for one", async () => {
    const sin = await tema("Sin", vec({ 0: 1 }))
    const fusionado = await tema("Fusionado", vec({ 1: 1 }))
    const vivo = await tema("Vivo", vec({ 2: 1 }))
    await como(comoConi, async (c) => {
      await calificadoHace(c, sin, "linkedin", "alto", 10)
      await calificadoHace(c, sin, "linkedin", "sin", 5)
      await calificadoHace(c, fusionado, "linkedin", "alto", 10)
      await calificadoHace(c, vivo, "linkedin", "medio", 10)
      await calificadoHace(c, vivo, "instagram", "medio", 10)
      await asumir(c, comoPostgres)
      await c.query("update public.temas set fusionado_en = $1 where id = $2", [vivo, fusionado])
      await asumir(c, comoConi)
      const filas = await pesos(c, "linkedin")
      expect(filas.map((f) => [f.tema_id, f.red, Number(f.valor)])).toEqual([[vivo, "linkedin", 0]])
    })
  })

  it("reads for Coni, WAV and the service (the motor), and gives another account nothing", async () => {
    const t = await tema("T", vec({ 0: 1 }))
    for (const [sesion, n] of [
      [comoConi, 1],
      [comoMantenedor, 1],
      [comoServicio, 1],
      [comoOtra, 0],
    ] as const) {
      await como(comoConi, async (c) => {
        await calificadoHace(c, t, "linkedin", "alto", 1)
        await asumir(c, sesion)
        expect(await pesos(c)).toHaveLength(n)
      })
    }
  })
})
```

- [ ] **Step 2: Run it red**

Run: `pnpm test:db tests/integration/interes-con-peso.test.ts`
Expected: FAIL (`function public.interes_con_peso() does not exist`).

- [ ] **Step 3: Write the migration**

`supabase/migrations/20261219000150_interes_con_peso.sql`:

```sql
-- Change 3c (issue 25): a rating's current strength, computed on read (decision 6, no nightly job).
-- peso = 1 when anchored; else 0.5 ^ (days since renovado_en / (rhythm × 30)). valor = level value × peso.
-- renovado_en = the latest of the topic's latest rating row in that network (any origin: a merge resets the clock) and
-- its latest Taller combination (combinaciones has no network, so it renews both; decision 1).
-- Invoker: Coni and WAV read through RLS, the motor with service_role; ritmos_de_interes gives another account nothing.
create function public.interes_con_peso(p_red text default null)
returns table (
  tema_id uuid,
  red text,
  nivel text,
  peso numeric,
  valor numeric,
  anclado boolean,
  renovado_en timestamptz,
  se_apaga boolean
)
language sql stable set search_path = '' as $$
  with ritmos as materialized (
    select r.red, r.meses from public.ritmos_de_interes() r where p_red is null or r.red = p_red
  ),
  ultimas as materialized (
    select distinct on (c.tema_id, c.red) c.tema_id, c.red, c.nivel, c.creada_en
      from public.tema_calificaciones c
     where p_red is null or c.red = p_red
     order by c.tema_id, c.red, c.creada_en desc, c.id desc
  ),
  vigentes as materialized (
    select u.tema_id, u.red, u.nivel, u.creada_en, k.meses
      from ultimas u
      join ritmos k on k.red = u.red
      join public.temas t on t.id = u.tema_id and t.fusionado_en is null
     where u.nivel <> 'sin'
  ),
  usos as (
    select x.tema_id, max(b.creada_en) as usada_en
      from public.combinaciones b
     cross join lateral unnest(b.temas) as x (tema_id)
     where x.tema_id in (select v.tema_id from vigentes v)
     group by x.tema_id
  ),
  renovados as (
    select v.tema_id, v.red, v.nivel, v.meses,
           greatest(v.creada_en, coalesce(s.usada_en, v.creada_en)) as renovado_en,
           a.tema_id is not null as anclado
      from vigentes v
      left join usos s on s.tema_id = v.tema_id
      left join public.tema_anclas a on a.tema_id = v.tema_id and a.red = v.red
  ),
  pesados as (
    select r.*,
           case when r.anclado then 1::numeric
                -- greatest: a clock a hair ahead never makes a weight above 1.
                else round(power(0.5::numeric,
                       greatest(0, extract(epoch from (now() - r.renovado_en)))::numeric / 86400 / (r.meses * 30)), 4)
           end as peso
      from renovados r
  )
  select p.tema_id, p.red, p.nivel, p.peso,
         p.peso * case p.nivel when 'alto' then 1 when 'medio' then 0 else -1 end,
         p.anclado, p.renovado_en,
         p.nivel = 'alto' and not p.anclado and p.peso < 0.5
    from pesados p
$$;
revoke execute on function public.interes_con_peso(text) from public, anon;
grant execute on function public.interes_con_peso(text) to authenticated, service_role;
```

If `round(...)` gives `1.0000` and the test compares `peso: "1"` for an anchor, that is fine: the anchor branch is `1::numeric` (prints `1`). The non-anchor tests compare with `Number(...)`.

- [ ] **Step 4: Apply, regenerate types, run green**

Run: `supabase migration up && pnpm db:types && pnpm test:db tests/integration/interes-con-peso.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261219000150_interes_con_peso.sql lib/supabase/database.types.ts tests/integration/interes-con-peso.test.ts
git commit -m "Compute each rating's current weight on read (3c)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Fading «alto» in the weekly batch (migration 3)

**Files:**
- Create: `supabase/migrations/20261219000200_preguntas_se_apagan.sql`
- Test: `tests/integration/preguntas-de-interes.test.ts` (add a `describe`)

- [ ] **Step 1: Write the failing tests**

Append to `tests/integration/preguntas-de-interes.test.ts` (it already has `calificar`, `leer`, `escena`, `limpiar`); add `CONI` to its `./db` import:

```ts
interface ItemDe3c {
  posicion: number
  tema_id: string
  red: string
  tipo: string
  estado: string
  renovado_en: Date | null
}
const leer3c = async (c: pg.PoolClient) =>
  (await c.query<ItemDe3c>("select * from public.preguntas_de_la_semana()")).rows

/** A rating `dias` days old, written as postgres; back to Coni after. */
async function calificadoHace(c: pg.PoolClient, temaId: string, red: string, nivel: string, dias: number) {
  await asumir(c, comoPostgres)
  await c.query(
    `insert into public.tema_calificaciones (tema_id, red, nivel, origen, creada_en)
     values ($1, $2, $3, 'temas', now() - make_interval(days => $4::int))`,
    [temaId, red, nivel, dias],
  )
  await asumir(c, comoConi)
}

describe("se_apaga in the weekly batch (3c)", () => {
  it("asks about fading «alto» topics first, oldest first, then the 3b guesses", async () => {
    await como(comoConi, async (c) => {
      const { cerca, lejos } = await escena(c)
      const viejo = await tema("Viejo", vec({ 200: 1 }))
      const masViejo = await tema("Más viejo", vec({ 300: 1 }))
      await calificadoHace(c, viejo, "linkedin", "alto", 100)
      await calificadoHace(c, masViejo, "linkedin", "alto", 150)
      const items = await leer3c(c)
      expect(items.map((i) => [i.tema_id, i.tipo, i.estado])).toEqual([
        [masViejo, "se_apaga", "pendiente"],
        [viejo, "se_apaga", "pendiente"],
        [cerca, "adivinanza", "pendiente"],
        [lejos, "adivinanza", "pendiente"],
      ])
      expect(items[0]?.renovado_en).toBeInstanceOf(Date)
      expect(items[2]?.renovado_en).toBeNull()
    })
  })

  it("asks in a network with fewer than 10 ratings: the minimum is for guesses only", async () => {
    await como(comoConi, async (c) => {
      const t = await tema("Solo", vec({ 0: 1 }))
      await calificadoHace(c, t, "instagram", "alto", 100)
      expect((await leer3c(c)).map((i) => [i.tema_id, i.red, i.tipo])).toEqual([[t, "instagram", "se_apaga"]])
    })
  })

  it("marks a fading item respondida, anclada, calificada or no_esta", async () => {
    await como(comoConi, async (c) => {
      const ids: string[] = []
      for (let i = 0; i < 5; i++) {
        const id = await tema(`F${i}`, vec({ [i]: 1 }))
        await calificadoHace(c, id, "linkedin", "alto", 100 + i)
        ids.push(id)
      }
      const [confirma, yaNoTanto, ancla, combina, fusiona] = ids
      expect((await leer3c(c)).every((i) => i.estado === "pendiente")).toBe(true)
      await c.query("select public.confirmar_interes($1, 'linkedin')", [confirma])
      await c.query("select public.calificar_tema($1, 'linkedin', 'medio', 'preguntas')", [yaNoTanto])
      await c.query("select public.anclar_tema($1, 'linkedin')", [ancla])
      await asumir(c, comoPostgres)
      await c.query("insert into public.combinaciones (temas, entrada, creada_por) values ($1, 'temas', $2)", [
        [combina, confirma],
        CONI,
      ])
      await c.query("update public.temas set fusionado_en = $1 where id = $2", [confirma, fusiona])
      await asumir(c, comoConi)
      const estados = new Map((await leer3c(c)).map((i) => [i.tema_id, i.estado]))
      expect([confirma, yaNoTanto, ancla, combina, fusiona].map((id) => estados.get(id))).toEqual([
        "respondida",
        "respondida",
        "anclada",
        "calificada",
        "no_esta",
      ])
    })
  })

  it("carries last week's fading item first only while it still fades", async () => {
    await como(comoConi, async (c) => {
      const sigue = await tema("Sigue", vec({ 0: 1 }))
      const renovado = await tema("Renovado", vec({ 1: 1 }))
      const nuevo = await tema("Nuevo", vec({ 2: 1 }))
      await calificadoHace(c, sigue, "linkedin", "alto", 100)
      await calificadoHace(c, renovado, "linkedin", "alto", 100)
      await calificadoHace(c, nuevo, "linkedin", "alto", 300)
      await asumir(c, comoPostgres)
      const { rows } = await c.query<{ id: string }>(
        "insert into public.lotes_de_preguntas (semana) values (date_trunc('week', now() at time zone 'America/Santiago')::date - 7) returning id",
      )
      await c.query(
        `insert into public.lote_de_preguntas_items (lote_id, posicion, tema_id, red, tipo)
         values ($1, 1, $2, 'linkedin', 'se_apaga'), ($1, 2, $3, 'linkedin', 'se_apaga')`,
        [rows[0]?.id, sigue, renovado],
      )
      await asumir(c, comoConi)
      await c.query("select public.confirmar_interes($1, 'linkedin')", [renovado])
      // Carried first, even though «Nuevo» is older.
      expect((await leer3c(c)).map((i) => i.tema_id)).toEqual([sigue, nuevo])
    })
  })

  it("keeps the 3b items as adivinanza", async () => {
    await como(comoConi, async (c) => {
      await escena(c)
      expect((await leer3c(c)).map((i) => i.tipo)).toEqual(["adivinanza", "adivinanza"])
    })
  })
})
```

- [ ] **Step 2: Run it red**

Run: `pnpm test:db tests/integration/preguntas-de-interes.test.ts`
Expected: the new cases FAIL (`column "tipo" does not exist` / no `renovado_en`); the 3b cases PASS.

- [ ] **Step 3: Write the migration**

`supabase/migrations/20261219000200_preguntas_se_apagan.sql`:

```sql
-- Change 3c (issue 25), decision 4: fading «alto» topics go first in 3b's weekly batch, inside its 5 slots.
alter table public.lote_de_preguntas_items
  add column tipo text not null default 'adivinanza' check (tipo in ('adivinanza', 'se_apaga'));

-- Order: last week's items still open (a guess still unrated, a fading topic still fading), then fading «alto» topics,
-- oldest renewal first, then 3b's guesses and new territory. The 10-rating minimum of 3b applies to guesses only.
create or replace function public.llenar_lote_de_preguntas(p_lote uuid, p_semana date) returns void
language sql set search_path = '' as $$
  with apagandose as materialized (
    select w.tema_id, w.red, w.renovado_en from public.interes_con_peso() w where w.se_apaga
  ),
  anteriores as (
    select i.tema_id, i.red, i.tipo, 0 as prioridad, i.posicion::numeric as orden, t.creado_en
      from public.lote_de_preguntas_items i
      join public.lotes_de_preguntas l on l.id = i.lote_id
      join public.temas t on t.id = i.tema_id
     where l.semana = (select max(x.semana) from public.lotes_de_preguntas x where x.semana < p_semana)
       and case i.tipo
             when 'se_apaga' then exists (select 1 from apagandose a where a.tema_id = i.tema_id and a.red = i.red)
             else public.pregunta_pendiente(i.tema_id, i.red)
           end
  ),
  se_apagan as (
    select a.tema_id, a.red, 'se_apaga'::text as tipo, 1 as prioridad,
           extract(epoch from a.renovado_en)::numeric as orden, t.creado_en
      from apagandose a
      join public.temas t on t.id = a.tema_id
  ),
  adivinadas as (
    select a.tema_id, a.red, 'adivinanza'::text as tipo,
           case when a.motivo in ('adivinado', 'sin_adivinar') then 2 else 3 end as prioridad,
           case when a.motivo in ('adivinado', 'sin_adivinar') then abs(a.seguridad - 0.6) else 0 end as orden,
           t.creado_en
      from public.tema_interes_adivinado a
      join public.temas t on t.id = a.tema_id
     where a.motivo in ('adivinado', 'sin_adivinar', 'territorio_nuevo')
  ),
  todas as (
    select distinct on (u.tema_id, u.red) u.tema_id, u.red, u.tipo, u.prioridad, u.orden, u.creado_en
      from (
        select * from anteriores
        union all select * from se_apagan
        union all select * from adivinadas
      ) u
     order by u.tema_id, u.red, u.prioridad
  ),
  elegidas as (
    select * from todas order by prioridad, orden, creado_en, tema_id, red limit 5
  )
  insert into public.lote_de_preguntas_items (lote_id, posicion, tema_id, red, tipo)
  select p_lote, (row_number() over (order by e.prioridad, e.orden, e.creado_en, e.tema_id, e.red))::smallint,
         e.tema_id, e.red, e.tipo
    from elegidas e
$$;

-- The return type grows (tipo, renovado_en): drop and create again, with 3b's grants.
drop function public.preguntas_de_la_semana();
-- estado of an adivinanza: as 3b. Of a se_apaga: no_esta (merged); respondida (a confirmacion or preguntas row since
-- the batch); anclada (anchored: a fading item never is, so it came after); pendiente (still fading); calificada.
create function public.preguntas_de_la_semana()
returns table (posicion smallint, tema_id uuid, red text, tipo text, estado text, renovado_en timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_semana date := date_trunc('week', now() at time zone 'America/Santiago')::date;
  v_lote uuid;
begin
  if not public.es_coni() then
    raise exception using errcode = '42501', message = 'solo_coni';
  end if;
  insert into public.lotes_de_preguntas (semana) values (v_semana)
  on conflict (semana) do nothing
  returning id into v_lote;
  if v_lote is not null then
    perform public.llenar_lote_de_preguntas(v_lote, v_semana);
  end if;

  return query
  with pesos as materialized (select w.tema_id, w.red, w.renovado_en, w.se_apaga from public.interes_con_peso() w)
  select i.posicion, i.tema_id, i.red, i.tipo,
         case
           when t.fusionado_en is not null then 'no_esta'
           when i.tipo = 'adivinanza' then
             case
               when public.pregunta_pendiente(i.tema_id, i.red) then 'pendiente'
               when (public.calificacion_actual(i.tema_id, i.red)).origen = 'preguntas' then 'respondida'
               else 'calificada'
             end
           when exists (
             select 1 from public.tema_calificaciones c
              where c.tema_id = i.tema_id and c.red = i.red
                and c.origen in ('confirmacion', 'preguntas') and c.creada_en >= l.creado_en
           ) then 'respondida'
           when exists (select 1 from public.tema_anclas a where a.tema_id = i.tema_id and a.red = i.red) then 'anclada'
           when coalesce(w.se_apaga, false) then 'pendiente'
           else 'calificada'
         end,
         case when i.tipo = 'se_apaga' then w.renovado_en end
    from public.lote_de_preguntas_items i
    join public.lotes_de_preguntas l on l.id = i.lote_id
    join public.temas t on t.id = i.tema_id
    left join pesos w on w.tema_id = i.tema_id and w.red = i.red
   where l.semana = v_semana
   order by i.posicion;
end
$$;
revoke execute on function public.preguntas_de_la_semana() from public, anon;
grant execute on function public.preguntas_de_la_semana() to authenticated;
```

`llenar_lote_de_preguntas` keeps its 3b revoke (`create or replace`). It runs inside `preguntas_de_la_semana` (definer, owner postgres), so `interes_con_peso` reads every row and `ritmos_de_interes` passes its gate on Coni's claims.

- [ ] **Step 4: Apply, regenerate types, run green**

Run: `supabase migration up && pnpm db:types && pnpm test:db tests/integration/preguntas-de-interes.test.ts`
Expected: PASS (3b and 3c cases).

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261219000200_preguntas_se_apagan.sql lib/supabase/database.types.ts tests/integration/preguntas-de-interes.test.ts
git commit -m "Ask first about fading «alto» topics in the weekly batch (3c)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Domain of the weight

**Files:**
- Create: `lib/dominio/interes-con-peso.ts`
- Test: `tests/unit/interes-con-peso.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest"
import {
  AYUDA_DEL_RITMO,
  anclasEn,
  esRitmoDeInteres,
  haceMeses,
  limiteDeAnclas,
  lineaDeSeApaga,
  marcaDeInteres,
  marcaDePeso,
  mesesDesde,
  nombreDeRitmo,
  type Peso,
  RITMOS_DE_INTERES,
} from "@/lib/dominio/interes-con-peso"

const DIA = 86_400_000
const AHORA = Date.parse("2026-12-19T12:00:00Z")
const hace = (dias: number) => new Date(AHORA - dias * DIA).toISOString()
const peso = (p: Partial<Peso> = {}): Peso => ({
  nivel: "alto",
  peso: 1,
  valor: 1,
  anclado: false,
  renovadoEn: hace(0),
  seApaga: false,
  ...p,
})

describe("months since the renewal", () => {
  it("counts whole 30-day months, rounded down, at least 1", () => {
    expect(mesesDesde(hace(31), AHORA)).toBe(1)
    expect(mesesDesde(hace(100), AHORA)).toBe(3)
    expect(mesesDesde(hace(10), AHORA)).toBe(1)
  })

  it("says «hace 1 mes» in singular and «hace N meses» otherwise", () => {
    expect(haceMeses(1)).toBe("hace 1 mes")
    expect(haceMeses(4)).toBe("hace 4 meses")
    expect(lineaDeSeApaga(hace(125), AHORA)).toBe("Se está apagando: lo calificaste hace 4 meses")
  })
})

describe("rhythms", () => {
  it("offers 1, 3, 6 and 12 months with their names and the help text", () => {
    expect(RITMOS_DE_INTERES.map(nombreDeRitmo)).toEqual(["1 mes", "3 meses", "6 meses", "12 meses"])
    expect(esRitmoDeInteres(6)).toBe(true)
    expect(esRitmoDeInteres(2)).toBe(false)
    expect(AYUDA_DEL_RITMO).toBe(
      "En ese tiempo una calificación pierde la mitad de su fuerza si no la usas. Combinar el tema en el Taller la renueva. Los temas anclados no se apagan.",
    )
  })
})

describe("marks", () => {
  it("shows «Anclado», «Se apaga» or nothing", () => {
    expect(marcaDePeso(peso({ anclado: true }))).toBe("Anclado")
    expect(marcaDePeso(peso({ seApaga: true, peso: 0.4 }))).toBe("Se apaga")
    expect(marcaDePeso(peso())).toBeNull()
    expect(marcaDePeso(null)).toBeNull()
  })

  it("names the strongest interest of a topic to upload and the anchor limit", () => {
    expect(marcaDeInteres({ nivel: "alto", red: "linkedin" })).toBe("Alto en LinkedIn")
    expect(marcaDeInteres({ nivel: "bajo", red: "instagram" })).toBe("Bajo en Instagram")
    expect(limiteDeAnclas("linkedin")).toBe("Ya tienes 10 temas anclados en LinkedIn. Suelta uno para anclar otro.")
  })

  it("counts the anchors of one network", () => {
    const pesos = new Map([
      ["a", { linkedin: peso({ anclado: true }), instagram: peso({ anclado: true }) }],
      ["b", { linkedin: peso({ anclado: true }) }],
      ["c", { linkedin: peso() }],
    ])
    expect(anclasEn(pesos, "linkedin")).toBe(2)
    expect(anclasEn(pesos, "instagram")).toBe(1)
  })
})
```

- [ ] **Step 2: Run it red**

Run: `pnpm test tests/unit/interes-con-peso.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement**

`lib/dominio/interes-con-peso.ts`:

```ts
import { type NivelDeInteres, NOMBRE_DE_NIVEL } from "./interes"
import { NOMBRE_DE_RED, type Red } from "./pilares"

/** Change 3c: a rating's current strength (`interes_con_peso`, migration 20261219000150). */
export interface Peso {
  nivel: NivelDeInteres
  /** 1 when anchored; else half for every rhythm since `renovadoEn`. */
  peso: number
  /** The level's value (alto 1, medio 0, bajo -1) times `peso`: what the Taller and «Qué subir después» use. */
  valor: number
  anclado: boolean
  renovadoEn: string
  seApaga: boolean
}
/** A topic's weights; a network without a current rating is absent. */
export type PesosDeTema = Partial<Record<Red, Peso>>

/** Decision 2: one rhythm per network, in months; 3 until she changes it. */
export const RITMOS_DE_INTERES = [1, 3, 6, 12] as const
export type RitmoDeInteres = (typeof RITMOS_DE_INTERES)[number]
export const RITMO_POR_DEFECTO: RitmoDeInteres = 3
export const esRitmoDeInteres = (valor: unknown): valor is RitmoDeInteres =>
  RITMOS_DE_INTERES.some((ritmo) => ritmo === valor)
export const nombreDeRitmo = (meses: RitmoDeInteres): string => (meses === 1 ? "1 mes" : `${meses} meses`)
export const AYUDA_DEL_RITMO =
  "En ese tiempo una calificación pierde la mitad de su fuerza si no la usas. Combinar el tema en el Taller la renueva. Los temas anclados no se apagan."

/** Decision 3: up to 10 anchors per network. */
export const MAXIMO_DE_ANCLAS = 10

// The formula's month: 30 days. A calendar month would say «hace 0 meses» of a topic that already fades at rhythm 1.
const MS_POR_MES = 30 * 24 * 60 * 60 * 1000

export const mesesDesde = (renovadoEn: string, ahora: number): number =>
  Math.max(1, Math.floor((ahora - Date.parse(renovadoEn)) / MS_POR_MES))

export const haceMeses = (meses: number): string => (meses === 1 ? "hace 1 mes" : `hace ${meses} meses`)

export const lineaDeSeApaga = (renovadoEn: string, ahora: number): string =>
  `Se está apagando: lo calificaste ${haceMeses(mesesDesde(renovadoEn, ahora))}`

export const limiteDeAnclas = (red: Red): string =>
  `Ya tienes ${MAXIMO_DE_ANCLAS} temas anclados en ${NOMBRE_DE_RED[red]}. Suelta uno para anclar otro.`

export const TEXTOS_DE_ANCLA = {
  anclar: "Anclar",
  soltar: "Soltar",
  anclado: "Anclado",
  seApaga: "Se apaga",
  sinCalificar: "Califica el tema antes de anclarlo.",
  noPude: "No pude guardar el cambio. Vuelve a intentarlo.",
  yaNoEsAlto: "Ese tema ya no está en alto. Recarga la página.",
} as const

/** The short mark of the phone card and the desktop table. */
export function marcaDePeso(peso: Peso | null | undefined): string | null {
  if (!peso) return null
  if (peso.anclado) return TEXTOS_DE_ANCLA.anclado
  return peso.seApaga ? TEXTOS_DE_ANCLA.seApaga : null
}

export function anclasEn(pesos: ReadonlyMap<string, PesosDeTema>, red: Red): number {
  let n = 0
  for (const porRed of pesos.values()) if (porRed[red]?.anclado) n += 1
  return n
}

/** «Qué subir después»: «Alto en LinkedIn». */
export const marcaDeInteres = (m: { nivel: NivelDeInteres; red: Red }): string =>
  `${NOMBRE_DE_NIVEL[m.nivel]} en ${NOMBRE_DE_RED[m.red]}`
```

- [ ] **Step 4: Run green**

Run: `pnpm test tests/unit/interes-con-peso.test.ts && pnpm type`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/dominio/interes-con-peso.ts tests/unit/interes-con-peso.test.ts
git commit -m "Add the domain of the interest weight (3c)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Read the weights

**Files:**
- Create: `lib/datos/interes-con-peso.ts`
- Test: `tests/integration/interes-con-peso-datos.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import type { SupabaseClient } from "@supabase/supabase-js"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { leerPesos } from "@/lib/datos/interes-con-peso"
import type { Database } from "@/lib/supabase/database.types"
import { pool } from "./db"
import { limpiarFusiones, tema, vec } from "./fusiones-comun"
import { clienteDeConi } from "./sesion-coni"

let coni: SupabaseClient<Database>
beforeAll(async () => {
  coni = await clienteDeConi()
})
afterAll(() => pool.end())
beforeEach(limpiarFusiones)
afterEach(limpiarFusiones)

// Committed rows: the Supabase client reads through its own connection.
const calificadoHace = (temaId: string, red: string, nivel: string, dias: number) =>
  pool.query(
    `insert into public.tema_calificaciones (tema_id, red, nivel, origen, creada_en)
     values ($1, $2, $3, 'temas', now() - make_interval(days => $4::int))`,
    [temaId, red, nivel, dias],
  )

describe("leerPesos", () => {
  it("maps each live rated topic's weight per network, as numbers", async () => {
    const viejo = await tema("Viejo", vec({ 0: 1 }))
    const anclado = await tema("Anclado", vec({ 1: 1 }))
    await calificadoHace(viejo, "linkedin", "alto", 100)
    await calificadoHace(viejo, "instagram", "bajo", 0)
    await calificadoHace(anclado, "linkedin", "medio", 300)
    await pool.query("insert into public.tema_anclas (tema_id, red) values ($1, 'linkedin')", [anclado])

    const pesos = await leerPesos(coni)
    expect(pesos.get(viejo)?.linkedin).toMatchObject({ nivel: "alto", anclado: false, seApaga: true })
    expect(typeof pesos.get(viejo)?.linkedin?.peso).toBe("number")
    expect(pesos.get(viejo)?.instagram).toMatchObject({ nivel: "bajo", peso: 1, valor: -1 })
    expect(pesos.get(anclado)?.linkedin).toMatchObject({ peso: 1, valor: 0, anclado: true, seApaga: false })
    expect(typeof pesos.get(anclado)?.linkedin?.renovadoEn).toBe("string")
  })

  it("narrows to one network or one topic", async () => {
    const a = await tema("A", vec({ 0: 1 }))
    const b = await tema("B", vec({ 1: 1 }))
    await calificadoHace(a, "linkedin", "alto", 0)
    await calificadoHace(a, "instagram", "alto", 0)
    await calificadoHace(b, "linkedin", "alto", 0)
    const linkedin = await leerPesos(coni, { red: "linkedin" })
    expect(linkedin.get(a)?.instagram).toBeUndefined()
    expect([...(await leerPesos(coni, { tema: a })).keys()]).toEqual([a])
  })
})
```

- [ ] **Step 2: Run it red**

Run: `pnpm test:db tests/integration/interes-con-peso-datos.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement**

`lib/datos/interes-con-peso.ts`:

```ts
import type { SupabaseClient } from "@supabase/supabase-js"
import { z } from "zod"
import { NIVELES_DE_INTERES } from "@/lib/dominio/interes"
import type { PesosDeTema } from "@/lib/dominio/interes-con-peso"
import { REDES, type Red } from "@/lib/dominio/pilares"
import type { Database } from "@/lib/supabase/database.types"
import { leerPorRangos } from "./paginas"

type Db = SupabaseClient<Database>

// numeric may arrive as a string through PostgREST.
const numero = z.union([z.number(), z.string()]).transform(Number)
const Fila = z.object({
  tema_id: z.string(),
  red: z.enum(REDES),
  nivel: z.enum(NIVELES_DE_INTERES),
  peso: numero,
  valor: numero,
  anclado: z.boolean(),
  renovado_en: z.string(),
  se_apaga: z.boolean(),
})

/**
 * Change 3c: each live rated topic's current weight per network (`interes_con_peso`), narrowed to one network or one
 * topic. Callers degrade on failure: Temas without marks, the Taller with bare levels.
 */
export async function leerPesos(db: Db, filtro: { red?: Red; tema?: string } = {}): Promise<Map<string, PesosDeTema>> {
  const filas = await leerPorRangos("el peso del interés", (desde, hasta) => {
    let consulta = db.rpc("interes_con_peso", filtro.red ? { p_red: filtro.red } : {})
    if (filtro.tema) consulta = consulta.eq("tema_id", filtro.tema)
    return consulta.order("tema_id").order("red").range(desde, hasta)
  })
  const pesos = new Map<string, PesosDeTema>()
  for (const cruda of filas) {
    const f = Fila.parse(cruda)
    pesos.set(f.tema_id, {
      ...pesos.get(f.tema_id),
      [f.red]: {
        nivel: f.nivel,
        peso: f.peso,
        valor: f.valor,
        anclado: f.anclado,
        renovadoEn: f.renovado_en,
        seApaga: f.se_apaga,
      },
    })
  }
  return pesos
}
```

If `pnpm type` complains that the reassigned `consulta` changes type after `.eq`, write it as `const base = db.rpc(...); const consulta = filtro.tema ? base.eq("tema_id", filtro.tema) : base`.

- [ ] **Step 4: Run green**

Run: `pnpm test:db tests/integration/interes-con-peso-datos.test.ts && pnpm type`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/datos/interes-con-peso.ts tests/integration/interes-con-peso-datos.test.ts
git commit -m "Read the current interest weights (3c)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Actions: anchor, release, confirm, rhythm

**Files:**
- Modify: `lib/acciones/interes.ts`
- Modify: `app/(app)/biblioteca/acciones.ts` (next to `calificarTemaAccion`, line ~248)
- Modify: `app/(app)/ajustes/acciones.ts`
- Test: `tests/unit/acciones-interes.test.ts` (add cases)

- [ ] **Step 1: Write the failing tests**

Append to `tests/unit/acciones-interes.test.ts` (extend its import from `@/lib/acciones/interes` with `anclarTema, CambioDeRitmo, cambiarRitmo, confirmarInteres, soltarTema, TemaEnRed`):

```ts
type DbFalsa = Parameters<typeof anclarTema>[0]["db"]
const dbQueResponde = (error: { message: string } | null) => {
  const rpc = vi.fn().mockResolvedValue({ error })
  return { rpc, db: { rpc } as unknown as DbFalsa }
}
const EN_LINKEDIN = TemaEnRed.parse({ temaId: ID, red: "linkedin" })

describe("anchors, confirmation and rhythm (3c)", () => {
  it("calls each function with the topic and the network", async () => {
    const { rpc, db } = dbQueResponde(null)
    expect(await anclarTema({ db }, EN_LINKEDIN)).toEqual({ ok: true })
    await soltarTema({ db }, EN_LINKEDIN)
    await confirmarInteres({ db }, EN_LINKEDIN)
    await cambiarRitmo({ db }, CambioDeRitmo.parse({ red: "instagram", meses: 6 }))
    expect(rpc.mock.calls).toEqual([
      ["anclar_tema", { p_tema: ID, p_red: "linkedin" }],
      ["soltar_tema", { p_tema: ID, p_red: "linkedin" }],
      ["confirmar_interes", { p_tema: ID, p_red: "linkedin" }],
      ["cambiar_ritmo_de_interes", { p_red: "instagram", p_meses: 6 }],
    ])
  })

  it.each([
    ["limite_de_anclas", "Ya tienes 10 temas anclados en LinkedIn. Suelta uno para anclar otro."],
    ["sin_calificar", "Califica el tema antes de anclarlo."],
    ["tema_no_disponible", "Ese tema ya no está. Recarga la página."],
  ])("says %s in her words when anchoring", async (codigo, texto) => {
    expect(await anclarTema(dbQueResponde({ message: codigo }), EN_LINKEDIN)).toEqual({ ok: false, error: texto })
  })

  it("says no_es_alto in her words when confirming", async () => {
    expect(await confirmarInteres(dbQueResponde({ message: "no_es_alto" }), EN_LINKEDIN)).toEqual({
      ok: false,
      error: "Ese tema ya no está en alto. Recarga la página.",
    })
  })

  it("accepts only 1, 3, 6 or 12 months", () => {
    expect(CambioDeRitmo.safeParse({ red: "linkedin", meses: 2 }).success).toBe(false)
    expect(CambioDeRitmo.safeParse({ red: "linkedin", meses: 12 }).success).toBe(true)
  })
})
```

Check how `aResultado` returns a `Falla` (open `lib/acciones/resultado.ts`): the expected `{ ok: false, error: texto }` is its shape for a `Falla`; adjust the assertion only if the shape has more fields (use `toMatchObject` then).

- [ ] **Step 2: Run it red**

Run: `pnpm test tests/unit/acciones-interes.test.ts`
Expected: FAIL (`anclarTema` is not exported).

- [ ] **Step 3: Implement**

Add to `lib/acciones/interes.ts` (extend the imports: `limiteDeAnclas, TEXTOS_DE_ANCLA` from `@/lib/dominio/interes-con-peso`):

```ts
export const TemaEnRed = z.object({ temaId: z.uuid(), red: z.enum(REDES) })
export const CambioDeRitmo = z.object({ red: z.enum(REDES), meses: z.literal([1, 3, 6, 12]) })

type TemaEnRedLeido = z.output<typeof TemaEnRed>

/** One of 3c's functions on a topic in a network; the errors Coni can meet are said in her words. */
function sobreTema(nombre: string, funcion: "anclar_tema" | "soltar_tema" | "confirmar_interes") {
  return (deps: { db: Db }, t: TemaEnRedLeido): Promise<Resultado> =>
    aResultado(nombre, async () => {
      const { error } = await deps.db.rpc(funcion, { p_tema: t.temaId, p_red: t.red })
      if (error?.message === "tema_no_disponible") throw new Falla(TEMA_NO_DISPONIBLE)
      if (error?.message === "limite_de_anclas") throw new Falla(limiteDeAnclas(t.red))
      if (error?.message === "sin_calificar") throw new Falla(TEXTOS_DE_ANCLA.sinCalificar)
      if (error?.message === "no_es_alto") throw new Falla(TEXTOS_DE_ANCLA.yaNoEsAlto)
      if (error) throw new Error(`No pude ${nombre} ${t.temaId} en ${t.red}: ${error.message}`, { cause: error })
      return {}
    })
}

/** Change 3c: an anchored topic never fades in that network (up to 10 per network). */
export const anclarTema = sobreTema("anclarTema", "anclar_tema")
export const soltarTema = sobreTema("soltarTema", "soltar_tema")
/** «Sí, me sigue interesando»: a new «alto» with origin confirmacion. */
export const confirmarInteres = sobreTema("confirmarInteres", "confirmar_interes")

/** Ajustes › «Tu interés»: one network's rhythm. */
export function cambiarRitmo(deps: { db: Db }, c: z.output<typeof CambioDeRitmo>): Promise<Resultado> {
  return aResultado("cambiarRitmo", async () => {
    const { error } = await deps.db.rpc("cambiar_ritmo_de_interes", { p_red: c.red, p_meses: c.meses })
    if (error) throw new Error(`No pude cambiar el ritmo de ${c.red}: ${error.message}`, { cause: error })
    return {}
  })
}
```

In `app/(app)/biblioteca/acciones.ts`, extend the import from `@/lib/acciones/interes` and add after `calificarTemaAccion`:

```ts
/** Change 3c: anchors and confirmations show in Temas, the topic page and the weekly questions. */
export async function anclarTemaAccion(t: z.input<typeof TemaEnRed>) {
  return refrescar(await conSesionDeConi("anclarTema", TemaEnRed, t, (db, d) => anclarTema({ db }, d)))
}

export async function soltarTemaAccion(t: z.input<typeof TemaEnRed>) {
  return refrescar(await conSesionDeConi("soltarTema", TemaEnRed, t, (db, d) => soltarTema({ db }, d)))
}

export async function confirmarInteresAccion(t: z.input<typeof TemaEnRed>) {
  return refrescar(await conSesionDeConi("confirmarInteres", TemaEnRed, t, (db, d) => confirmarInteres({ db }, d)))
}
```

In `app/(app)/ajustes/acciones.ts`:

```ts
import { CambioDeRitmo, cambiarRitmo } from "@/lib/acciones/interes"

/** Change 3c: the weights everywhere follow the rhythm, so the whole app is refreshed. */
export async function cambiarRitmoDeInteresAccion(c: z.input<typeof CambioDeRitmo>) {
  return refrescar(await conSesionDeConi("cambiarRitmo", CambioDeRitmo, c, (db, d) => cambiarRitmo({ db }, d)))
}
```

- [ ] **Step 4: Run green**

Run: `pnpm test tests/unit/acciones-interes.test.ts && pnpm type && pnpm lint`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/acciones/interes.ts "app/(app)/biblioteca/acciones.ts" "app/(app)/ajustes/acciones.ts" tests/unit/acciones-interes.test.ts
git commit -m "Add the actions to anchor, release, confirm and set the rhythm (3c)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: The Taller uses the current value

**Files:**
- Modify: `lib/datos/taller.ts:255-330` (`leerTemasParaSugerir`)
- Test: `tests/integration/taller-sugerencias-datos.test.ts` (add cases)

- [ ] **Step 1: Write the failing tests**

Add inside `describe("reads for the Taller's learning", …)`, after the 3b cases (extend imports: `leerInteres` from `@/lib/datos/interes`, `leerAdivinanzas` from `@/lib/datos/interes-adivinado`):

```ts
it("weighs her rating by its current weight; a guess still weighs half and never fades (3c)", async () => {
  const { tdah, liderazgo } = await sembrarCuatroTemas()
  await pool.query(
    `insert into public.tema_calificaciones (tema_id, red, nivel, origen, creada_en)
     values ($1, 'linkedin', 'alto', 'temas', now() - interval '90 days'),
            ($2, 'instagram', 'bajo', 'temas', now() - interval '180 days')`,
    [liderazgo, tdah],
  )
  const temas = await leerTemasParaSugerir(coni, await leerPilares(coni))
  expect(temas.get(liderazgo)?.interes.linkedin).toBe(0.5)
  expect(temas.get(tdah)?.interes.instagram).toBe(-0.25)
})

it("falls back to bare levels and logs it when the weights cannot be read (3c)", async () => {
  const { liderazgo } = await sembrarCuatroTemas()
  await pool.query(
    `insert into public.tema_calificaciones (tema_id, red, nivel, origen, creada_en)
     values ($1, 'linkedin', 'alto', 'temas', now() - interval '90 days')`,
    [liderazgo],
  )
  const registro = vi.spyOn(console, "error").mockImplementation(() => undefined)
  const falla = new Error("caída")
  const temas = await leerTemasParaSugerir(coni, await leerPilares(coni), leerInteres, leerAdivinanzas, async () => {
    throw falla
  })
  expect(temas.get(liderazgo)?.interes.linkedin).toBe(1)
  expect(registro).toHaveBeenCalledWith("No pude leer el peso del interés para el Taller; sigo sin él", falla)
  registro.mockRestore()
})
```

- [ ] **Step 2: Run it red**

Run: `pnpm test:db tests/integration/taller-sugerencias-datos.test.ts`
Expected: the two new cases FAIL (`1` instead of `0.5`; the fifth argument is ignored).

- [ ] **Step 3: Implement**

In `lib/datos/taller.ts`: import `leerPesos` from `./interes-con-peso` and `type PesosDeTema` from `@/lib/dominio/interes-con-peso`; add a fifth parameter and read it in the same `Promise.all`:

```ts
  pesar: (db: Db) => Promise<Map<string, PesosDeTema>> = leerPesos,
```

```ts
  const [temas, filas, interes, adivinanzas, pesos] = await Promise.all([
    // … the four reads as they are …
    pesar(db).catch((error: unknown) => {
      console.error("No pude leer el peso del interés para el Taller; sigo sin él", error)
      return null
    }),
  ])
```

and the value per network (the guess branch is 3b's, unchanged):

```ts
  const valor = (temaId: string, red: RedDelTaller): number | null => {
    const calificacion = interes.get(temaId)?.[red]
    if (calificacion) return pesos?.get(temaId)?.[red]?.valor ?? valorDeInteres(calificacion.nivel)
    const adivinado = adivinanzas?.get(temaId)?.[red]?.nivel
    return adivinado ? valorDeInteres(adivinado) * FACTOR_ADIVINADO : null
  }
```

Update the function's doc comment: «… and the weights (change 3c) a fifth; when any of them fails the Taller still suggests without it (bare levels without weights) and the failure is logged.»

- [ ] **Step 4: Run green**

Run: `pnpm test:db tests/integration/taller-sugerencias-datos.test.ts && pnpm test:db tests/integration/taller-panel.test.ts && pnpm type`
Expected: PASS (ratings written «now» still read 1, so the 3a/3b cases hold).

- [ ] **Step 5: Commit**

```bash
git add lib/datos/taller.ts tests/integration/taller-sugerencias-datos.test.ts
git commit -m "Weigh interest by its current strength in the Taller (3c)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: The anchor control and the marks

**Files:**
- Create: `app/(app)/biblioteca/temas/marca-de-peso.tsx`
- Create: `app/(app)/biblioteca/temas/ancla-del-tema.tsx`
- Test: `tests/unit/biblioteca-ancla-del-tema.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
import { act, fireEvent, render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { Resultado } from "@/lib/acciones/resultado"

const { anclar, soltar } = vi.hoisted(() => ({
  anclar: vi.fn(async (_: unknown): Promise<Resultado> => ({ ok: true })),
  soltar: vi.fn(async (_: unknown): Promise<Resultado> => ({ ok: true })),
}))
vi.mock("@/app/(app)/biblioteca/acciones", () => ({ anclarTemaAccion: anclar, soltarTemaAccion: soltar }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }))

import { AnclaDelTema } from "@/app/(app)/biblioteca/temas/ancla-del-tema"
import { MarcaDePeso } from "@/app/(app)/biblioteca/temas/marca-de-peso"
import type { Peso } from "@/lib/dominio/interes-con-peso"

const ID = "00000000-0000-4000-8000-000000000001"
const AHORA = Date.parse("2026-12-19T12:00:00Z")
const peso = (p: Partial<Peso> = {}): Peso => ({
  nivel: "alto",
  peso: 1,
  valor: 1,
  anclado: false,
  renovadoEn: new Date(AHORA - 125 * 86_400_000).toISOString(),
  seApaga: false,
  ...p,
})
const props = { temaId: ID, red: "linkedin" as const, anclasEnRed: 0, ahora: AHORA }

beforeEach(() => vi.clearAllMocks())

describe("AnclaDelTema", () => {
  it("draws nothing for a topic not rated in that network", () => {
    const { container } = render(<AnclaDelTema {...props} peso={null} />)
    expect(container).toBeEmptyDOMElement()
  })

  it("anchors a rated topic", async () => {
    render(<AnclaDelTema {...props} peso={peso()} />)
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Anclar en LinkedIn" }))
    })
    expect(anclar).toHaveBeenCalledWith({ temaId: ID, red: "linkedin" })
  })

  it("shows «Anclado» and releases", async () => {
    render(<AnclaDelTema {...props} peso={peso({ anclado: true })} />)
    expect(screen.getByText("Anclado")).toBeInTheDocument()
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Soltar en LinkedIn" }))
    })
    expect(soltar).toHaveBeenCalledWith({ temaId: ID, red: "linkedin" })
  })

  it("says the limit instead of «Anclar» at 10 anchors", () => {
    render(<AnclaDelTema {...props} anclasEnRed={10} peso={peso()} />)
    expect(screen.getByText("Ya tienes 10 temas anclados en LinkedIn. Suelta uno para anclar otro.")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Anclar/ })).toBeNull()
  })

  it("says a fading «alto» is fading, with the months", () => {
    render(<AnclaDelTema {...props} peso={peso({ seApaga: true, peso: 0.38 })} />)
    expect(screen.getByText("Se está apagando: lo calificaste hace 4 meses")).toBeInTheDocument()
  })

  it("says a refusal in her words", async () => {
    anclar.mockResolvedValueOnce({ ok: false, error: "Califica el tema antes de anclarlo." })
    render(<AnclaDelTema {...props} peso={peso()} />)
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Anclar en LinkedIn" }))
    })
    expect(await screen.findByText("Califica el tema antes de anclarlo.")).toBeInTheDocument()
  })
})

describe("MarcaDePeso", () => {
  it("shows «Anclado», «Se apaga» or nothing", () => {
    const { rerender, container } = render(<MarcaDePeso peso={peso({ anclado: true })} />)
    expect(screen.getByText("Anclado")).toBeInTheDocument()
    rerender(<MarcaDePeso peso={peso({ seApaga: true })} />)
    expect(screen.getByText("Se apaga")).toBeInTheDocument()
    rerender(<MarcaDePeso peso={null} />)
    expect(container).toBeEmptyDOMElement()
  })
})
```

- [ ] **Step 2: Run it red**

Run: `pnpm test tests/unit/biblioteca-ancla-del-tema.test.tsx`
Expected: FAIL (modules not found).

- [ ] **Step 3: Implement**

`app/(app)/biblioteca/temas/marca-de-peso.tsx` (no client hooks; same look as `MarcaDeTerritorioNuevo`):

```tsx
import { marcaDePeso, type Peso } from "@/lib/dominio/interes-con-peso"

/** Change 3c: «Anclado» or «Se apaga» on the phone card, the desktop table and the panel. */
export function MarcaDePeso({ peso }: { peso: Peso | null | undefined }) {
  const marca = marcaDePeso(peso)
  if (!marca) return null
  return (
    <span className="w-fit rounded-casilla bg-piedra-honda px-2.5 py-1 text-meta font-semibold text-tinta">{marca}</span>
  )
}
```

`app/(app)/biblioteca/temas/ancla-del-tema.tsx`:

```tsx
"use client"

import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import { Aviso } from "@/components/ui/aviso"
import { clasesDeBoton } from "@/components/ui/clases-de-boton"
import { ERROR_GENERICO, ERROR_SESION_VENCIDA, type Resultado } from "@/lib/acciones/resultado"
import {
  limiteDeAnclas,
  lineaDeSeApaga,
  MAXIMO_DE_ANCLAS,
  type Peso,
  TEXTOS_DE_ANCLA,
} from "@/lib/dominio/interes-con-peso"
import { NOMBRE_DE_RED, type Red } from "@/lib/dominio/pilares"
import { RUTA_DE_INGRESO } from "@/lib/sesion/rutas"
import { anclarTemaAccion, soltarTemaAccion } from "../acciones"
import { MarcaDePeso } from "./marca-de-peso"

const ENLACE = clasesDeBoton({ variante: "callado", tamano: "chico", className: "w-fit" })

/**
 * Change 3c, under the interest buttons of the side panel and the topic page: «Anclar» / «Anclado» + «Soltar», the
 * notice at 10 anchors, and «Se está apagando…» for a fading «alto». Only for a topic rated in `red`. Not optimistic:
 * the refresh after the action brings the new state.
 */
export function AnclaDelTema({
  temaId,
  red,
  peso,
  anclasEnRed,
  ahora,
}: {
  temaId: string
  red: Red
  peso: Peso | null
  anclasEnRed: number
  /** The server's clock at render, so the months match between server and browser. */
  ahora: number
}) {
  const router = useRouter()
  const [ocupado, empezar] = useTransition()
  const [error, setError] = useState<string | null>(null)
  if (!peso) return null

  function cambiar(accion: (t: { temaId: string; red: Red }) => Promise<Resultado>) {
    setError(null)
    empezar(async () => {
      let resultado: Resultado
      try {
        resultado = await accion({ temaId, red })
      } catch (fallo) {
        console.error("No pude anclar ni soltar el tema", fallo)
        resultado = { ok: false, error: ERROR_GENERICO }
      }
      if (resultado.ok) return
      if (resultado.error === ERROR_SESION_VENCIDA) {
        router.push(RUTA_DE_INGRESO)
        return
      }
      setError(resultado.error === ERROR_GENERICO ? TEXTOS_DE_ANCLA.noPude : resultado.error)
    })
  }

  const enRed = ` en ${NOMBRE_DE_RED[red]}`
  return (
    <div className="grid gap-1.5">
      {peso.seApaga ? <p className="text-meta text-apagado">{lineaDeSeApaga(peso.renovadoEn, ahora)}</p> : null}
      {peso.anclado ? (
        <div className="flex flex-wrap items-center gap-3">
          <MarcaDePeso peso={peso} />
          <button
            type="button"
            disabled={ocupado}
            aria-label={`${TEXTOS_DE_ANCLA.soltar}${enRed}`}
            onClick={() => cambiar(soltarTemaAccion)}
            className={ENLACE}
          >
            {TEXTOS_DE_ANCLA.soltar}
          </button>
        </div>
      ) : anclasEnRed >= MAXIMO_DE_ANCLAS ? (
        <p className="text-meta text-apagado">{limiteDeAnclas(red)}</p>
      ) : (
        <button
          type="button"
          disabled={ocupado}
          aria-label={`${TEXTOS_DE_ANCLA.anclar}${enRed}`}
          onClick={() => cambiar(anclarTemaAccion)}
          className={ENLACE}
        >
          {TEXTOS_DE_ANCLA.anclar}
        </button>
      )}
      {error ? <Aviso mensaje={error} alCerrar={() => setError(null)} /> : null}
    </div>
  )
}
```

The accessible names say the network («Anclar en LinkedIn») because the topic page has one control per network; the visible word stays «Anclar» and is the start of the name (label in name).

- [ ] **Step 4: Run green**

Run: `pnpm test tests/unit/biblioteca-ancla-del-tema.test.tsx && pnpm type && pnpm lint && head -1 "app/(app)/biblioteca/temas/ancla-del-tema.tsx"`
Expected: PASS; line 1 `"use client"`.

- [ ] **Step 5: Commit**

```bash
git add "app/(app)/biblioteca/temas/marca-de-peso.tsx" "app/(app)/biblioteca/temas/ancla-del-tema.tsx" tests/unit/biblioteca-ancla-del-tema.test.tsx
git commit -m "Add the anchor control and the fading marks (3c)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Temas, the panel, the card, the table and the topic page

**Files:**
- Modify: `app/(app)/biblioteca/temas/page.tsx`
- Modify: `app/(app)/biblioteca/temas/panel-de-tema.tsx`
- Modify: `app/(app)/biblioteca/temas/tarjeta-de-tema.tsx`
- Modify: `app/(app)/biblioteca/temas/tabla-de-temas.tsx`
- Modify: `app/(app)/biblioteca/temas/[id]/page.tsx`
- Modify: `app/(app)/biblioteca/temas/[id]/interes-del-tema.tsx`
- Test: `tests/unit/biblioteca-interes-del-tema-3c.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
import { render, screen, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

vi.mock("@/app/(app)/biblioteca/acciones", () => ({
  calificarTemaAccion: vi.fn(),
  anclarTemaAccion: vi.fn(),
  soltarTemaAccion: vi.fn(),
}))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }))

import { InteresDelTema } from "@/app/(app)/biblioteca/temas/[id]/interes-del-tema"
import { TablaDeTemas } from "@/app/(app)/biblioteca/temas/tabla-de-temas"
import { TarjetaDeTema } from "@/app/(app)/biblioteca/temas/tarjeta-de-tema"
import type { TemaResumido } from "@/lib/dominio/biblioteca/temas"
import type { Peso } from "@/lib/dominio/interes-con-peso"

const AHORA = Date.parse("2026-12-19T12:00:00Z")
const ID = "00000000-0000-4000-8000-000000000001"
const peso = (p: Partial<Peso> = {}): Peso => ({
  nivel: "alto",
  peso: 0.4,
  valor: 0.4,
  anclado: false,
  renovadoEn: new Date(AHORA - 125 * 86_400_000).toISOString(),
  seApaga: true,
  ...p,
})
```

Build `tema: TemaResumido` with the same fields the existing `tests/unit/biblioteca-tabla-de-temas*.test.tsx` (or the nearest Temas unit test; `rg -l "TemaResumido" tests/unit`) uses, with `id: ID` and `nombre: "Duelo"`, then:

```tsx
describe("3c on Temas", () => {
  it("the topic page shows «Anclar» and the fading line per network", () => {
    render(
      <InteresDelTema
        temaId={ID}
        interes={{ linkedin: { nivel: "alto", creadaEn: peso().renovadoEn } }}
        adivinanzas={{}}
        pesos={{ linkedin: peso() }}
        anclas={{ instagram: 0, linkedin: 3 }}
        ahora={AHORA}
      />,
    )
    expect(screen.getByRole("button", { name: "Anclar en LinkedIn" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Anclar en Instagram" })).toBeNull()
    expect(screen.getByText("Se está apagando: lo calificaste hace 4 meses")).toBeInTheDocument()
  })

  it("the phone card and the desktop row show the short mark", () => {
    render(
      <ul>
        <TarjetaDeTema tema={tema} red="linkedin" calificacion={null} peso={peso({ anclado: true, seApaga: false })} />
      </ul>,
    )
    expect(screen.getByText("Anclado")).toBeInTheDocument()
  })

  it("the table marks a fading row under its name", () => {
    render(
      <TablaDeTemas
        temas={[tema]}
        filtros={filtros}
        seleccion={null}
        calificaciones={new Map()}
        pesos={new Map([[ID, peso()]])}
      />,
    )
    const fila = screen.getByRole("row", { name: /Duelo/ })
    expect(within(fila).getByText("Se apaga")).toBeInTheDocument()
  })
})
```

(`filtros`: build it as the existing Temas table test does, with `red: "linkedin"`.)

- [ ] **Step 2: Run it red**

Run: `pnpm test tests/unit/biblioteca-interes-del-tema-3c.test.tsx`
Expected: FAIL (unknown props `pesos`, `peso`).

- [ ] **Step 3: Implement**

`[id]/interes-del-tema.tsx`: new props and the control under each network's buttons.

```tsx
import type { PesosDeTema } from "@/lib/dominio/interes-con-peso"
import type { Red } from "@/lib/dominio/pilares"
import { AnclaDelTema } from "../ancla-del-tema"
// props added:
  pesos,
  anclas,
  ahora,
}: {
  // … temaId, interes, adivinanzas as today …
  /** Change 3c: the topic's weights; empty when they could not be read (no anchors, no fading line). */
  pesos: PesosDeTema
  /** Anchors that apply per network, for the limit. */
  anclas: Record<Red, number>
  ahora: number
})
// inside the map, right after <CalificarInteres … />:
            <AnclaDelTema
              key={`ancla:${temaId}:${red}`}
              temaId={temaId}
              red={red}
              peso={pesos[red] ?? null}
              anclasEnRed={anclas[red]}
              ahora={ahora}
            />
```

`[id]/page.tsx`: read all weights (both networks: the limit needs each network's count), degrade and log:

```tsx
import { leerPesos } from "@/lib/datos/interes-con-peso"
import { anclasEn, type PesosDeTema } from "@/lib/dominio/interes-con-peso"
// in the Promise.all, after leerAdivinanzas:
    leerPesos(db).catch((error: unknown) => {
      console.error("No pude leer el peso del interés del tema", error)
      return new Map<string, PesosDeTema>()
    }),
// destructure `pesos`; then:
        <InteresDelTema
          temaId={tema.id}
          interes={interes.get(tema.id) ?? {}}
          adivinanzas={adivinanzas.get(tema.id) ?? {}}
          pesos={pesos.get(tema.id) ?? {}}
          anclas={{ instagram: anclasEn(pesos, "instagram"), linkedin: anclasEn(pesos, "linkedin") }}
          ahora={Date.now()}
        />
```

`panel-de-tema.tsx`: props `peso?: Peso | null`, `anclasEnRed?: number`, `ahora: number`; after `<CalificarInteres … />`:

```tsx
      <AnclaDelTema
        key={`ancla:${tema.id}:${filtros.red}`}
        temaId={tema.id}
        red={filtros.red}
        peso={peso}
        anclasEnRed={anclasEnRed}
        ahora={ahora}
      />
```

`tarjeta-de-tema.tsx`: prop `peso?: Peso | null`; after `<Insignias tema={tema} />`: `<MarcaDePeso peso={peso} />`.

`tabla-de-temas.tsx`: prop `pesos?: ReadonlyMap<string, Peso>` (default `new Map()`); in the name cell, after `<Insignias tema={tema} />`: `<MarcaDePeso peso={pesos.get(tema.id)} />`.

`page.tsx`: read the weights of `filtros.red` with the guesses, degrade and log:

```tsx
import { leerPesos } from "@/lib/datos/interes-con-peso"
import { anclasEn, type PesosDeTema } from "@/lib/dominio/interes-con-peso"
// in the Promise.all:
    leerPesos(db, { red: filtros.red }).catch((error: unknown) => {
      console.error("No pude leer el peso del interés para Temas", error)
      return new Map<string, PesosDeTema>()
    }),
// after it:
  const pesosEnRed = new Map(
    [...pesosDeTemas].flatMap(([id, porRed]) => {
      const peso = porRed[filtros.red]
      return peso ? [[id, peso] as const] : []
    }),
  )
  const anclasEnRed = anclasEn(pesosDeTemas, filtros.red)
  const ahora = Date.now()
```

and pass `peso={pesosEnRed.get(tema.id) ?? null}` to `TarjetaDeTema`, `pesos={pesosEnRed}` to `TablaDeTemas`, `peso={pesosEnRed.get(elegido.id) ?? null} anclasEnRed={anclasEnRed} ahora={ahora}` to `PanelDeTema`.

- [ ] **Step 4: Run green**

Run: `pnpm test tests/unit/biblioteca-interes-del-tema-3c.test.tsx && pnpm test tests/unit/biblioteca-calificar-interes.test.tsx && pnpm type && pnpm lint`
Expected: PASS. Then render with the local server and Coni's cookie: `/biblioteca/temas?red=linkedin`, a topic page: 200.

- [ ] **Step 5: Commit**

```bash
git add "app/(app)/biblioteca/temas/page.tsx" "app/(app)/biblioteca/temas/panel-de-tema.tsx" "app/(app)/biblioteca/temas/tarjeta-de-tema.tsx" "app/(app)/biblioteca/temas/tabla-de-temas.tsx" "app/(app)/biblioteca/temas/[id]/page.tsx" "app/(app)/biblioteca/temas/[id]/interes-del-tema.tsx" tests/unit/biblioteca-interes-del-tema-3c.test.tsx
git commit -m "Show anchors and fading interest in Temas and the topic page (3c)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: Weekly questions: domain and data

**Files:**
- Modify: `lib/dominio/biblioteca/preguntas-de-interes.ts`
- Modify: `lib/datos/preguntas-de-interes.ts`
- Modify (fixtures only): `tests/unit/biblioteca-tarjeta-de-pregunta.test.tsx`, `tests/unit/biblioteca-pagina-preguntas.test.tsx`, `tests/unit/preguntas-de-interes-lecturas.test.ts`
- Test: `tests/unit/preguntas-de-interes.test.ts`, `tests/integration/preguntas-de-interes-datos.test.ts` (add cases)

- [ ] **Step 1: Write the failing tests**

`tests/unit/preguntas-de-interes.test.ts`, add:

```ts
import { lineaDeConfirmar, pendientes, preguntaQueSeApaga, TEXTOS_DE_PREGUNTAS } from "@/lib/dominio/biblioteca/preguntas-de-interes"

describe("the fading card's copy (3c)", () => {
  it("asks whether it still interests her and says how long ago", () => {
    expect(preguntaQueSeApaga({ nombre: "Duelo", red: "linkedin" })).toBe("¿Te sigue interesando Duelo en LinkedIn?")
    const ahora = Date.parse("2026-12-19T12:00:00Z")
    expect(lineaDeConfirmar(new Date(ahora - 125 * 86_400_000).toISOString(), ahora)).toBe(
      "Lo calificaste alto hace 4 meses.",
    )
    expect([TEXTOS_DE_PREGUNTAS.siSigue, TEXTOS_DE_PREGUNTAS.yaNoTanto, TEXTOS_DE_PREGUNTAS.yaNo]).toEqual([
      "Sí, me sigue interesando",
      "Ya no tanto",
      "Ya no",
    ])
    expect(TEXTOS_DE_PREGUNTAS.anclada).toBe("Anclado")
  })

  it("counts pending fading items for Inicio too", () => {
    expect(pendientes([{ estado: "pendiente" }, { estado: "anclada" }, { estado: "pendiente" }])).toBe(2)
  })
})
```

`tests/integration/preguntas-de-interes-datos.test.ts`, add (uses its `calificada`/`limpiar`):

```ts
it("reads a fading item with its kind and renewal, and Inicio counts it (3c)", async () => {
  const viejo = await tema("Viejo", vec({ 0: 1 }))
  await pool.query(
    `insert into public.tema_calificaciones (tema_id, red, nivel, origen, creada_en)
     values ($1, 'linkedin', 'alto', 'temas', now() - interval '100 days')`,
    [viejo],
  )
  const [item] = await leerPreguntasDeLaSemana(coni)
  expect(item).toMatchObject({ temaId: viejo, tipo: "se_apaga", estado: "pendiente", nombre: "Viejo", adivinanza: null })
  expect(typeof item?.renovadoEn).toBe("string")
  expect(await contarPreguntasEnInicio(coni)).toBe(1)
})
```

- [ ] **Step 2: Run them red**

Run: `pnpm test tests/unit/preguntas-de-interes.test.ts` then `pnpm test:db tests/integration/preguntas-de-interes-datos.test.ts`
Expected: FAIL (`preguntaQueSeApaga` not exported; no `tipo`).

- [ ] **Step 3: Implement**

`lib/dominio/biblioteca/preguntas-de-interes.ts`:

```ts
import { haceMeses, mesesDesde } from "@/lib/dominio/interes-con-peso"

/** adivinanza (3b) or se_apaga (3c: a fading «alto»). */
export const TIPOS_DE_PREGUNTA = ["adivinanza", "se_apaga"] as const
export type TipoDePregunta = (typeof TIPOS_DE_PREGUNTA)[number]

/** pendiente; respondida (from this page); calificada (rated or renewed elsewhere); anclada (3c); no_esta (merged). */
export const ESTADOS_DE_PREGUNTA = ["pendiente", "respondida", "calificada", "anclada", "no_esta"] as const

export interface PreguntaDeInteres {
  posicion: number
  temaId: string
  red: Red
  tipo: TipoDePregunta
  estado: EstadoDePregunta
  nombre: string
  /** Read only for a pending adivinanza; null otherwise. */
  adivinanza: Adivinanza | null
  /** A se_apaga item's renewal; null for an adivinanza. */
  renovadoEn: string | null
}

export const TEXTOS_DE_PREGUNTAS = {
  // … the 3b entries as they are …
  anclada: "Anclado",
  siSigue: "Sí, me sigue interesando",
  yaNoTanto: "Ya no tanto",
  yaNo: "Ya no",
} as const

export const preguntaQueSeApaga = (p: { nombre: string; red: Red }) =>
  `¿Te sigue interesando ${p.nombre} en ${NOMBRE_DE_RED[p.red]}?`

export const lineaDeConfirmar = (renovadoEn: string, ahora: number) =>
  `Lo calificaste alto ${haceMeses(mesesDesde(renovadoEn, ahora))}.`
```

`lib/datos/preguntas-de-interes.ts`: the row and the mapping.

```ts
const Fila = z.object({
  posicion: z.number().int(),
  tema_id: z.string(),
  red: z.enum(REDES),
  tipo: z.enum(TIPOS_DE_PREGUNTA),
  estado: z.enum(ESTADOS_DE_PREGUNTA),
  renovado_en: z.string().nullable(),
})
// guesses only for a pending adivinanza:
        f.estado === "pendiente" && f.tipo === "adivinanza"
          ? leerAdivinanzas(db, { red: f.red, tema: f.tema_id }).then((m) => m.get(f.tema_id)?.[f.red] ?? null)
          : null,
// in the returned object:
      tipo: f.tipo,
      renovadoEn: f.renovado_en,
```

Fixtures: add `tipo: "adivinanza", renovadoEn: null` to every `PreguntaDeInteres` built in `tests/unit/biblioteca-tarjeta-de-pregunta.test.tsx` and `tests/unit/biblioteca-pagina-preguntas.test.tsx`; add `tipo: "adivinanza", renovado_en: null` to `fila()` in `tests/unit/preguntas-de-interes-lecturas.test.ts`. In `app/(app)/biblioteca/temas/preguntas/tarjeta-de-pregunta.tsx`, add `anclada: TEXTOS_DE_PREGUNTAS.anclada` to `ESTADO_HECHO` (its type is `Record<Exclude<EstadoDePregunta, "pendiente">, string>`, so `pnpm type` asks for it).

- [ ] **Step 4: Run green**

Run: `pnpm test tests/unit/preguntas-de-interes.test.ts tests/unit/preguntas-de-interes-lecturas.test.ts tests/unit/biblioteca-tarjeta-de-pregunta.test.tsx tests/unit/biblioteca-pagina-preguntas.test.tsx && pnpm test:db tests/integration/preguntas-de-interes-datos.test.ts && pnpm type`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/dominio/biblioteca/preguntas-de-interes.ts lib/datos/preguntas-de-interes.ts "app/(app)/biblioteca/temas/preguntas/tarjeta-de-pregunta.tsx" tests/unit/preguntas-de-interes.test.ts tests/unit/preguntas-de-interes-lecturas.test.ts tests/unit/biblioteca-tarjeta-de-pregunta.test.tsx tests/unit/biblioteca-pagina-preguntas.test.tsx tests/integration/preguntas-de-interes-datos.test.ts
git commit -m "Read fading items in the weekly questions (3c)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 11: The «¿Te sigue interesando?» card

**Files:**
- Create: `app/(app)/biblioteca/temas/preguntas/foco-de-respuesta.ts` (moved out of `tarjeta-de-pregunta.tsx`)
- Modify: `app/(app)/biblioteca/temas/preguntas/tarjeta-de-pregunta.tsx`
- Create: `app/(app)/biblioteca/temas/preguntas/tarjeta-que-se-apaga.tsx`
- Modify: `app/(app)/biblioteca/temas/preguntas/page.tsx`
- Test: `tests/unit/biblioteca-tarjeta-que-se-apaga.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
import { act, fireEvent, render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { Resultado } from "@/lib/acciones/resultado"

const { calificar, confirmar, anclar } = vi.hoisted(() => ({
  calificar: vi.fn(async (_: unknown): Promise<Resultado> => ({ ok: true })),
  confirmar: vi.fn(async (_: unknown): Promise<Resultado> => ({ ok: true })),
  anclar: vi.fn(async (_: unknown): Promise<Resultado> => ({ ok: true })),
}))
vi.mock("@/app/(app)/biblioteca/acciones", () => ({
  calificarTemaAccion: calificar,
  confirmarInteresAccion: confirmar,
  anclarTemaAccion: anclar,
}))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }))

import { TarjetaQueSeApaga } from "@/app/(app)/biblioteca/temas/preguntas/tarjeta-que-se-apaga"
import type { PreguntaDeInteres } from "@/lib/dominio/biblioteca/preguntas-de-interes"

const AHORA = Date.parse("2026-12-19T12:00:00Z")
const pregunta: PreguntaDeInteres = {
  posicion: 1,
  temaId: "00000000-0000-4000-8000-000000000001",
  red: "linkedin",
  tipo: "se_apaga",
  estado: "pendiente",
  nombre: "Duelo",
  adivinanza: null,
  renovadoEn: new Date(AHORA - 125 * 86_400_000).toISOString(),
}
const tema = { temaId: pregunta.temaId, red: "linkedin" }

beforeEach(() => vi.clearAllMocks())

describe("TarjetaQueSeApaga", () => {
  it("asks, says how long ago, and confirms", async () => {
    render(<TarjetaQueSeApaga pregunta={pregunta} ahora={AHORA} />)
    expect(screen.getByRole("heading", { name: "¿Te sigue interesando Duelo en LinkedIn?" })).toBeInTheDocument()
    expect(screen.getByText("Lo calificaste alto hace 4 meses.")).toBeInTheDocument()
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Sí, me sigue interesando" }))
    })
    expect(confirmar).toHaveBeenCalledWith(tema)
  })

  it.each([
    ["Ya no tanto", "medio"],
    ["Ya no", "bajo"],
  ])("«%s» rates %s with origen preguntas", async (boton, nivel) => {
    render(<TarjetaQueSeApaga pregunta={pregunta} ahora={AHORA} />)
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: boton }))
    })
    expect(calificar).toHaveBeenCalledWith({ ...tema, nivel, origen: "preguntas" })
  })

  it("anchors from the card", async () => {
    render(<TarjetaQueSeApaga pregunta={pregunta} ahora={AHORA} />)
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Anclar en LinkedIn" }))
    })
    expect(anclar).toHaveBeenCalledWith(tema)
  })

  it.each([
    ["respondida", "Respondida"],
    ["anclada", "Anclado"],
    ["calificada", "Ya la calificaste"],
    ["no_esta", "Ya no está"],
  ] as const)("a %s card says «%s» and has no buttons", (estado, texto) => {
    render(<TarjetaQueSeApaga pregunta={{ ...pregunta, estado }} ahora={AHORA} />)
    expect(screen.getByText(texto)).toBeInTheDocument()
    expect(screen.queryByRole("button")).toBeNull()
  })

  it("says a refusal in her words and keeps the buttons", async () => {
    confirmar.mockResolvedValueOnce({ ok: false, error: "Ese tema ya no está en alto. Recarga la página." })
    render(<TarjetaQueSeApaga pregunta={pregunta} ahora={AHORA} />)
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Sí, me sigue interesando" }))
    })
    expect(await screen.findByText("Ese tema ya no está en alto. Recarga la página.")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Ya no" })).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Run it red**

Run: `pnpm test tests/unit/biblioteca-tarjeta-que-se-apaga.test.tsx`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement**

`preguntas/foco-de-respuesta.ts`: the focus handoff of 3b's card, moved as it is and generalised to any done state:

```ts
import { type RefObject, useEffect } from "react"
import type { PreguntaDeInteres } from "@/lib/dominio/biblioteca/preguntas-de-interes"

// A card she answered here comes back done once the page refreshes, remounted under a new key: it takes the focus on
// its state line (as in the label batch, 6c-2). Module state, because the card that acted is gone by then; it expires
// so a later visit never takes it.
let respuestaPendiente: { posicion: number; temaId: string; hasta: number } | null = null
const VIDA_DEL_FOCO_MS = 10_000

export function recordarRespuesta(p: Pick<PreguntaDeInteres, "posicion" | "temaId">) {
  respuestaPendiente = { posicion: p.posicion, temaId: p.temaId, hasta: Date.now() + VIDA_DEL_FOCO_MS }
}

/** On mount only: a card that just became done (answered or anchored here) takes the focus on its state line. */
export function useFocoDeRespuesta(
  p: Pick<PreguntaDeInteres, "posicion" | "temaId" | "estado">,
  estadoRef: RefObject<HTMLParagraphElement | null>,
) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: only on mount, when a card that just became done appears.
  useEffect(() => {
    const pendiente = respuestaPendiente
    if (p.estado === "pendiente" || !pendiente || pendiente.hasta < Date.now()) return
    if (pendiente.posicion !== p.posicion || pendiente.temaId !== p.temaId) return
    respuestaPendiente = null
    estadoRef.current?.focus()
  }, [])
}
```

In `tarjeta-de-pregunta.tsx`: delete its own `respuestaPendiente`, `VIDA_DEL_FOCO_MS`, the `useEffect` and `recordarRespuesta`; use `useFocoDeRespuesta(pregunta, estadoRef)` and `onClickCapture={() => recordarRespuesta(pregunta)}`. Run its test after the move: `pnpm test tests/unit/biblioteca-tarjeta-de-pregunta.test.tsx` must still PASS.

`preguntas/tarjeta-que-se-apaga.tsx`:

```tsx
"use client"

import { useRouter } from "next/navigation"
import { useRef, useState, useTransition } from "react"
import { Aviso } from "@/components/ui/aviso"
import { clasesDeBoton } from "@/components/ui/clases-de-boton"
import { ERROR_GENERICO, ERROR_SESION_VENCIDA, type Resultado } from "@/lib/acciones/resultado"
import {
  type EstadoDePregunta,
  lineaDeConfirmar,
  type PreguntaDeInteres,
  preguntaQueSeApaga,
  TEXTOS_DE_PREGUNTAS,
} from "@/lib/dominio/biblioteca/preguntas-de-interes"
import { NO_PUDE_GUARDAR_LA_CALIFICACION } from "@/lib/dominio/interes"
import { TEXTOS_DE_ANCLA } from "@/lib/dominio/interes-con-peso"
import { NOMBRE_DE_RED } from "@/lib/dominio/pilares"
import { RUTA_DE_INGRESO } from "@/lib/sesion/rutas"
import { anclarTemaAccion, calificarTemaAccion, confirmarInteresAccion } from "../../acciones"
import { recordarRespuesta, useFocoDeRespuesta } from "./foco-de-respuesta"

const ESTADO_HECHO: Record<Exclude<EstadoDePregunta, "pendiente">, string> = {
  respondida: TEXTOS_DE_PREGUNTAS.respondida,
  anclada: TEXTOS_DE_PREGUNTAS.anclada,
  calificada: TEXTOS_DE_PREGUNTAS.calificada,
  no_esta: TEXTOS_DE_PREGUNTAS.noEsta,
}

/**
 * Change 3c: a fading «alto» in the weekly batch. «Sí, me sigue interesando» confirms (origen confirmacion); «Ya no
 * tanto» and «Ya no» rate medio and bajo with origen preguntas; «Anclar» anchors. The refresh brings it back done.
 */
export function TarjetaQueSeApaga({ pregunta, ahora }: { pregunta: PreguntaDeInteres; ahora: number }) {
  const router = useRouter()
  const [ocupado, empezar] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const estadoRef = useRef<HTMLParagraphElement>(null)
  useFocoDeRespuesta(pregunta, estadoRef)
  const idDelTitulo = `pregunta-${pregunta.posicion}`
  const tema = { temaId: pregunta.temaId, red: pregunta.red }

  function responder(accion: () => Promise<Resultado>) {
    recordarRespuesta(pregunta)
    setError(null)
    empezar(async () => {
      let resultado: Resultado
      try {
        resultado = await accion()
      } catch (fallo) {
        console.error("No pude guardar la respuesta", fallo)
        resultado = { ok: false, error: ERROR_GENERICO }
      }
      if (resultado.ok) return
      if (resultado.error === ERROR_SESION_VENCIDA) {
        router.push(RUTA_DE_INGRESO)
        return
      }
      setError(resultado.error === ERROR_GENERICO ? NO_PUDE_GUARDAR_LA_CALIFICACION : resultado.error)
    })
  }

  const boton = clasesDeBoton({ variante: "secundario", tamano: "chico", className: "w-full" })
  return (
    <article
      aria-labelledby={idDelTitulo}
      className="grid h-full content-start gap-3 rounded-panel border border-hilo p-4"
    >
      <h2 id={idDelTitulo} className="text-cuerpo font-semibold text-tinta text-balance">
        {preguntaQueSeApaga(pregunta)}
      </h2>
      {pregunta.estado === "pendiente" ? (
        <>
          {pregunta.renovadoEn ? (
            <p className="text-meta text-apagado">{lineaDeConfirmar(pregunta.renovadoEn, ahora)}</p>
          ) : null}
          <div className="grid gap-2 sm:grid-cols-3">
            <button
              type="button"
              disabled={ocupado}
              className={clasesDeBoton({ tamano: "chico", className: "w-full" })}
              onClick={() => responder(() => confirmarInteresAccion(tema))}
            >
              {TEXTOS_DE_PREGUNTAS.siSigue}
            </button>
            <button
              type="button"
              disabled={ocupado}
              className={boton}
              onClick={() => responder(() => calificarTemaAccion({ ...tema, nivel: "medio", origen: "preguntas" }))}
            >
              {TEXTOS_DE_PREGUNTAS.yaNoTanto}
            </button>
            <button
              type="button"
              disabled={ocupado}
              className={boton}
              onClick={() => responder(() => calificarTemaAccion({ ...tema, nivel: "bajo", origen: "preguntas" }))}
            >
              {TEXTOS_DE_PREGUNTAS.yaNo}
            </button>
          </div>
          <button
            type="button"
            disabled={ocupado}
            aria-label={`${TEXTOS_DE_ANCLA.anclar} en ${NOMBRE_DE_RED[pregunta.red]}`}
            className={clasesDeBoton({ variante: "callado", tamano: "chico", className: "w-fit" })}
            onClick={() => responder(() => anclarTemaAccion(tema))}
          >
            {TEXTOS_DE_ANCLA.anclar}
          </button>
          {error ? <Aviso mensaje={error} alCerrar={() => setError(null)} /> : null}
        </>
      ) : (
        <p ref={estadoRef} tabIndex={-1} className="text-meta font-semibold text-tinta">
          {ESTADO_HECHO[pregunta.estado]}
        </p>
      )}
    </article>
  )
}
```

In `preguntas/page.tsx`: `const ahora = Date.now()` and, in the list,

```tsx
              {pregunta.tipo === "se_apaga" ? (
                <TarjetaQueSeApaga pregunta={pregunta} ahora={ahora} />
              ) : (
                <TarjetaDePregunta pregunta={pregunta} />
              )}
```

- [ ] **Step 4: Run green**

Run: `pnpm test tests/unit/biblioteca-tarjeta-que-se-apaga.test.tsx tests/unit/biblioteca-tarjeta-de-pregunta.test.tsx tests/unit/biblioteca-pagina-preguntas.test.tsx && pnpm type && pnpm lint && head -1 "app/(app)/biblioteca/temas/preguntas/tarjeta-que-se-apaga.tsx" "app/(app)/biblioteca/temas/preguntas/tarjeta-de-pregunta.tsx"`
Expected: PASS; both line 1 `"use client"`.

- [ ] **Step 5: Commit**

```bash
git add "app/(app)/biblioteca/temas/preguntas" tests/unit/biblioteca-tarjeta-que-se-apaga.test.tsx
git commit -m "Ask whether a fading topic still interests her (3c)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 12: Ajustes › «Tu interés»

**Files:**
- Create: `app/(app)/ajustes/tu-interes.tsx`
- Modify: `app/(app)/ajustes/page.tsx` (right column, after `TuPresupuesto`)
- Test: `tests/unit/ajustes-tu-interes.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
import { act, fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { TuInteres } from "@/app/(app)/ajustes/tu-interes"
import type { Resultado } from "@/lib/acciones/resultado"

describe("TuInteres", () => {
  it("shows one select per network with the four rhythms and the help text", () => {
    render(<TuInteres inicial={{ instagram: 3, linkedin: 6 }} cambiar={vi.fn()} />)
    expect(screen.getByRole("heading", { name: "Tu interés" })).toBeInTheDocument()
    const instagram = screen.getByRole("combobox", { name: "Ritmo de Instagram" })
    expect(instagram).toHaveValue("3")
    expect(screen.getByRole("combobox", { name: "Ritmo de LinkedIn" })).toHaveValue("6")
    expect([...instagram.querySelectorAll("option")].map((o) => o.textContent)).toEqual([
      "1 mes",
      "3 meses",
      "6 meses",
      "12 meses",
    ])
    expect(
      screen.getByText(
        "En ese tiempo una calificación pierde la mitad de su fuerza si no la usas. Combinar el tema en el Taller la renueva. Los temas anclados no se apagan.",
      ),
    ).toBeInTheDocument()
  })

  it("saves a change and can undo it", async () => {
    const cambiar = vi.fn(async (_: unknown): Promise<Resultado> => ({ ok: true }))
    render(<TuInteres inicial={{ instagram: 3, linkedin: 3 }} cambiar={cambiar} />)
    await act(async () => {
      fireEvent.change(screen.getByRole("combobox", { name: "Ritmo de LinkedIn" }), { target: { value: "12" } })
    })
    expect(cambiar).toHaveBeenCalledWith({ red: "linkedin", meses: 12 })
    await act(async () => {
      fireEvent.click(await screen.findByRole("button", { name: "Deshacer" }))
    })
    expect(cambiar).toHaveBeenLastCalledWith({ red: "linkedin", meses: 3 })
    expect(screen.getByRole("combobox", { name: "Ritmo de LinkedIn" })).toHaveValue("3")
  })

  it("goes back and says so when it cannot save", async () => {
    const cambiar = vi.fn(async (_: unknown): Promise<Resultado> => ({ ok: false, error: "No pude guardar." }))
    render(<TuInteres inicial={{ instagram: 3, linkedin: 3 }} cambiar={cambiar} />)
    await act(async () => {
      fireEvent.change(screen.getByRole("combobox", { name: "Ritmo de Instagram" }), { target: { value: "1" } })
    })
    expect(screen.getByRole("combobox", { name: "Ritmo de Instagram" })).toHaveValue("3")
    expect(await screen.findByText("No pude guardar.")).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Run it red**

Run: `pnpm test tests/unit/ajustes-tu-interes.test.tsx`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement**

`app/(app)/ajustes/tu-interes.tsx`:

```tsx
"use client"

import { useState, useTransition } from "react"
import { Seccion } from "@/components/seccion"
import { Aviso } from "@/components/ui/aviso"
import { FilaConValor } from "@/components/ui/filas"
import { Grupo } from "@/components/ui/grupo"
import type { Resultado } from "@/lib/acciones/resultado"
import { REDES_DEL_INTERES } from "@/lib/dominio/interes"
import {
  AYUDA_DEL_RITMO,
  esRitmoDeInteres,
  nombreDeRitmo,
  RITMOS_DE_INTERES,
  type RitmoDeInteres,
} from "@/lib/dominio/interes-con-peso"
import { NOMBRE_DE_RED, type Red } from "@/lib/dominio/pilares"

const OPCIONES = RITMOS_DE_INTERES.map((meses) => ({ valor: String(meses), etiqueta: nombreDeRitmo(meses) }))

interface Mensaje {
  texto: string
  deshacer?: () => void
}

/** Change 3c, decision 2: one rhythm per network. Saves by itself and can be undone from the toast, as the editor. */
export function TuInteres({
  inicial,
  cambiar,
}: {
  inicial: Record<Red, RitmoDeInteres>
  cambiar: (c: { red: Red; meses: RitmoDeInteres }) => Promise<Resultado>
}) {
  const [ritmos, setRitmos] = useState(inicial)
  const [mensaje, setMensaje] = useState<Mensaje | null>(null)
  const [, empezar] = useTransition()

  function enviar(red: Red, meses: RitmoDeInteres, antes: RitmoDeInteres, conDeshacer: boolean) {
    setMensaje(null)
    setRitmos((actuales) => ({ ...actuales, [red]: meses }))
    empezar(async () => {
      const resultado = await cambiar({ red, meses })
      if (!resultado.ok) {
        setRitmos((actuales) => ({ ...actuales, [red]: antes }))
        setMensaje({ texto: resultado.error })
        return
      }
      if (conDeshacer) setMensaje({ texto: "Guardado", deshacer: () => enviar(red, antes, meses, false) })
    })
  }

  return (
    <Seccion titulo="Tu interés" id="ajuste-interes">
      <Grupo>
        {REDES_DEL_INTERES.map((red) => (
          <FilaConValor
            key={red}
            etiqueta={`Ritmo de ${NOMBRE_DE_RED[red]}`}
            titulo={NOMBRE_DE_RED[red]}
            valor={String(ritmos[red])}
            opciones={OPCIONES}
            alCambiar={(valor) => {
              const meses = Number(valor)
              if (esRitmoDeInteres(meses)) enviar(red, meses, ritmos[red], true)
            }}
          />
        ))}
      </Grupo>
      <p className="mx-0.5 text-meta text-apagado">{AYUDA_DEL_RITMO}</p>
      {mensaje ? (
        <Aviso mensaje={mensaje.texto} alCerrar={() => setMensaje(null)} alDeshacer={mensaje.deshacer} />
      ) : null}
    </Seccion>
  )
}
```

`app/(app)/ajustes/page.tsx` (the page already reads `select("*")` from `ajustes`; after `pnpm db:types` the two columns are typed):

```tsx
import { esRitmoDeInteres, RITMO_POR_DEFECTO, type RitmoDeInteres } from "@/lib/dominio/interes-con-peso"
import { cambiarRitmoDeInteresAccion } from "./acciones"
import { TuInteres } from "./tu-interes"

const ritmo = (meses: number): RitmoDeInteres => (esRitmoDeInteres(meses) ? meses : RITMO_POR_DEFECTO)
// right column, after the TuPresupuesto block:
          <div className="mt-10">
            <TuInteres
              inicial={{
                instagram: ritmo(ajustes.ritmo_interes_instagram),
                linkedin: ritmo(ajustes.ritmo_interes_linkedin),
              }}
              cambiar={cambiarRitmoDeInteresAccion}
            />
          </div>
```

- [ ] **Step 4: Run green**

Run: `pnpm test tests/unit/ajustes-tu-interes.test.tsx tests/unit/editor-de-ajustes.test.tsx && pnpm type && pnpm lint && head -1 "app/(app)/ajustes/tu-interes.tsx"`
Expected: PASS; line 1 `"use client"`. Render `/ajustes` with Coni's cookie: 200.

- [ ] **Step 5: Commit**

```bash
git add "app/(app)/ajustes/tu-interes.tsx" "app/(app)/ajustes/page.tsx" tests/unit/ajustes-tu-interes.test.tsx
git commit -m "Let Coni set the interest rhythm per network in Ajustes (3c)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 13: The weekly motor orders and marks «Qué subir después» (runs in Trigger)

**Trigger:** this task changes `lib/motor/datos.ts`, `lib/motor/puntaje.ts` and `lib/motor/semanal.ts`, which run in `trigger/motor-semanal.ts`. Until a Trigger deploy (Federico's OK, Task 16), production keeps the old order and writes no marks.

**Files:**
- Modify: `lib/motor/datos.ts` (add `InteresDelMotor`, `leerInteresDelMotor`)
- Modify: `lib/motor/puntaje.ts:151-165` (`reporteQueSubir`)
- Modify: `lib/motor/semanal.ts:347-352` (`trabajar`)
- Test: `tests/unit/motor-puntaje.test.ts` (add cases), `tests/integration/motor-interes.test.ts` (new), `tests/integration/motor-semanal.test.ts` (one assertion)

- [ ] **Step 1: Write the failing tests**

`tests/unit/motor-puntaje.test.ts`, inside `describe("reporteQueSubir", …)` (import `type InteresDelMotor` from `@/lib/motor/datos`):

```ts
it("orders by the highest current interest across networks, then by claims, unrated as 0 (3c)", () => {
  const temas = [
    tema("a", { nombre: "Muchas", autores: 1, afirmaciones: 9 }),
    tema("b", { nombre: "Alto", autores: 1, afirmaciones: 3 }),
    tema("c", { nombre: "Bajo", autores: 1, afirmaciones: 8 }),
    tema("d", { nombre: "Medio alto", autores: 1, afirmaciones: 4 }),
  ]
  const interes = new Map<string, InteresDelMotor[]>([
    ["b", [{ red: "linkedin", nivel: "alto", valor: 0.9 }]],
    ["c", [{ red: "instagram", nivel: "bajo", valor: -0.7 }]],
    [
      "d",
      [
        { red: "instagram", nivel: "alto", valor: 0.4 },
        { red: "linkedin", nivel: "bajo", valor: -0.6 },
      ],
    ],
  ])
  const r = reporteQueSubir(temas, soloActivos(PILARES_DE_PRUEBA), interes)
  expect(r.unSoloAutor).toEqual(["Alto", "Medio alto", "Muchas", "Bajo"])
  // The mark is the network with the highest absolute value; an unrated topic has none.
  expect(r.interes).toEqual([
    { nombre: "Alto", nivel: "alto", red: "linkedin" },
    { nombre: "Medio alto", nivel: "bajo", red: "linkedin" },
    { nombre: "Bajo", nivel: "bajo", red: "instagram" },
  ])
})

it("breaks a tie in absolute value toward LinkedIn (3c)", () => {
  const temas = [tema("a", { nombre: "Empate", autores: 1, afirmaciones: 3 })]
  const interes = new Map<string, InteresDelMotor[]>([
    [
      "a",
      [
        { red: "instagram", nivel: "alto", valor: 0.5 },
        { red: "linkedin", nivel: "bajo", valor: -0.5 },
      ],
    ],
  ])
  expect(reporteQueSubir(temas, soloActivos(PILARES_DE_PRUEBA), interes).interes).toEqual([
    { nombre: "Empate", nivel: "bajo", red: "linkedin" },
  ])
})
```

`tests/integration/motor-interes.test.ts`:

```ts
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest"
import { leerInteresDelMotor } from "@/lib/motor/datos"
import { pool } from "./db"
import { limpiarFusiones, tema, vec } from "./fusiones-comun"
import { clienteDeServicio } from "./servicio"

afterAll(() => pool.end())
beforeEach(limpiarFusiones)
afterEach(limpiarFusiones)

describe("leerInteresDelMotor", () => {
  it("reads every live rated topic's current value per network with service_role", async () => {
    const t = await tema("T", vec({ 0: 1 }))
    await pool.query(
      `insert into public.tema_calificaciones (tema_id, red, nivel, origen, creada_en)
       values ($1, 'linkedin', 'alto', 'temas', now() - interval '90 days'), ($1, 'instagram', 'bajo', 'temas', now())`,
      [t],
    )
    const interes = await leerInteresDelMotor(clienteDeServicio())
    expect(interes.get(t)).toEqual([
      { red: "instagram", nivel: "bajo", valor: -1 },
      { red: "linkedin", nivel: "alto", valor: 0.5 },
    ])
  })
})
```

`tests/integration/motor-semanal.test.ts`, in «finishes with zero ideas, the upload report and no Claude call when there are no topics»:

```ts
      queSubir: { unSoloAutor: [], pilaresSinMaterial: expect.any(Array), interes: [] },
```

- [ ] **Step 2: Run them red**

Run: `pnpm test tests/unit/motor-puntaje.test.ts`, then `pnpm test:db tests/integration/motor-interes.test.ts`, then `pnpm test:db tests/integration/motor-semanal.test.ts`
Expected: FAIL (no third argument, no `interes`, `leerInteresDelMotor` not exported).

- [ ] **Step 3: Implement**

`lib/motor/datos.ts`:

```ts
import { z } from "zod"
import { NIVELES_DE_INTERES, type NivelDeInteres } from "@/lib/dominio/interes"
import { REDES, type Red } from "@/lib/dominio/pilares"

/** Change 3c: a topic's current interest in one network, as `interes_con_peso` computes it. */
export interface InteresDelMotor {
  red: Red
  nivel: NivelDeInteres
  valor: number
}

const FilaDeInteres = z.object({
  tema_id: z.string(),
  red: z.enum(REDES),
  nivel: z.enum(NIVELES_DE_INTERES),
  // numeric may arrive as a string through PostgREST.
  valor: z.union([z.number(), z.string()]).transform(Number),
})

/** Every live rated topic's current value per network (service_role passes `ritmos_de_interes`' gate). */
export async function leerInteresDelMotor(db: Db): Promise<Map<string, InteresDelMotor[]>> {
  const filas = await leerTodo("No pude leer el interés de los temas", (a, b) =>
    db.rpc("interes_con_peso").order("tema_id").order("red").range(a, b),
  )
  const interes = new Map<string, InteresDelMotor[]>()
  for (const cruda of filas) {
    const f = FilaDeInteres.parse(cruda)
    interes.set(f.tema_id, [...(interes.get(f.tema_id) ?? []), { red: f.red, nivel: f.nivel, valor: f.valor }])
  }
  return interes
}
```

`lib/motor/puntaje.ts` (import `type InteresDelMotor` from `./datos`, `type NivelDeInteres` from `@/lib/dominio/interes`, `type Red` from `@/lib/dominio/pilares`):

```ts
/** The topic's highest current value across networks; an unrated topic counts as 0, as «medio» (decision 5). */
const valorParaSubir = (interes: readonly InteresDelMotor[] = []): number =>
  interes.length === 0 ? 0 : Math.max(...interes.map((i) => i.valor))

/** The network with the highest absolute value; ties go to LinkedIn. */
function interesMasFuerte(interes: readonly InteresDelMotor[] = []): { nivel: NivelDeInteres; red: Red } | null {
  let mejor: InteresDelMotor | null = null
  for (const i of interes) {
    const masFuerte = mejor === null || Math.abs(i.valor) > Math.abs(mejor.valor)
    const empataEnLinkedin = mejor !== null && Math.abs(i.valor) === Math.abs(mejor.valor) && i.red === "linkedin"
    if (masFuerte || empataEnLinkedin) mejor = i
  }
  return mejor ? { nivel: mejor.nivel, red: mejor.red } : null
}

export function reporteQueSubir(
  temas: TemaDelMotor[],
  activos: readonly Pick<DatosDePilar, "slug">[],
  interes: ReadonlyMap<string, readonly InteresDelMotor[]> = new Map(),
): {
  unSoloAutor: string[]
  pilaresSinMaterial: string[]
  /** Change 3c: the mark of each listed topic with a current rating, stored with the run (old runs have none). */
  interes: { nombre: string; nivel: NivelDeInteres; red: Red }[]
} {
  const elegidos = temas
    .filter((t) => t.autores === 1 && t.afirmaciones >= AFIRMACIONES_MINIMAS_UN_SOLO_AUTOR)
    .sort(
      (x, y) =>
        valorParaSubir(interes.get(y.tema_id)) - valorParaSubir(interes.get(x.tema_id)) ||
        y.afirmaciones - x.afirmaciones ||
        porId(x.tema_id, y.tema_id),
    )
    .slice(0, MAXIMO_UN_SOLO_AUTOR)
  // A pillar has material when it is some topic's main pillar (spec 2026-11-04). Slugs, not names: the ingesta's
  // Semana names them from `categorias` and drops retired ones (amendment 13).
  const conMaterial = new Set(temas.flatMap((t) => t.pilares))
  return {
    unSoloAutor: elegidos.map((t) => t.nombre),
    pilaresSinMaterial: activos.filter((p) => !conMaterial.has(p.slug)).map((p) => p.slug),
    interes: elegidos.flatMap((t) => {
      const marca = interesMasFuerte(interes.get(t.tema_id))
      return marca ? [{ nombre: t.nombre, ...marca }] : []
    }),
  }
}
```

`lib/motor/semanal.ts`, in `trabajar` (import `leerInteresDelMotor`, `type InteresDelMotor` from `@/lib/motor/datos`):

```ts
  const datos = await leerDatosDelMotor(db, { hoy: semana })
  // Change 3c: interest only orders and marks «Qué subir después»; without it the run goes on in the old order.
  const interes = await leerInteresDelMotor(db).catch((error: unknown) => {
    console.error("No pude leer el interés de los temas para «Qué subir después»; ordeno sin él", error)
    return new Map<string, InteresDelMotor[]>()
  })
  const queSubir = reporteQueSubir(
    datos.temas,
    pilaresDeRedes(await leerPilares(db)).filter((p) => !p.esCapa),
    interes,
  )
```

- [ ] **Step 4: Run green**

Run: `pnpm test tests/unit/motor-puntaje.test.ts`, `pnpm test:db tests/integration/motor-interes.test.ts`, `pnpm test:db tests/integration/motor-semanal.test.ts`, `pnpm type`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/motor/datos.ts lib/motor/puntaje.ts lib/motor/semanal.ts tests/unit/motor-puntaje.test.ts tests/integration/motor-interes.test.ts tests/integration/motor-semanal.test.ts
git commit -m "Order «Qué subir después» by current interest and store its marks (3c)

Runs in Trigger (motor-semanal): needs a Trigger deploy.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 14: The Semana shows the marks

**Files:**
- Modify: `lib/dominio/biblioteca/semana.ts` (`TemaParaSubir`, `temasParaSubir`)
- Modify: `lib/datos/semana.ts` (`Resumen`, `leerQueSubir`)
- Modify: `app/(app)/biblioteca/semana/vista-de-semana.tsx` (`QueSubir`)
- Test: `tests/unit/biblioteca-semana.test.ts`, `tests/unit/biblioteca-semana-vista.test.tsx`, `tests/integration/datos-semana.test.ts` (add cases)

- [ ] **Step 1: Write the failing tests**

`tests/unit/biblioteca-semana.test.ts`:

```ts
it("attaches each topic's stored interest mark, and none to an unrated one (3c)", () => {
  const ids = new Map([["Duelo", "id-duelo"]])
  expect(
    temasParaSubir(["Duelo", "Pareja"], ids, [{ nombre: "Duelo", nivel: "alto", red: "linkedin" }]),
  ).toEqual([
    { nombre: "Duelo", id: "id-duelo", interes: { nivel: "alto", red: "linkedin" } },
    { nombre: "Pareja", id: null },
  ])
})
```

`tests/unit/biblioteca-semana-vista.test.tsx`, in `describe("QueSubir", …)`:

```tsx
it("shows a topic's current interest next to it, and nothing for an unrated one (3c)", () => {
  render(
    <QueSubir
      queSubir={{
        ...QUE_SUBIR,
        unSoloAutor: [
          { nombre: "Descanso digital", id: null, interes: { nivel: "alto", red: "linkedin" } },
          { nombre: "Sueño y pantallas", id: null },
        ],
      }}
    />,
  )
  const items = screen.getAllByRole("listitem")
  expect(items[0]).toHaveTextContent("Descanso digital")
  expect(within(items[0] as HTMLElement).getByText("Alto en LinkedIn")).toBeInTheDocument()
  expect(items[1]).not.toHaveTextContent(/en (LinkedIn|Instagram)/)
})
```

`tests/integration/datos-semana.test.ts`, next to «reads what to upload…»:

```ts
it("reads the stored interest marks; a summary without them reads with none (3c)", async () => {
  await corrida("2026-11-08", {
    resumen: {
      ideas: 0,
      queSubir: {
        unSoloAutor: [`Solo ${SUFIJO}`],
        pilaresSinMaterial: [],
        interes: [{ nombre: `Solo ${SUFIJO}`, nivel: "bajo", red: "instagram" }],
      },
    },
  })
  expect((await leerSemana(coni)).queSubir?.unSoloAutor).toEqual([
    { nombre: `Solo ${SUFIJO}`, id: solo, interes: { nivel: "bajo", red: "instagram" } },
  ])
})
```

(The existing «reads what to upload…» case, whose summary has no `interes`, stays as it is and proves old summaries read with no marks.)

- [ ] **Step 2: Run them red**

Run: `pnpm test tests/unit/biblioteca-semana.test.ts tests/unit/biblioteca-semana-vista.test.tsx`, then `pnpm test:db tests/integration/datos-semana.test.ts`
Expected: the new cases FAIL.

- [ ] **Step 3: Implement**

`lib/dominio/biblioteca/semana.ts`:

```ts
import type { NivelDeInteres } from "@/lib/dominio/interes"

export interface MarcaDeSubir {
  nivel: NivelDeInteres
  red: Red
}

export interface TemaParaSubir {
  nombre: string
  id: string | null
  /** Change 3c: her strongest current interest when the run was written; absent when unrated or in an older run. */
  interes?: MarcaDeSubir
}

/** The engine stores topic names: each keeps its place, with a link only when a topic of that name still exists. */
export function temasParaSubir(
  nombres: readonly string[],
  ids: ReadonlyMap<string, string>,
  marcas: readonly ({ nombre: string } & MarcaDeSubir)[] = [],
): TemaParaSubir[] {
  return nombres.map((nombre) => {
    const marca = marcas.find((m) => m.nombre === nombre)
    return {
      nombre,
      id: ids.get(nombre) ?? null,
      ...(marca ? { interes: { nivel: marca.nivel, red: marca.red } } : {}),
    }
  })
}
```

`lib/datos/semana.ts` (import `NIVELES_DE_INTERES` from `@/lib/dominio/interes`, `REDES` from `@/lib/dominio/pilares`):

```ts
const Resumen = z.object({
  ideas: z.number().catch(0),
  manual: z.boolean().catch(false),
  queSubir: z
    .object({
      unSoloAutor: z.array(z.string()),
      pilaresSinMaterial: z.array(z.string()),
      // Change 3c: a run written before 3c has no marks; one of another shape reads as none.
      interes: z
        .array(z.object({ nombre: z.string(), nivel: z.enum(NIVELES_DE_INTERES), red: z.enum(REDES) }))
        .catch([]),
    })
    .nullable()
    .catch(null),
})
```

and in `leerQueSubir` the parameter type gains `interes` and the call becomes `temasParaSubir(crudo.unSoloAutor, ids, crudo.interes)`.

`vista-de-semana.tsx`, the single-author list item (import `marcaDeInteres` from `@/lib/dominio/interes-con-peso`):

```tsx
              <li key={tema.nombre} className="flex flex-wrap items-baseline gap-x-2">
                {tema.id === null ? (
                  tema.nombre
                ) : (
                  <Link href={hrefDeTema(tema.id)} className="text-tinta underline decoration-1 underline-offset-4">
                    {tema.nombre}
                  </Link>
                )}
                {tema.interes ? <span className="text-meta text-apagado">{marcaDeInteres(tema.interes)}</span> : null}
              </li>
```

- [ ] **Step 4: Run green**

Run: `pnpm test tests/unit/biblioteca-semana.test.ts tests/unit/biblioteca-semana-vista.test.tsx tests/unit/biblioteca-pagina-semana.test.tsx && pnpm test:db tests/integration/datos-semana.test.ts && pnpm type`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/dominio/biblioteca/semana.ts lib/datos/semana.ts "app/(app)/biblioteca/semana/vista-de-semana.tsx" tests/unit/biblioteca-semana.test.ts tests/unit/biblioteca-semana-vista.test.tsx tests/integration/datos-semana.test.ts
git commit -m "Show each topic's current interest in «Qué subir después» (3c)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 15: End to end

**Files:**
- Create: `tests/e2e/se-apaga-escena.ts`
- Create: `tests/e2e/biblioteca-se-apaga.spec.ts` (phone, `app`)
- Create: `tests/e2e/biblioteca-anclas.escritorio.ts` (desktop, `escritorio`)
- Modify: `tests/e2e/ajustes.spec.ts` (reset the rhythms in `limpiar`, one new test)

- [ ] **Step 1: Write the scene and the tests**

`tests/e2e/se-apaga-escena.ts`:

```ts
import { pool } from "../integration/db"
import { texto, vec } from "../integration/huellas-comun"
import { vaciarBiblioteca } from "./biblioteca-escena"

/** Every topic of this scene starts with it: the cleanup deletes them by it, whatever a failed run left. */
const PREFIJO = "E2E 3c"
export const SE_APAGA = `${PREFIJO} Se apaga`
export const FIRME = `${PREFIJO} Firme`

async function tema(nombre: string, v: readonly number[]): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    "insert into public.temas (nombre, descripcion, centroide) values ($1, 'd', $2::extensions.vector) returning id",
    [nombre, texto(v)],
  )
  const id = rows[0]?.id
  if (!id) throw new Error(`La escena no creó el tema ${nombre}`)
  return id
}

/**
 * Change 3c's scene, alone in the Biblioteca: «Se apaga» rated «alto» in LinkedIn 100 days ago (rhythm 3: weight 0.46,
 * «hace 3 meses») and «Firme» rated «alto» today. Fewer than 10 ratings, so no guesses: the week's batch is exactly
 * «Se apaga».
 */
export async function sembrarSeApaga(): Promise<{ seApaga: string; firme: string }> {
  await vaciarSeApaga()
  await vaciarBiblioteca()
  await pool.query(
    "delete from public.temas t where not exists (select 1 from public.afirmaciones f where f.tema_id = t.id)",
  )
  const { rows: otros } = await pool.query<{ nombre: string }>("select nombre from public.temas")
  if (otros.length > 0)
    throw new Error(`La escena de 3c encontró otros temas: ${otros.map((t) => t.nombre).join(", ")}`)
  const seApaga = await tema(SE_APAGA, vec({ 0: 1 }))
  const firme = await tema(FIRME, vec({ 1: 1 }))
  await pool.query(
    `insert into public.tema_calificaciones (tema_id, red, nivel, origen, creada_en)
     values ($1, 'linkedin', 'alto', 'temas', now() - interval '100 days'), ($2, 'linkedin', 'alto', 'temas', now())`,
    [seApaga, firme],
  )
  return { seApaga, firme }
}

/** The scene's topics (ratings, anchors and batch items cascade), every batch, and the rhythms back to 3. */
export async function vaciarSeApaga(): Promise<void> {
  await pool.query("delete from public.lotes_de_preguntas")
  await pool.query("delete from public.temas where nombre like $1", [`${PREFIJO} %`])
  await pool.query("update public.ajustes set ritmo_interes_instagram = 3, ritmo_interes_linkedin = 3")
}

export async function ultimaCalificacion(temaId: string): Promise<{ nivel: string; origen: string } | null> {
  const { rows } = await pool.query<{ nivel: string; origen: string }>(
    `select nivel, origen from public.tema_calificaciones
      where tema_id = $1 and red = 'linkedin' order by creada_en desc, id desc limit 1`,
    [temaId],
  )
  return rows[0] ?? null
}

export async function anclado(temaId: string): Promise<boolean> {
  const { rows } = await pool.query("select 1 from public.tema_anclas where tema_id = $1 and red = 'linkedin'", [
    temaId,
  ])
  return rows.length > 0
}
```

`tests/e2e/biblioteca-se-apaga.spec.ts`:

```ts
import { expect, test } from "@playwright/test"
import { bloquearRedExterna, revisarConAxe } from "./ayudas"
import { SE_APAGA, sembrarSeApaga, ultimaCalificacion, vaciarSeApaga } from "./se-apaga-escena"

let seApaga: string

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  ;({ seApaga } = await sembrarSeApaga())
})

test.afterEach(() => vaciarSeApaga())

test("a fading «alto» reaches Inicio and the questions; «Sí, me sigue interesando» clears it", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByText("Tengo 1 tema para preguntarte")).toBeVisible()
  await page.getByRole("link", { name: "Responder", exact: true }).click()
  await expect(page).toHaveURL(/\/biblioteca\/temas\/preguntas$/)

  const tarjeta = page.getByRole("article", { name: `¿Te sigue interesando ${SE_APAGA} en LinkedIn?` })
  await expect(tarjeta.getByText("Lo calificaste alto hace 3 meses.")).toBeVisible()
  expect(await revisarConAxe(page, "pregunta de un tema que se apaga")).toEqual([])
  await page.waitForLoadState("networkidle")

  await tarjeta.getByRole("button", { name: "Sí, me sigue interesando" }).click()
  await expect.poll(() => ultimaCalificacion(seApaga)).toEqual({ nivel: "alto", origen: "confirmacion" })
  await expect(tarjeta.getByText("Respondida", { exact: true })).toBeFocused()
  await expect(
    page.getByRole("status").filter({ hasText: "Listo por esta semana. Las próximas llegan el lunes." }),
  ).toBeVisible()

  await page.goto("/")
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  await expect(page.getByText(/temas? para preguntarte/)).toHaveCount(0)
})
```

`tests/e2e/biblioteca-anclas.escritorio.ts`:

```ts
import { expect, test } from "@playwright/test"
import { bloquearRedExterna, revisarConAxe } from "./ayudas"
import { anclado, SE_APAGA, sembrarSeApaga, vaciarSeApaga } from "./se-apaga-escena"

// Runs only in the `escritorio` project (1280 px), and checks the panel at 1024 and 768 too.
let seApaga: string

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  ;({ seApaga } = await sembrarSeApaga())
})

test.afterEach(() => vaciarSeApaga())

test("the panel says a topic is fading, anchors it and releases it; the row's mark follows", async ({ page }) => {
  await page.goto(`/biblioteca/temas?red=linkedin&t=${seApaga}`)
  const panel = page.getByRole("region", { name: SE_APAGA })
  const fila = page.getByRole("table", { name: "Temas" }).getByRole("row", { name: new RegExp(SE_APAGA) })
  await expect(panel.getByText("Se está apagando: lo calificaste hace 3 meses")).toBeVisible()
  await expect(fila.getByText("Se apaga", { exact: true })).toBeVisible()
  expect(await revisarConAxe(page, "temas con un tema que se apaga")).toEqual([])
  await page.waitForLoadState("networkidle")

  await panel.getByRole("button", { name: "Anclar en LinkedIn" }).click()
  await expect.poll(() => anclado(seApaga)).toBe(true)
  await expect(panel.getByText("Anclado", { exact: true })).toBeVisible()
  await expect(fila.getByText("Anclado", { exact: true })).toBeVisible()
  await expect(panel.getByText(/Se está apagando/)).toHaveCount(0)

  for (const ancho of [1024, 768]) {
    await page.setViewportSize({ width: ancho, height: 900 })
    await expect(panel.getByRole("button", { name: "Soltar en LinkedIn" })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  }
  await page.setViewportSize({ width: 1280, height: 900 })

  await panel.getByRole("button", { name: "Soltar en LinkedIn" }).click()
  await expect.poll(() => anclado(seApaga)).toBe(false)
  await expect(panel.getByRole("button", { name: "Anclar en LinkedIn" })).toBeVisible()
})
```

`tests/e2e/ajustes.spec.ts`: append `, ritmo_interes_instagram = 3, ritmo_interes_linkedin = 3` to the `update public.ajustes set …` of `limpiar`, then add:

```ts
test("she changes the interest rhythm of a network, and can undo it", async ({ page }) => {
  await page.goto("/ajustes")
  await expect(page.getByRole("heading", { name: "Tu interés" })).toBeVisible()
  const linkedin = page.getByRole("combobox", { name: "Ritmo de LinkedIn" })
  await linkedin.selectOption("6")
  await expect.poll(async () => (await ajustes()).ritmo_interes_linkedin).toBe(6)
  await expect((await ajustes()).ritmo_interes_instagram).toBe(3)
  await page.getByRole("button", { name: "Deshacer" }).click()
  await expect.poll(async () => (await ajustes()).ritmo_interes_linkedin).toBe(3)
})
```

- [ ] **Step 2: Run them**

Run, one at a time:
`pnpm exec playwright test tests/e2e/biblioteca-se-apaga.spec.ts --project=app`
`pnpm exec playwright test tests/e2e/biblioteca-anclas.escritorio.ts --project=escritorio`
`pnpm exec playwright test tests/e2e/ajustes.spec.ts --project=app`
Then the 3a/3b ones, which must still pass: `tests/e2e/biblioteca-preguntas.spec.ts --project=app`, `tests/e2e/biblioteca-adivinanza.escritorio.ts --project=escritorio`, `tests/e2e/biblioteca-interes.spec.ts --project=app`, `tests/e2e/biblioteca-interes.escritorio.ts --project=escritorio`.
Expected: PASS. The «Tu interés» section changes Ajustes' captures (`capturar(page, "ajustes-editar")` and any other Ajustes capture): look at the new image, and only if it is right update those baselines (`--update-snapshots` on `ajustes.spec.ts` alone) and list them in the PR.

- [ ] **Step 3: Commit**

```bash
git add tests/e2e/se-apaga-escena.ts tests/e2e/biblioteca-se-apaga.spec.ts tests/e2e/biblioteca-anclas.escritorio.ts tests/e2e/ajustes.spec.ts <updated Ajustes baselines>
git commit -m "Cover fading interest, anchors and the rhythm end to end (3c)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 16: Final verification and rollout

- [ ] **Step 1: Whole suite**

Run, in order: `pnpm type`, `pnpm lint`, the `"use client"` check (`for f in $(rg -l '^"use client"' app components); do head -1 "$f" | grep -q '"use client"' || echo "$f"; done` prints nothing), `pnpm test:run`, and one at a time `pnpm test:db` on: `anclas-y-ritmo`, `interes-con-peso`, `interes-con-peso-datos`, `preguntas-de-interes`, `preguntas-de-interes-datos`, `adivinar-interes`, `interes-adivinado-datos`, `tema-calificaciones`, `interes`, `fusiones`, `taller-sugerencias-datos`, `taller-panel`, `taller-sugerencias`, `motor-interes`, `motor-semanal`, `datos-semana`. The 3b handover notes that `atribucion-tareas` also fails on main (cost); run it and confirm it fails the same way on `main`, not because of this branch.

Render with the local server and Coni's cookie, all 200: `/`, `/biblioteca/temas?red=linkedin`, `/biblioteca/temas?red=instagram`, a topic page, `/biblioteca/temas/preguntas`, `/biblioteca/taller`, `/biblioteca/semana`, `/ajustes`. At 768, 1024 and 1280 look at Temas with the panel open, the topic page, the questions page (two columns from 1024) and Ajustes (two columns): no horizontal scroll, controls visible.

`rg -n '[–—]'` over every changed file prints nothing.

- [ ] **Step 2: Docs**

Amend the spec with a «Deviations» section for anything that changed while building (for example the anchor count through `tema_interes_vigente`, the accessible names «Anclar en LinkedIn», the 30-day months, `queSubir.interes`). Add the 3c section to `docs/TRASPASO.md` in a docs PR after the merge (migrations up to `20261219000200`; issue #25 closed).

- [ ] **Step 3: Rollout** (pre-authorized only if: issue #25 on the board, CI green and re-checked right before merge, review done, dry-run shows only the three migrations; the Trigger deploy needs Federico's explicit OK)

1. `supabase db push --linked --dry-run`: only `20261219000100`, `20261219000150` and `20261219000200`.
2. `supabase db push --linked --yes`.
3. Read-only check on prod: `select * from public.interes_con_peso() limit 5;` runs; `select ritmo_interes_instagram, ritmo_interes_linkedin from public.ajustes;` is 3 and 3; `select count(*) from public.tema_anclas;` is 0; `select pg_get_function_result('public.preguntas_de_la_semana()'::regprocedure);` lists `tipo` and `renovado_en`.
4. Merge right away (the new return type of `preguntas_de_la_semana` is read by the old app until the deploy; see Notes, point 8) with `gh pr merge --squash --match-head-commit <sha>`.
5. Confirm Vercel has a production deployment for the merge commit (`gh api "repos/WAV-WaAreVision/estudio-coni/commits/<sha>/statuses"`), then curl `/biblioteca/temas/preguntas` and `/ajustes` on production (200 behind the session redirect) and grep the deployed HTML of `/ajustes` for «Tu interés» with Coni's session if available. If there is no deployment, ask Federico before deploying by hand.
6. Ask Federico for the Trigger deploy: «3c changes the weekly motor (`lib/motor/datos.ts`, `puntaje.ts`, `semanal.ts`): "Qué subir después" ordered by current interest, with marks. ¿Despliego Trigger?». Only with his OK: deploy from `main` at the merge commit, then confirm the new version in the Trigger dashboard (`mcp__trigger__list_deploys`). Until then the Semana keeps the old order and shows no marks.
7. Move issue #25 to Done on the board and close it (3c is its last part).
