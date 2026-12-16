# Change 3a «Mi territorio de interés»: rate topics per network. Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Coni rates each topic «Alto», «Medio» or «Bajo» per network in Temas (topic page, list cards, desktop table and side panel), filters Temas by that interest, and the Taller's weekly suggestions weigh it (30/30/25/15).

**Architecture:** An append-only table `tema_calificaciones` (one row per tap, `sin` included) with a view of the current level per topic and network, written only through the security definer `calificar_tema`. A trigger on `fusiones` makes ratings follow a merge and its undo, so the three merge functions stay untouched. A pure domain module (`lib/dominio/interes.ts`) holds levels, copy and counting; one reader (`lib/datos/interes.ts`) feeds Temas, the topic page and the Taller; one client control (`CalificarInteres`) is reused on every surface with optimistic state and an undo toast.

**Tech Stack:** Next.js 16 App Router, TypeScript strict, Zod, Supabase (Postgres, RLS, security definer SQL), Vitest (unit and integration), Playwright (`app` phone project and `escritorio` desktop project), Biome.

**Spec:** `docs/superpowers/specs/2026-12-16-territorio-3a-design.md` (approved by Federico on 16-12-2026). Issue #25 stays open: 3b and 3c follow.

---

## Rules for whoever runs this plan

- One PR for the whole change, on a branch `feat/territorio-3a` cut from `origin/main` in its own worktree. TDD: every task starts with a failing test, then the minimum code, then the passing run, then one commit. Stage files **by name**, never `git add -A`.
- Commit messages in English, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Never read `.env*` files. Never run `supabase db reset`: apply migrations locally with `supabase migration up`. Regenerate types with `pnpm db:types` after each migration.
- Biome in safe mode only (`pnpm lint`, or `pnpm exec biome check --write <files>`), never `--unsafe`. After any Biome write, check that line 1 of every touched client file is still `"use client"`.
- No `any`, no `@ts-expect-error`, no silent `catch` (every catch logs or rethrows), no hex colours (DESIGN.md tokens only).
- Copy in Chilean Spanish with tú, no em dashes (U+2014) and no en dashes (U+2013) in anything Coni reads.
- Integration files run one at a time: `pnpm test:db <file>`. E2E specs run one at a time: `pnpm exec playwright test <file> --project=app` (phone) or `--project=escritorio` for `*.escritorio.ts`. E2E is not in CI: run it locally.
- 1rem is 17px in this app (html at 106.25%); media queries still use 16px (md 768, lg 1024, xl 1280).

## File structure

| File | Status | Responsibility |
|---|---|---|
| `supabase/migrations/20261217000100_tema_calificaciones.sql` | Create | Table, current-rating helper, view, RLS, `calificar_tema` |
| `supabase/migrations/20261217000200_calificaciones_siguen_la_fusion.sql` | Create | Trigger on `fusiones`: ratings follow a merge and its undo |
| `lib/supabase/database.types.ts` | Regenerate | `pnpm db:types` |
| `lib/dominio/interes.ts` | Create | Levels, values, copy, next level on tap, date line, announcement, per-network levels, counts |
| `lib/datos/interes.ts` | Create | `leerInteres(db, { red?, tema? })`: the only reader of `tema_interes_vigente` |
| `lib/acciones/interes.ts` | Create | `CalificacionDeTema` schema and `calificarTema` |
| `app/(app)/biblioteca/acciones.ts` | Modify | `calificarTemaAccion` |
| `lib/dominio/taller/sugerencias.ts` | Modify | Per-network interest, new weights, reason «y los dos te interesan mucho» |
| `lib/datos/taller.ts` | Modify | `leerTemasParaSugerir` fills interest, logs and goes on without it on failure |
| `lib/dominio/biblioteca/fila-de-temas.ts` | Modify | `?interes=` filter, its toggle, filtering and counts |
| `app/(app)/biblioteca/temas/calificar-interes.tsx` | Create | Client control: three chips, optimistic, undo toast, announcement |
| `app/(app)/biblioteca/temas/[id]/interes-del-tema.tsx` | Create | Topic page section «Tu interés» |
| `app/(app)/biblioteca/temas/[id]/page.tsx` | Modify | Reads the topic's ratings, shows the section in the panel column |
| `app/(app)/biblioteca/temas/page.tsx` | Modify | Reads the network's ratings, filters, passes them down |
| `app/(app)/biblioteca/temas/tarjeta-de-tema.tsx` | Modify | Phone card with the control |
| `app/(app)/biblioteca/temas/tabla-de-temas.tsx` | Modify | «Interés» column from xl; read-only line below xl |
| `app/(app)/biblioteca/temas/panel-de-tema.tsx` | Modify | Side panel with the control at every desktop width |
| `app/(app)/biblioteca/temas/mas-filtros-de-temas.tsx` | Modify | «Interés» options with counts |
| `tests/integration/tema-calificaciones.test.ts` | Create | SQL: rating, history, permissions, view, merge and undo |
| `tests/integration/interes.test.ts` | Create | Reader and action against the local database |
| `tests/integration/taller-sugerencias-datos.test.ts` | Modify | Interest per network in the Taller's read |
| `tests/unit/interes.test.ts` | Create | Domain module |
| `tests/unit/taller-sugerir.test.ts`, `tests/unit/taller-razones.test.ts` | Modify | Weights, network per pair, reason |
| `tests/unit/biblioteca-fila-de-temas.test.ts` | Modify | Filter |
| `tests/unit/biblioteca-calificar-interes.test.tsx` | Create | Client control |
| `tests/unit/biblioteca-pagina-temas.test.tsx` | Modify | Pages pass ratings and filter |
| `tests/unit/biblioteca-filtros-de-temas-pantalla.test.tsx` | Modify | «Más filtros» with «Interés» |
| `tests/e2e/biblioteca-interes.spec.ts` | Create | Phone flow and 375px fit |
| `tests/e2e/biblioteca-interes.escritorio.ts` | Create | 768/1024/1280 with axe |
| `tests/e2e/biblioteca-autores-temas.escritorio.ts` | Modify | Column header list gains «Interés» at 1280 |
| 5 visual baselines | Regenerate | Temas and topic page, phone and desktop |

---

### Task 1: Ratings table, view and `calificar_tema`

**Files:**
- Create: `supabase/migrations/20261217000100_tema_calificaciones.sql`
- Regenerate: `lib/supabase/database.types.ts`
- Test: `tests/integration/tema-calificaciones.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// tests/integration/tema-calificaciones.test.ts
import type pg from "pg"
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest"
import { asumir, como, comoConi, comoMantenedor, comoOtra, comoPostgres, fallaCon, pool } from "./db"
import { limpiarFusiones, tema, vec } from "./fusiones-comun"

afterAll(() => pool.end())
beforeEach(limpiarFusiones)
afterEach(limpiarFusiones)

const calificar = (c: pg.PoolClient, temaId: string, red: string, nivel: string) =>
  c.query("select public.calificar_tema($1, $2, $3)", [temaId, red, nivel])

async function historial(c: pg.PoolClient, temaId: string, red: string): Promise<string[]> {
  await asumir(c, comoPostgres)
  const { rows } = await c.query<{ nivel: string; origen: string }>(
    "select nivel, origen from public.tema_calificaciones where tema_id = $1 and red = $2 order by creada_en, id",
    [temaId, red],
  )
  return rows.map((r) => `${r.nivel}:${r.origen}`)
}

async function vigente(c: pg.PoolClient, temaId: string, red: string): Promise<string | null> {
  await asumir(c, comoPostgres)
  const { rows } = await c.query<{ nivel: string }>(
    "select nivel from public.tema_interes_vigente where tema_id = $1 and red = $2",
    [temaId, red],
  )
  return rows[0]?.nivel ?? null
}

describe("calificar_tema", () => {
  it("keeps every tap as history and the view shows the latest level per network", async () => {
    const t = await tema("Carga mental", vec({ 0: 1 }))
    await como(comoConi, async (c) => {
      await calificar(c, t, "linkedin", "alto")
      await calificar(c, t, "linkedin", "bajo")
      await calificar(c, t, "instagram", "medio")
      expect(await historial(c, t, "linkedin")).toEqual(["alto:temas", "bajo:temas"])
      expect(await vigente(c, t, "linkedin")).toBe("bajo")
      expect(await vigente(c, t, "instagram")).toBe("medio")
    })
  })

  it("writes nothing when she taps the level she already has, also «sin» with no rating", async () => {
    const t = await tema("Carga mental", vec({ 0: 1 }))
    await como(comoConi, async (c) => {
      await calificar(c, t, "linkedin", "sin")
      await calificar(c, t, "linkedin", "medio")
      await asumir(c, comoConi)
      await calificar(c, t, "linkedin", "medio")
      expect(await historial(c, t, "linkedin")).toEqual(["medio:temas"])
    })
  })

  it("removes a rating with a «sin» row the view leaves out", async () => {
    const t = await tema("Carga mental", vec({ 0: 1 }))
    await como(comoConi, async (c) => {
      await calificar(c, t, "linkedin", "alto")
      await calificar(c, t, "linkedin", "sin")
      expect(await historial(c, t, "linkedin")).toEqual(["alto:temas", "sin:temas"])
      expect(await vigente(c, t, "linkedin")).toBeNull()
    })
  })

  it("is only Coni's: WAV and another account are refused with solo_coni", async () => {
    const t = await tema("Carga mental", vec({ 0: 1 }))
    for (const sesion of [comoMantenedor, comoOtra]) {
      await como(sesion, async (c) => {
        const error = await fallaCon(c, "select public.calificar_tema($1, 'linkedin', 'alto')", [t])
        expect([error.code, error.message]).toEqual(["42501", "solo_coni"])
      })
    }
  })

  it("refuses a merged or missing topic with tema_no_disponible, and values outside the checks", async () => {
    const ganador = await tema("Ganador", vec({ 0: 1 }))
    const fusionado = await tema("Fusionado", vec({ 0: 1 }), { fusionado: ganador })
    await como(comoConi, async (c) => {
      for (const id of [fusionado, "00000000-0000-4000-8000-000000000000"]) {
        const error = await fallaCon(c, "select public.calificar_tema($1, 'linkedin', 'alto')", [id])
        expect([error.code, error.message]).toEqual(["P0002", "tema_no_disponible"])
      }
      expect((await fallaCon(c, "select public.calificar_tema($1, 'tiktok', 'alto')", [ganador])).message).toBe(
        "red_invalida",
      )
      expect((await fallaCon(c, "select public.calificar_tema($1, 'linkedin', 'mucho')", [ganador])).message).toBe(
        "nivel_invalido",
      )
    })
  })

  it("lets Coni and WAV read, never write directly; the view hides merged topics", async () => {
    const vivo = await tema("Vivo", vec({ 0: 1 }))
    const fusionado = await tema("Fusionado", vec({ 0: 1 }), { fusionado: vivo })
    await pool.query(
      `insert into public.tema_calificaciones (tema_id, red, nivel, origen)
       values ($1, 'linkedin', 'alto', 'temas'), ($2, 'linkedin', 'bajo', 'temas')`,
      [vivo, fusionado],
    )
    for (const sesion of [comoConi, comoMantenedor]) {
      await como(sesion, async (c) => {
        expect((await c.query("select tema_id from public.tema_calificaciones")).rows).toHaveLength(2)
        expect((await c.query("select tema_id from public.tema_interes_vigente")).rows).toEqual([{ tema_id: vivo }])
        const error = await fallaCon(
          c,
          "insert into public.tema_calificaciones (tema_id, red, nivel, origen) values ($1, 'linkedin', 'alto', 'temas')",
          [vivo],
        )
        expect(error.code).toBe("42501")
      })
    }
    await como(comoOtra, async (c) => {
      expect((await c.query("select 1 from public.tema_calificaciones")).rows).toEqual([])
    })
  })

  it("goes away with its topic", async () => {
    const t = await tema("Se borra", vec({ 0: 1 }))
    await pool.query(
      "insert into public.tema_calificaciones (tema_id, red, nivel, origen) values ($1, 'linkedin', 'alto', 'temas')",
      [t],
    )
    await pool.query("delete from public.temas where id = $1", [t])
    expect((await pool.query("select 1 from public.tema_calificaciones")).rows).toEqual([])
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm test:db tests/integration/tema-calificaciones.test.ts`
Expected: FAIL with `function public.calificar_tema(uuid, unknown, unknown) does not exist` (and `relation "public.tema_calificaciones" does not exist`).

- [ ] **Step 3: Write the migration**

```sql
-- supabase/migrations/20261217000100_tema_calificaciones.sql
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
  -- The share lock keeps a merge from taking the topic away between this check and the insert.
  perform 1 from public.temas where id = p_tema and fusionado_en is null for share;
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
```

- [ ] **Step 4: Apply it and regenerate the types**

Run: `supabase migration up && pnpm db:types`
Expected: `Applying migration 20261217000100_tema_calificaciones.sql...` and `lib/supabase/database.types.ts` gains `tema_calificaciones`, `tema_interes_vigente` and `calificar_tema`.

- [ ] **Step 5: Run the test to verify it passes**

Run: `pnpm test:db tests/integration/tema-calificaciones.test.ts`
Expected: PASS, 7 tests.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20261217000100_tema_calificaciones.sql lib/supabase/database.types.ts tests/integration/tema-calificaciones.test.ts
git commit -m "Add topic interest ratings per network with their history

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Ratings follow a merge and its undo

The three paths that merge (`fusionar_par_de_temas`, `decidir_fusion`, `unir_temas_a_mano`) all end in the same `update public.fusiones set estado = 'aplicada'` (`supabase/migrations/20261112000200_fusionar_con_registro.sql:119-123`), and `deshacer_fusion` ends in `set estado = 'deshecha'` (`supabase/migrations/20261112000400_deshacer_fusion.sql:118`). A trigger on that transition covers all of them without redefining any function.

**Files:**
- Create: `supabase/migrations/20261217000200_calificaciones_siguen_la_fusion.sql`
- Test: `tests/integration/tema-calificaciones.test.ts` (new `describe`)

- [ ] **Step 1: Write the failing test**

Add to the imports of `tests/integration/tema-calificaciones.test.ts`: `comoServicio` from `./db`, and `escenaDeFusion`, `propuesta` from `./fusiones-comun`. Then append:

```ts
async function fusionar(c: pg.PoolClient, ganador: string, perdedor: string): Promise<string> {
  await asumir(c, comoServicio)
  const { rows } = await c.query<{ id: string }>("select public.fusionar_par_de_temas($1, $2) as id", [
    ganador,
    perdedor,
  ])
  return rows[0]?.id ?? ""
}

async function deshacer(c: pg.PoolClient, fusion: string): Promise<void> {
  await asumir(c, comoConi)
  await c.query("select public.deshacer_fusion($1)", [fusion])
}

describe("ratings across a merge", () => {
  it("gives the winner the loser's rating where only the loser had one, and the view drops the loser", async () => {
    const e = await escenaDeFusion()
    await como(comoConi, async (c) => {
      await calificar(c, e.perdedor, "linkedin", "alto")
      await fusionar(c, e.ganador, e.perdedor)
      expect(await historial(c, e.ganador, "linkedin")).toEqual(["alto:fusion"])
      expect(await vigente(c, e.ganador, "linkedin")).toBe("alto")
      expect(await vigente(c, e.perdedor, "linkedin")).toBeNull()
      expect(await historial(c, e.ganador, "instagram")).toEqual([])
    })
  })

  it("keeps the newer of the two: the loser's when it is newer, the winner's own when it is", async () => {
    const e = await escenaDeFusion()
    await como(comoConi, async (c) => {
      await calificar(c, e.ganador, "linkedin", "bajo")
      await calificar(c, e.perdedor, "linkedin", "alto")
      await calificar(c, e.perdedor, "instagram", "medio")
      await calificar(c, e.ganador, "instagram", "alto")
      await fusionar(c, e.ganador, e.perdedor)
      expect(await historial(c, e.ganador, "linkedin")).toEqual(["bajo:temas", "alto:fusion"])
      expect(await historial(c, e.ganador, "instagram")).toEqual(["alto:temas"])
    })
  })

  it("does not bring back a rating the winner removed after the loser's", async () => {
    const e = await escenaDeFusion()
    await como(comoConi, async (c) => {
      await calificar(c, e.perdedor, "linkedin", "alto")
      await calificar(c, e.ganador, "linkedin", "medio")
      await asumir(c, comoConi)
      await calificar(c, e.ganador, "linkedin", "sin")
      await fusionar(c, e.ganador, e.perdedor)
      expect(await vigente(c, e.ganador, "linkedin")).toBeNull()
    })
  })

  it("undoing the merge puts both topics back as they were, adding rows instead of deleting", async () => {
    const e = await escenaDeFusion()
    await como(comoConi, async (c) => {
      await calificar(c, e.ganador, "linkedin", "bajo")
      await calificar(c, e.perdedor, "linkedin", "alto")
      await calificar(c, e.perdedor, "instagram", "medio")
      const fusion = await fusionar(c, e.ganador, e.perdedor)
      await deshacer(c, fusion)
      expect(await historial(c, e.ganador, "linkedin")).toEqual(["bajo:temas", "alto:fusion", "bajo:deshacer_fusion"])
      expect(await historial(c, e.ganador, "instagram")).toEqual(["medio:fusion", "sin:deshacer_fusion"])
      expect(await vigente(c, e.ganador, "linkedin")).toBe("bajo")
      expect(await vigente(c, e.ganador, "instagram")).toBeNull()
      expect(await vigente(c, e.perdedor, "linkedin")).toBe("alto")
      expect(await vigente(c, e.perdedor, "instagram")).toBe("medio")
      const { rows } = await c.query("select distinct fusion_id from public.tema_calificaciones where fusion_id is not null")
      expect(rows).toEqual([{ fusion_id: fusion }])
    })
  })

  it("undoing keeps a rating Coni gave the winner after the merge", async () => {
    const e = await escenaDeFusion()
    await como(comoConi, async (c) => {
      await calificar(c, e.perdedor, "linkedin", "alto")
      const fusion = await fusionar(c, e.ganador, e.perdedor)
      await asumir(c, comoConi)
      await calificar(c, e.ganador, "linkedin", "medio")
      await deshacer(c, fusion)
      expect(await vigente(c, e.ganador, "linkedin")).toBe("medio")
      expect(await historial(c, e.ganador, "linkedin")).toEqual(["alto:fusion", "medio:temas"])
    })
  })

  it("follows the merges Coni decides and the pairs she joins by hand", async () => {
    const e = await escenaDeFusion()
    const id = await propuesta(e.ganador, e.perdedor)
    await como(comoConi, async (c) => {
      await calificar(c, e.perdedor, "instagram", "bajo")
      await c.query("select public.decidir_fusion($1, 'mismo')", [id])
      expect(await vigente(c, e.ganador, "instagram")).toBe("bajo")
    })

    await limpiarFusiones()
    const otra = await escenaDeFusion()
    await pool.query("insert into public.temas_fusion_rechazada (tema_a, tema_b) values ($1, $2)", [
      ...[otra.ganador, otra.perdedor].sort(),
    ])
    await como(comoConi, async (c) => {
      await calificar(c, otra.ganador, "linkedin", "alto")
      await calificar(c, otra.perdedor, "linkedin", "alto")
      await asumir(c, comoConi)
      const { rows } = await c.query<{ id: string }>("select public.unir_temas_a_mano($1, $2) as id", [
        otra.ganador,
        otra.perdedor,
      ])
      await asumir(c, comoPostgres)
      const { rows: fila } = await c.query<{ ganador_id: string }>("select ganador_id from public.fusiones where id = $1", [
        rows[0]?.id,
      ])
      expect(await vigente(c, fila[0]?.ganador_id ?? "", "linkedin")).toBe("alto")
    })
  })
})
```

Note for the runner: `unir_temas_a_mano` picks the winner by live claims, so the test reads `ganador_id` back instead of assuming it.

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm test:db tests/integration/tema-calificaciones.test.ts`
Expected: the 6 new tests FAIL (for example `expected [] to deeply equal [ 'alto:fusion' ]`); the 7 from Task 1 still PASS.

- [ ] **Step 3: Write the migration**

```sql
-- supabase/migrations/20261217000200_calificaciones_siguen_la_fusion.sql
-- Change 3a: a topic's ratings follow its merge and its undo. A trigger on the merge log's state, so
-- fusionar_par_de_temas, decidir_fusion and unir_temas_a_mano stay as they are (they all end setting 'aplicada').

create function public.calificaciones_siguen_la_fusion() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_red text;
  v_perdedor public.tema_calificaciones;
  v_ganador public.tema_calificaciones;
  v_antes text;
begin
  foreach v_red in array array['instagram', 'linkedin'] loop
    v_ganador := public.calificacion_actual(new.ganador_id, v_red);
    if new.estado = 'aplicada' then
      v_perdedor := public.calificacion_actual(new.perdedor_id, v_red);
      -- The newer word wins: the loser's level passes unless the winner's last row (a removal included) is newer.
      if v_perdedor.id is not null and v_perdedor.nivel <> 'sin'
         and (v_ganador.id is null
              or (v_perdedor.creada_en > v_ganador.creada_en and v_perdedor.nivel <> v_ganador.nivel)) then
        insert into public.tema_calificaciones (tema_id, red, nivel, origen, fusion_id)
        values (new.ganador_id, v_red, v_perdedor.nivel, 'fusion', new.id);
      end if;
    elsif v_ganador.fusion_id = new.id and v_ganador.origen = 'fusion' then
      -- Undo: back to the winner's level right before the merge. A rating Coni gave after the merge stays
      -- (Federico, 2026-11-09: the undo never overwrites what she changed since). The loser's rows were never touched.
      select c.nivel into v_antes
        from public.tema_calificaciones c
       where c.tema_id = new.ganador_id and c.red = v_red and c.creada_en < new.aplicada_en
       order by c.creada_en desc, c.id desc
       limit 1;
      insert into public.tema_calificaciones (tema_id, red, nivel, origen, fusion_id)
      values (new.ganador_id, v_red, coalesce(v_antes, 'sin'), 'deshacer_fusion', new.id);
    end if;
  end loop;
  return null;
end $$;
revoke execute on function public.calificaciones_siguen_la_fusion() from public, anon, authenticated;

create trigger calificaciones_siguen_la_fusion
  after update of estado on public.fusiones
  for each row
  when (old.estado is distinct from new.estado and new.estado in ('aplicada', 'deshecha'))
  execute function public.calificaciones_siguen_la_fusion();
```

- [ ] **Step 4: Apply it**

Run: `supabase migration up`
Expected: `Applying migration 20261217000200_calificaciones_siguen_la_fusion.sql...`. No type changes (trigger only): `pnpm db:types && git diff --stat lib/supabase/database.types.ts` prints nothing.

- [ ] **Step 5: Run the tests to verify they pass, and the merge suite still does**

Run: `pnpm test:db tests/integration/tema-calificaciones.test.ts`
Expected: PASS, 13 tests.
Run: `pnpm test:db tests/integration/fusiones.test.ts`
Expected: PASS (unchanged count).

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20261217000200_calificaciones_siguen_la_fusion.sql tests/integration/tema-calificaciones.test.ts
git commit -m "Carry topic ratings through a merge and restore them on undo

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Interest domain module

**Files:**
- Create: `lib/dominio/interes.ts`
- Test: `tests/unit/interes.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// tests/unit/interes.test.ts
import { describe, expect, it } from "vitest"
import {
  anuncioDeInteres,
  contarInteres,
  esNivelDeInteres,
  etiquetaDeInteres,
  lineaDeCalificacion,
  NO_PUDE_GUARDAR_LA_CALIFICACION,
  nivelesEnRed,
  QUITASTE_TU_CALIFICACION,
  siguienteNivel,
  TEMA_NO_DISPONIBLE,
  valorDeInteres,
} from "@/lib/dominio/interes"

const RAYAS = /[\u2013\u2014]/
const ZONA = "America/Santiago"

describe("interest levels", () => {
  it("turns alto, medio and bajo into 1, 0 and -1", () => {
    expect([valorDeInteres("alto"), valorDeInteres("medio"), valorDeInteres("bajo")]).toEqual([1, 0, -1])
  })

  it("knows only the three levels a topic can show", () => {
    expect(["alto", "medio", "bajo"].every(esNivelDeInteres)).toBe(true)
    expect(esNivelDeInteres("sin")).toBe(false)
    expect(esNivelDeInteres(null)).toBe(false)
  })

  it("removes the rating when she taps the marked level, and changes it otherwise", () => {
    expect(siguienteNivel("alto", "alto")).toBe("sin")
    expect(siguienteNivel("alto", "bajo")).toBe("bajo")
    expect(siguienteNivel(null, "medio")).toBe("medio")
  })

  it("dates the rating in Santiago's day, or says it has none", () => {
    // 03:30 UTC on the 17th is still the 16th in Santiago (UTC-3 in December).
    expect(lineaDeCalificacion("2026-12-17T03:30:00Z", ZONA)).toBe("Lo calificaste el 16-12")
    expect(lineaDeCalificacion(null, ZONA)).toBe("Sin calificar")
  })

  it("names the group and announces the level per network", () => {
    expect(etiquetaDeInteres("linkedin")).toBe("Interés en LinkedIn")
    expect(anuncioDeInteres("linkedin", "alto")).toBe("Interés en LinkedIn: alto")
    expect(anuncioDeInteres("instagram", null)).toBe("Interés en Instagram: sin calificar")
  })

  it("keeps the levels of one network and counts each level, unrated topics as «sin»", () => {
    const interes = new Map([
      ["a", { linkedin: { nivel: "alto" as const, creadaEn: "2026-12-16T12:00:00Z" } }],
      ["b", { instagram: { nivel: "bajo" as const, creadaEn: "2026-12-16T12:00:00Z" } }],
    ])
    const niveles = nivelesEnRed(interes, "linkedin")
    expect([...niveles]).toEqual([["a", "alto"]])
    expect(contarInteres([{ id: "a" }, { id: "b" }, { id: "c" }], niveles)).toEqual({ alto: 1, medio: 0, bajo: 0, sin: 2 })
  })

  it("writes its notices without dashes", () => {
    for (const texto of [QUITASTE_TU_CALIFICACION, NO_PUDE_GUARDAR_LA_CALIFICACION, TEMA_NO_DISPONIBLE]) {
      expect(texto).not.toMatch(RAYAS)
    }
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm exec vitest run tests/unit/interes.test.ts`
Expected: FAIL with `Failed to resolve import "@/lib/dominio/interes"`.

- [ ] **Step 3: Write the module**

```ts
// lib/dominio/interes.ts
import { diaLocal } from "./fechas"
import { NOMBRE_DE_RED, type Red } from "./pilares"

/** Change 3a: what Coni can mark on a topic per network. */
export const NIVELES_DE_INTERES = ["alto", "medio", "bajo"] as const
export type NivelDeInteres = (typeof NIVELES_DE_INTERES)[number]
/** What `calificar_tema` stores: «sin» removes a rating and keeps the story. */
export const NIVELES_GUARDADOS = ["alto", "medio", "bajo", "sin"] as const
export type NivelGuardado = (typeof NIVELES_GUARDADOS)[number]
/** «Más filtros» › Interés: the three levels and the topics with none. */
export const FILTROS_DE_INTERES = NIVELES_GUARDADOS
export type FiltroDeInteres = NivelGuardado

/** The order of the topic page's rows (spec: «Instagram», «LinkedIn»). */
export const REDES_DEL_INTERES: readonly Red[] = ["instagram", "linkedin"]

export const NOMBRE_DE_NIVEL: Record<NivelDeInteres, string> = { alto: "Alto", medio: "Medio", bajo: "Bajo" }
export const NOMBRE_DE_FILTRO: Record<FiltroDeInteres, string> = { ...NOMBRE_DE_NIVEL, sin: "Sin calificar" }

export const QUITASTE_TU_CALIFICACION = "Quitaste tu calificación."
export const NO_PUDE_GUARDAR_LA_CALIFICACION = "No pude guardar tu calificación. Vuelve a intentarlo."
export const TEMA_NO_DISPONIBLE = "Ese tema ya no está. Recarga la página."

export interface Calificacion {
  nivel: NivelDeInteres
  creadaEn: string
}
/** A topic's current ratings; a network without one is absent. */
export type InteresDeTema = Partial<Record<Red, Calificacion>>

const VALOR: Record<NivelDeInteres, number> = { alto: 1, medio: 0, bajo: -1 }

/** The Taller's scale, -1 to 1. */
export const valorDeInteres = (nivel: NivelDeInteres): number => VALOR[nivel]

export const esNivelDeInteres = (valor: unknown): valor is NivelDeInteres =>
  NIVELES_DE_INTERES.some((nivel) => nivel === valor)

/** Tapping the marked level takes the rating away. */
export const siguienteNivel = (actual: NivelDeInteres | null, tocado: NivelDeInteres): NivelGuardado =>
  actual === tocado ? "sin" : tocado

export function lineaDeCalificacion(creadaEn: string | null, zona: string): string {
  if (creadaEn === null) return "Sin calificar"
  const [, mes, dia] = diaLocal(Date.parse(creadaEn), zona).split("-")
  return `Lo calificaste el ${dia}-${mes}`
}

export const etiquetaDeInteres = (red: Red): string => `Interés en ${NOMBRE_DE_RED[red]}`

export const anuncioDeInteres = (red: Red, nivel: NivelDeInteres | null): string =>
  `${etiquetaDeInteres(red)}: ${nivel === null ? "sin calificar" : NOMBRE_DE_NIVEL[nivel].toLowerCase()}`

/** Each rated topic's level in `red`. */
export function nivelesEnRed(interes: ReadonlyMap<string, InteresDeTema>, red: Red): Map<string, NivelDeInteres> {
  const niveles = new Map<string, NivelDeInteres>()
  for (const [temaId, porRed] of interes) {
    const calificacion = porRed[red]
    if (calificacion) niveles.set(temaId, calificacion.nivel)
  }
  return niveles
}

/** How many of `temas` each «Interés» option would leave. */
export function contarInteres(
  temas: readonly { id: string }[],
  niveles: ReadonlyMap<string, NivelDeInteres>,
): Record<FiltroDeInteres, number> {
  const cuentas: Record<FiltroDeInteres, number> = { alto: 0, medio: 0, bajo: 0, sin: 0 }
  for (const tema of temas) cuentas[niveles.get(tema.id) ?? "sin"] += 1
  return cuentas
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: `pnpm exec vitest run tests/unit/interes.test.ts`
Expected: PASS, 7 tests.

- [ ] **Step 5: Commit**

```bash
git add lib/dominio/interes.ts tests/unit/interes.test.ts
git commit -m "Add the interest levels, their copy and counts

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Reader `leerInteres` and the action `calificarTema`

**Files:**
- Create: `lib/datos/interes.ts`, `lib/acciones/interes.ts`
- Modify: `app/(app)/biblioteca/acciones.ts` (import next to line 51, action after `marcarFavoritoAccion` at lines 240-244)
- Test: `tests/integration/interes.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// tests/integration/interes.test.ts
import type { SupabaseClient } from "@supabase/supabase-js"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { calificarTema } from "@/lib/acciones/interes"
import { leerInteres } from "@/lib/datos/interes"
import { TEMA_NO_DISPONIBLE } from "@/lib/dominio/interes"
import type { Database } from "@/lib/supabase/database.types"
import { pool } from "./db"
import { limpiarFusiones, tema, vec } from "./fusiones-comun"
import { clienteDeConi, clienteDelMantenedor } from "./sesion-coni"

let coni: SupabaseClient<Database>
beforeAll(async () => {
  coni = await clienteDeConi()
})
afterAll(() => pool.end())
beforeEach(limpiarFusiones)
afterEach(limpiarFusiones)

const fila = (temaId: string, red: string, nivel: string) =>
  pool.query("insert into public.tema_calificaciones (tema_id, red, nivel, origen) values ($1, $2, $3, 'temas')", [
    temaId,
    red,
    nivel,
  ])

describe("leerInteres", () => {
  it("reads each topic's current level per network with its date, narrowed by network or topic", async () => {
    const a = await tema("Interés A", vec({ 0: 1 }))
    const b = await tema("Interés B", vec({ 1: 1 }))
    await fila(a, "linkedin", "bajo")
    await fila(a, "linkedin", "alto")
    await fila(a, "instagram", "medio")
    await fila(b, "linkedin", "sin")

    const todo = await leerInteres(coni)
    expect(todo.get(a)).toEqual({
      linkedin: { nivel: "alto", creadaEn: expect.any(String) },
      instagram: { nivel: "medio", creadaEn: expect.any(String) },
    })
    expect(todo.has(b)).toBe(false)
    expect([...(await leerInteres(coni, { red: "instagram" })).keys()]).toEqual([a])
    expect((await leerInteres(coni, { tema: b })).size).toBe(0)
  })
})

describe("calificarTema", () => {
  it("stores Coni's level and answers ok", async () => {
    const a = await tema("Interés A", vec({ 0: 1 }))
    expect(await calificarTema({ db: coni }, { temaId: a, red: "linkedin", nivel: "medio" })).toEqual({ ok: true })
    expect((await leerInteres(coni, { tema: a })).get(a)?.linkedin?.nivel).toBe("medio")
  })

  it("says the topic is gone when it was merged meanwhile", async () => {
    const vivo = await tema("Vivo", vec({ 0: 1 }))
    const fusionado = await tema("Fusionado", vec({ 0: 1 }), { fusionado: vivo })
    expect(await calificarTema({ db: coni }, { temaId: fusionado, red: "linkedin", nivel: "alto" })).toEqual({
      ok: false,
      error: TEMA_NO_DISPONIBLE,
    })
  })

  it("refuses WAV's session with the generic error, logged", async () => {
    const a = await tema("Interés A", vec({ 0: 1 }))
    const wav = await clienteDelMantenedor()
    const resultado = await calificarTema({ db: wav }, { temaId: a, red: "linkedin", nivel: "alto" })
    expect(resultado.ok).toBe(false)
    expect((await leerInteres(coni, { tema: a })).size).toBe(0)
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm test:db tests/integration/interes.test.ts`
Expected: FAIL with `Failed to resolve import "@/lib/acciones/interes"`.

- [ ] **Step 3: Write the reader**

```ts
// lib/datos/interes.ts
import type { SupabaseClient } from "@supabase/supabase-js"
import { esNivelDeInteres, type InteresDeTema } from "@/lib/dominio/interes"
import { esRed, type Red } from "@/lib/dominio/pilares"
import type { Database } from "@/lib/supabase/database.types"
import { leerPorRangos } from "./paginas"

type Db = SupabaseClient<Database>

/**
 * Change 3a: each live topic's current rating per network (`tema_interes_vigente`), narrowed to one network or one
 * topic. The only reader of the view: Temas, the topic page and the Taller go through it.
 */
export async function leerInteres(db: Db, filtro: { red?: Red; tema?: string } = {}): Promise<Map<string, InteresDeTema>> {
  const filas = await leerPorRangos("el interés de los temas", (desde, hasta) => {
    let consulta = db.from("tema_interes_vigente").select("tema_id, red, nivel, creada_en")
    if (filtro.red) consulta = consulta.eq("red", filtro.red)
    if (filtro.tema) consulta = consulta.eq("tema_id", filtro.tema)
    return consulta.order("tema_id").order("red").range(desde, hasta)
  })
  const interes = new Map<string, InteresDeTema>()
  for (const fila of filas) {
    // A view's columns read as nullable; a row that breaks the table's checks is a bug to see, not to skip.
    if (fila.tema_id === null || fila.creada_en === null || !esRed(fila.red) || !esNivelDeInteres(fila.nivel)) {
      throw new Error(`Calificación inesperada en tema_interes_vigente: ${JSON.stringify(fila)}`)
    }
    interes.set(fila.tema_id, {
      ...interes.get(fila.tema_id),
      [fila.red]: { nivel: fila.nivel, creadaEn: fila.creada_en },
    })
  }
  return interes
}
```

- [ ] **Step 4: Write the action**

```ts
// lib/acciones/interes.ts
import type { SupabaseClient } from "@supabase/supabase-js"
import { z } from "zod"
import { Falla } from "@/lib/dominio/falla"
import { NIVELES_GUARDADOS, TEMA_NO_DISPONIBLE } from "@/lib/dominio/interes"
import { REDES } from "@/lib/dominio/pilares"
import type { Database } from "@/lib/supabase/database.types"
import { aResultado, type Resultado } from "./resultado"

type Db = SupabaseClient<Database>

export const CalificacionDeTema = z.object({
  temaId: z.uuid(),
  red: z.enum(REDES),
  nivel: z.enum(NIVELES_GUARDADOS),
})

/** One tap on a topic's interest (change 3a). `calificar_tema` checks it is Coni and that the topic is still live. */
export function calificarTema(deps: { db: Db }, c: z.output<typeof CalificacionDeTema>): Promise<Resultado> {
  return aResultado("calificarTema", async () => {
    const { error } = await deps.db.rpc("calificar_tema", { p_tema: c.temaId, p_red: c.red, p_nivel: c.nivel })
    if (error?.message === "tema_no_disponible") throw new Falla(TEMA_NO_DISPONIBLE)
    if (error) throw new Error(`No pude calificar el tema ${c.temaId}: ${error.message}`, { cause: error })
    return {}
  })
}
```

In `app/(app)/biblioteca/acciones.ts`, add under the import at line 51:

```ts
import { CalificacionDeTema, calificarTema } from "@/lib/acciones/interes"
```

and after `marcarFavoritoAccion` (lines 240-244):

```ts
/** A topic's interest shows in Temas' list, its panel and its page: the whole section is refreshed. */
export async function calificarTemaAccion(c: z.input<typeof CalificacionDeTema>) {
  return refrescar(await conSesionDeConi("calificarTema", CalificacionDeTema, c, (db, d) => calificarTema({ db }, d)))
}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `pnpm test:db tests/integration/interes.test.ts`
Expected: PASS, 4 tests (the WAV case logs `La acción calificarTema falló` on stderr; that log is the point).
Run: `pnpm type`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add lib/datos/interes.ts lib/acciones/interes.ts "app/(app)/biblioteca/acciones.ts" tests/integration/interes.test.ts
git commit -m "Read topic interest and save a rating from the app

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: The Taller weighs interest per network

**Files:**
- Modify: `lib/dominio/taller/sugerencias.ts:1-3` (imports), `:27-45` (`razonDeSugerencia`), `:64-72` (`TemaParaSugerir`), `:103-116` (`calcularPuntaje`), `:132-152` (`crear`)
- Test: `tests/unit/taller-sugerir.test.ts:26-32` (helper `tema`), `:135-143` (interest test); `tests/unit/taller-razones.test.ts`

Precomputed expectations (TEMAS of the test file; pair networks from `redSugerida`: IMP-LID linkedin, IMP-AUTO instagram, TDAH-AUTO instagram, TDAH-LID and LID-AUTO tie, so null):

| Case | Scores |
|---|---|
| No interest, no closeness (today's fixture) | IMP-LID 1, TDAH-LID 0.875, IMP-AUTO 0.75 (order unchanged) |
| AUTO {ig 1, li -1}, LID {li -1} | IMP-AUTO 0.6/0.7 ≈ 0.857, TDAH-AUTO ≈ 0.786, IMP-LID ≈ 0.571 |
| AUTO {ig -1, li 1} only | IMP-LID 1, TDAH-LID 0.875, IMP-AUTO 0.3/0.7 ≈ 0.429 (LinkedIn's «alto» does not count in an Instagram pair) |
| Closeness on, IMP-LID puente 0.5, IMP li 0, LID li 1 | IMP-LID 0.775 (old weights gave 0.75) |
| TDAH-LID (tie) with LID {li 1} | interest from the higher network: 1 |

- [ ] **Step 1: Write the failing tests**

In `tests/unit/taller-sugerir.test.ts`, change the helper at lines 26-32 to the new shape:

```ts
const tema = (nombre: string, pilares: Pilar[], extra: Partial<TemaParaSugerir> = {}): TemaParaSugerir => ({
  nombre,
  pilares,
  interes: { instagram: null, linkedin: null },
  territorioNuevo: null,
  ...extra,
})
const conInteres = (id: string, interes: Partial<TemaParaSugerir["interes"]>) => {
  const base = TEMAS.get(id)
  if (!base) throw new Error(`falta ${id}`)
  return { ...base, interes: { ...base.interes, ...interes } }
}
```

Replace the test at lines 135-143 with:

```ts
  it("uses interest in the pair's own network", () => {
    const temas = new Map(TEMAS)
    temas.set(AUTO, conInteres(AUTO, { instagram: 1, linkedin: -1 }))
    temas.set(LID, conInteres(LID, { linkedin: -1 }))
    const lista = proponer({ temas })
    expect(claves(lista.slice(0, 2))).toEqual([clave(IMP, AUTO), clave(TDAH, AUTO)])
    expect(lista[0]?.puntaje).toBeCloseTo(0.6 / 0.7)
  })

  it("ignores a rating in the other network: LinkedIn's «alto» does not lift an Instagram pair", () => {
    const temas = new Map(TEMAS)
    temas.set(AUTO, conInteres(AUTO, { instagram: -1, linkedin: 1 }))
    const lista = proponer({ temas })
    expect(claves(lista.slice(0, 3))).toEqual([clave(IMP, LID), clave(TDAH, LID), clave(IMP, AUTO)])
    expect(lista[2]?.puntaje).toBeCloseTo(0.3 / 0.7)
  })

  it("takes the higher network's interest when the pair's network is a tie", () => {
    const temas = new Map(TEMAS)
    temas.set(LID, conInteres(LID, { linkedin: 1, instagram: -1 }))
    const tdahLid = proponer({ temas }).find((s) => clave(s.temas[0], s.temas[1]) === clave(TDAH, LID))
    // interest 1 (LinkedIn beats Instagram's -1), habit 1, authors 2 of 3: (0.3 + 0.25 + 0.1) / 0.7
    expect(tdahLid?.puntaje).toBeCloseTo(0.65 / 0.7)
  })

  it("weighs interest 30, closeness 30, habit 25 and shared people 15", () => {
    const temas = new Map(TEMAS)
    temas.set(IMP, conInteres(IMP, { linkedin: 0 }))
    temas.set(LID, conInteres(LID, { linkedin: 1 }))
    const pares = PARES.map((p) => (p.a === IMP && p.b === LID ? { ...p, puente: 0.5 } : p))
    const lista = proponer({ perfil: { ...diez(), prefiereCercanos: true }, pares, temas })
    expect(claves(lista)[0]).toBe(clave(IMP, LID))
    expect(lista[0]?.puntaje).toBeCloseTo(0.775)
  })

  it("spreads the interest's weight over the other parts when no topic of the pair is rated", () => {
    const impAuto = proponer().find((s) => clave(s.temas[0], s.temas[1]) === clave(IMP, AUTO))
    expect(impAuto?.puntaje).toBeCloseTo(0.75)
  })

  it("adds «los dos te interesan mucho» when both topics are «alto» in the pair's network", () => {
    const temas = new Map(TEMAS)
    temas.set(IMP, conInteres(IMP, { linkedin: 1 }))
    temas.set(LID, conInteres(LID, { linkedin: 1 }))
    expect(proponer({ temas })[0]?.razon).toBe(
      "Combinas seguido Síndrome del impostor con TDAH en adultas. ¿Probaste Síndrome del impostor con Liderazgo femenino? Comparten 3 personas citadas y en LinkedIn calzan bien y los dos te interesan mucho.",
    )
  })
```

In `tests/unit/taller-razones.test.ts`, add inside `describe("razonDeSugerencia")`:

```ts
  it("says both topics interest her a lot only when told so, after the network", () => {
    const base = { habitual: null, nuevo: ["A", "B"] as const, autores: 0, red: "linkedin" as const, rindeFuerte: false }
    expect(razonDeSugerencia({ ...base, losDosTeInteresan: true })).toBe(
      "¿Probaste A con B? En LinkedIn calzan bien y los dos te interesan mucho.",
    )
    expect(razonDeSugerencia(base)).toBe("¿Probaste A con B? En LinkedIn calzan bien.")
  })
```

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm exec vitest run tests/unit/taller-sugerir.test.ts tests/unit/taller-razones.test.ts`
Expected: FAIL: type errors aside (vitest does not type-check), the new interest tests fail on order or score (for example `expected 0.75 to be close to 0.775`) and the reason test lacks «los dos te interesan mucho».

- [ ] **Step 3: Implement**

In `lib/dominio/taller/sugerencias.ts`:

Imports (lines 1-3):

```ts
import { type ComunCrudo, redSugerida } from "./comun"
import { clave, habituales, type Perfil, porCodigo } from "./perfil"
import { NOMBRE_DE_RED, REDES_DEL_TALLER, type RedDelTaller } from "./seleccion"
```

`razonDeSugerencia` (lines 27-45): add the field and the extra.

```ts
export function razonDeSugerencia(e: {
  habitual: readonly [string, string] | null
  nuevo: readonly [string, string]
  autores: number
  red: RedDelTaller | null
  /** Change 13: the pair's network performs above her average. False until it exists. */
  rindeFuerte: boolean
  /** Change 3a: both topics rated «alto» in the pair's network. */
  losDosTeInteresan?: boolean
}): string {
  const pregunta = `¿Probaste ${e.nuevo[0]} con ${e.nuevo[1]}?`
  const extra: string[] = []
  if (e.autores > 0) extra.push(`comparten ${e.autores} ${e.autores === 1 ? "persona citada" : "personas citadas"}`)
  if (e.red) extra.push(`en ${NOMBRE_DE_RED[e.red]} ${e.rindeFuerte ? "rinde fuerte" : "calzan bien"}`)
  if (e.losDosTeInteresan) extra.push("los dos te interesan mucho")
  const completa = [
    ...(e.habitual ? [`Combinas seguido ${e.habitual[0]} con ${e.habitual[1]}.`] : []),
    pregunta,
    ...(extra.length > 0 ? [`${conMayuscula(extra.join(" y "))}.`] : []),
  ].join(" ")
  return completa.length <= LARGO_MAXIMO_DE_RAZON ? completa : recortar(pregunta)
}
```

After `AUTORES_PARA_EL_MAXIMO` (line 54), add the weights:

```ts
/** Federico, 16-12-2026 (change 3a, decision 1): Coni asked for interest at 25 to 30%. */
export const PESOS_DE_SUGERENCIA = { interes: 0.3, cercania: 0.3, habito: 0.25, autores: 0.15 } as const
```

`TemaParaSugerir` (lines 64-72):

```ts
export interface TemaParaSugerir {
  nombre: string
  /** Pillars per network, layers out (change 15): where the reason's network comes from. */
  pilares: ComunCrudo["pilares"]
  /** Change 3a, per network (`valorDeInteres`, -1 to 1): null where she has not rated it. */
  interes: Record<RedDelTaller, number | null>
  /** Change 3b's «territorio nuevo» mark: null until it exists. */
  territorioNuevo: boolean | null
}

/** The mean interest of the pair's rated topics in `red`; null when neither is rated there. */
function interesEnRed(temas: readonly (TemaParaSugerir | undefined)[], red: RedDelTaller): number | null {
  const valores = temas.map((t) => t?.interes[red]).filter((x): x is number => typeof x === "number")
  return valores.length === 0 ? null : valores.reduce((s, x) => s + x, 0) / valores.length
}

/** The pair's interest in its suggested network; with none (a tie), the higher of the two networks. */
export function interesDelPar(
  temas: readonly (TemaParaSugerir | undefined)[],
  red: RedDelTaller | null,
): number | null {
  if (red) return interesEnRed(temas, red)
  const porRed = REDES_DEL_TALLER.map((r) => interesEnRed(temas, r)).filter((x): x is number => x !== null)
  return porRed.length === 0 ? null : Math.max(...porRed)
}
```

Inside `sugerir`, replace `calcularPuntaje` (lines 103-116) with:

```ts
  // Once per pair: the score and the reason use the same network.
  const redes = new Map(
    libres.map((p) => [
      clave(p.a, p.b),
      redSugerida([...(temas.get(p.a)?.pilares ?? []), ...(temas.get(p.b)?.pilares ?? [])]),
    ]),
  )
  const redDe = (p: ParPosible): RedDelTaller | null => redes.get(clave(p.a, p.b)) ?? null
  const calcularPuntaje = (p: ParPosible): number => {
    const interes = interesDelPar([temas.get(p.a), temas.get(p.b)], redDe(p))
    // A part without data does not invent an average: its weight is spread over the parts that have one.
    const partes: [number, number | null][] = [
      [PESOS_DE_SUGERENCIA.interes, interes === null ? null : (interes + 1) / 2],
      [
        PESOS_DE_SUGERENCIA.cercania,
        perfil.prefiereCercanos === null ? null : perfil.prefiereCercanos ? p.puente : 1 - p.puente,
      ],
      [PESOS_DE_SUGERENCIA.habito, Number(habitual.has(p.a) || habitual.has(p.b))],
      [PESOS_DE_SUGERENCIA.autores, Math.min(1, p.autoresComunes / AUTORES_PARA_EL_MAXIMO)],
    ]
    const con = partes.filter((x): x is [number, number] => x[1] !== null)
    return con.reduce((s, [peso, valor]) => s + peso * valor, 0) / con.reduce((s, [peso]) => s + peso, 0)
  }
```

In `crear` (lines 132-152), replace the `red` line and pass the new flag:

```ts
  const crear = (p: ParPosible, esExploracion: boolean): Sugerencia => {
    const ancla = habitual.has(p.a) ? p.a : habitual.has(p.b) ? p.b : null
    const otro = ancla === p.a ? p.b : ancla === p.b ? p.a : p.b
    const red = redDe(p)
    const losDosTeInteresan = red !== null && temas.get(p.a)?.interes[red] === 1 && temas.get(p.b)?.interes[red] === 1
    return {
      temas: p.a < p.b ? [p.a, p.b] : [p.b, p.a],
      razon: esExploracion
        ? razonDeExploracion(nombre(p.a), nombre(p.b))
        : razonDeSugerencia({
            habitual: ancla ? [nombre(ancla), nombre(habitual.get(ancla) ?? "")] : null,
            nuevo: [nombre(ancla ?? p.a), nombre(otro)],
            autores: p.autoresComunes,
            red,
            // Change 13 fills `rinde`: above 1 means above her average. Null today, so «calzan bien».
            rindeFuerte: red !== null && (perfil.rinde[red] ?? 0) > 1,
            losDosTeInteresan,
          }),
      exploracion: esExploracion,
      origen: "aprendizaje",
      puntaje: puntaje(p),
    }
  }
```

`lib/datos/taller.ts:290` will not type-check until Task 6 (it still writes `interes: null`); do Task 6 before running `pnpm type`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm exec vitest run tests/unit/taller-sugerir.test.ts tests/unit/taller-razones.test.ts`
Expected: PASS (all, including «orders by score», whose IMP-LID is still ≈ 1).

- [ ] **Step 5: Commit** (together with Task 6, so no commit leaves `pnpm type` red): go on to Task 6.

---

### Task 6: The Taller reads interest, and goes on without it when the read fails

**Files:**
- Modify: `lib/datos/taller.ts:29` (imports), `:251-293` (`leerTemasParaSugerir` with its doc comment)
- Test: `tests/integration/taller-sugerencias-datos.test.ts:80`, plus two tests in the same `describe`

- [ ] **Step 1: Write the failing tests**

In `tests/integration/taller-sugerencias-datos.test.ts`, add `vi` to the vitest import, change line 80 to:

```ts
    expect(temas.get(tdah)).toMatchObject({
      nombre: "TDAH en adultas",
      interes: { instagram: null, linkedin: null },
      territorioNuevo: null,
    })
```

and add after that test:

```ts
  it("reads each topic's interest per network as 1, 0 or -1", async () => {
    const { tdah, liderazgo } = await sembrarCuatroTemas()
    await pool.query(
      `insert into public.tema_calificaciones (tema_id, red, nivel, origen)
       values ($1, 'linkedin', 'alto', 'temas'), ($1, 'instagram', 'bajo', 'temas'), ($2, 'instagram', 'medio', 'temas')`,
      [liderazgo, tdah],
    )
    const temas = await leerTemasParaSugerir(coni, await leerPilares(coni))
    expect(temas.get(liderazgo)?.interes).toEqual({ instagram: -1, linkedin: 1 })
    expect(temas.get(tdah)?.interes).toEqual({ instagram: 0, linkedin: null })
  })

  it("logs a failed interest read and suggests without interest instead of failing the Taller", async () => {
    const { tdah } = await sembrarCuatroTemas()
    const registro = vi.spyOn(console, "error").mockImplementation(() => undefined)
    const falla = new Error("sin conexión")
    const temas = await leerTemasParaSugerir(coni, await leerPilares(coni), async () => {
      throw falla
    })
    expect(temas.get(tdah)?.interes).toEqual({ instagram: null, linkedin: null })
    expect(registro).toHaveBeenCalledWith("No pude leer el interés de los temas: sugiero sin él", falla)
    registro.mockRestore()
  })
```

`limpiarTaller` deletes the four topics by name, and their ratings go with them (cascade): no cleanup to add.

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm test:db tests/integration/taller-sugerencias-datos.test.ts`
Expected: FAIL: `interes` is `null`, not `{ instagram: null, linkedin: null }`.

- [ ] **Step 3: Implement**

In `lib/datos/taller.ts`, add to the imports (after line 29):

```ts
import { type InteresDeTema, valorDeInteres } from "@/lib/dominio/interes"
import { leerInteres } from "./interes"
```

Replace `leerTemasParaSugerir` (lines 251-293, doc comment included; the comment gains its last sentence):

```ts
/**
 * Live topics with their pillars per network (layers and retired pillars out). Two flat reads instead of an embed:
 * `tema_pilares` points to `categorias` through a composite key, and its rows can pass max_rows. Interest (change 3a)
 * is a third read; when it fails the Taller still suggests, without it, and the failure is logged.
 */
export async function leerTemasParaSugerir(
  db: Db,
  catalogo: CatalogoDePilares,
  leer: (db: Db) => Promise<Map<string, InteresDeTema>> = leerInteres,
): Promise<Map<string, TemaParaSugerir>> {
  const [temas, filas, interes] = await Promise.all([
    leerTodas("los temas para sugerir", (despuesDe, limite) => {
      const consulta = db.from("temas").select("id, nombre").is("fusionado_en", null)
      return (despuesDe === null ? consulta : consulta.gt("id", despuesDe)).order("id").limit(limite)
    }),
    leerPorRangos("los pilares de los temas", (desde, hasta) =>
      db
        .from("tema_pilares")
        .select("tema_id, pilar_id, red, fuerza")
        .eq("es_capa", false)
        .order("tema_id")
        .order("pilar_id")
        .range(desde, hasta),
    ),
    leer(db).catch((error: unknown) => {
      console.error("No pude leer el interés de los temas: sugiero sin él", error)
      return new Map<string, InteresDeTema>()
    }),
  ])
  const pilares = new Map(catalogo.map((p) => [p.id, p]))
  const porTema = new Map<string, ComunCrudo["pilares"]>()
  for (const fila of filas) {
    const pilar = pilares.get(fila.pilar_id)
    if (!pilar?.activa) continue
    porTema.set(fila.tema_id, [
      ...(porTema.get(fila.tema_id) ?? []),
      {
        temaId: fila.tema_id,
        slug: pilar.slug,
        nombre: pilar.nombre,
        red: deLista(REDES_DEL_TALLER, fila.red, "tema_pilares.red"),
        fuerza: deListaONulo(FUERZAS, fila.fuerza, "tema_pilares.fuerza"),
      },
    ])
  }
  const valor = (temaId: string, red: RedDelTaller): number | null => {
    const calificacion = interes.get(temaId)?.[red]
    return calificacion ? valorDeInteres(calificacion.nivel) : null
  }
  return new Map(
    temas.map((t) => [
      t.id,
      {
        nombre: t.nombre,
        pilares: porTema.get(t.id) ?? [],
        interes: { instagram: valor(t.id, "instagram"), linkedin: valor(t.id, "linkedin") },
        territorioNuevo: null,
      },
    ]),
  )
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm test:db tests/integration/taller-sugerencias-datos.test.ts`
Expected: PASS.
Run: `pnpm type && pnpm exec vitest run tests/unit/taller-sugerir.test.ts tests/unit/taller-razones.test.ts`
Expected: no type errors; PASS.

- [ ] **Step 5: Commit (Tasks 5 and 6)**

```bash
git add lib/dominio/taller/sugerencias.ts lib/datos/taller.ts tests/unit/taller-sugerir.test.ts tests/unit/taller-razones.test.ts tests/integration/taller-sugerencias-datos.test.ts
git commit -m "Weigh topic interest per network in the Taller's suggestions

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: «Interés» in Temas' filters

**Files:**
- Modify: `lib/dominio/biblioteca/fila-de-temas.ts:1-4` (imports), `:13-25` (`FiltrosDeTemas`), `:43-73` (`Interruptores`, `armar`, `interruptores`), `:76-95` (`leerFiltrosDeTemas`), `:98-112` (`hayFiltrosDeTemas`, `hrefDeTemas`), `:149-156` (`filtrarTemas`); new `conInteres`
- Test: `tests/unit/biblioteca-fila-de-temas.test.ts` (new `describe`)

- [ ] **Step 1: Write the failing test**

Append to `tests/unit/biblioteca-fila-de-temas.test.ts` (add `conInteres` and `conRed` to its import from `@/lib/dominio/biblioteca/fila-de-temas` if missing; `TemaResumido` from `@/lib/dominio/biblioteca/temas`):

```ts
describe("the «Interés» filter (change 3a)", () => {
  const contexto = { pilares: [], ultimaRed: null }
  const resumido = (id: string): TemaResumido => ({
    id,
    nombre: id,
    descripcion: null,
    pilarId: null,
    ideas: 1,
    autores: 2,
    tratado: false,
  })

  it("reads ?interes= as one of alto, medio, bajo or sin, anything else as absent", () => {
    expect(leerFiltrosDeTemas({ red: "linkedin", interes: "sin" }, contexto)).toEqual({ red: "linkedin", interes: "sin" })
    expect(leerFiltrosDeTemas({ red: "linkedin", interes: "mucho" }, contexto)).toEqual({ red: "linkedin" })
  })

  it("writes it after the switches, toggles it off with the same level and keeps it across networks", () => {
    const filtros = conInteres({ red: "linkedin", unAutor: true, combinar: true }, "alto")
    expect(hrefDeTemas(filtros)).toBe("/biblioteca/temas?red=linkedin&un-autor=1&interes=alto&combinar=1")
    expect(conInteres(filtros, "alto")).toEqual({ red: "linkedin", unAutor: true, combinar: true })
    expect(conInteres(filtros, "bajo").interes).toBe("bajo")
    expect(conRed(filtros, "instagram").interes).toBe("alto")
    expect(hayFiltrosDeTemas({ red: "linkedin", interes: "sin" })).toBe(true)
  })

  it("keeps the topics at that level in the chosen network; «sin» keeps the unrated ones", () => {
    const temas = [resumido("a"), resumido("b"), resumido("c")]
    const niveles = new Map([
      ["a", "alto" as const],
      ["b", "bajo" as const],
    ])
    expect(filtrarTemas(temas, { red: "linkedin", interes: "alto" }, niveles).map((t) => t.id)).toEqual(["a"])
    expect(filtrarTemas(temas, { red: "linkedin", interes: "sin" }, niveles).map((t) => t.id)).toEqual(["c"])
    expect(filtrarTemas(temas, { red: "linkedin" }, niveles)).toHaveLength(3)
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm exec vitest run tests/unit/biblioteca-fila-de-temas.test.ts`
Expected: FAIL: `conInteres is not a function`.

- [ ] **Step 3: Implement**

In `lib/dominio/biblioteca/fila-de-temas.ts`:

Imports (lines 1-4) gain:

```ts
import { FILTROS_DE_INTERES, type FiltroDeInteres, type NivelDeInteres } from "@/lib/dominio/interes"
```

`FiltrosDeTemas` (lines 13-25), after `unAutor`:

```ts
  /** Change 3a: her interest in `red` («sin» is unrated). Combines with everything. */
  interes?: FiltroDeInteres
```

`Interruptores`, `armar` and `interruptores` (lines 43-73):

```ts
interface Interruptores {
  sinTratar: boolean
  tratados: boolean
  unAutor: boolean
  combinar: boolean
  interes: FiltroDeInteres | undefined
}

const ENCENDIDO = "1"

const primero = (valor: string | string[] | undefined) => (Array.isArray(valor) ? valor[0] : valor)?.trim()

function armar(
  red: Red,
  pilar: string | undefined,
  { sinTratar, tratados, unAutor, combinar, interes }: Interruptores,
): FiltrosDeTemas {
  const filtros: FiltrosDeTemas = { red }
  if (pilar) filtros.pilar = pilar
  if (sinTratar) filtros.sinTratar = true
  if (tratados) filtros.tratados = true
  if (unAutor) filtros.unAutor = true
  if (interes) filtros.interes = interes
  if (combinar) filtros.combinar = true
  return filtros
}

const interruptores = (filtros: FiltrosDeTemas): Interruptores => ({
  sinTratar: filtros.sinTratar === true,
  tratados: filtros.tratados === true,
  unAutor: filtros.unAutor === true,
  combinar: filtros.combinar === true,
  interes: filtros.interes,
})
```

In `leerFiltrosDeTemas` (lines 76-95), before the `return`:

```ts
  const interes = FILTROS_DE_INTERES.find((nivel) => nivel === primero(params.interes))
```

and in the object passed to `armar`, after `unAutor: encendido("un-autor"),` add `interes,`.

`hayFiltrosDeTemas` (lines 98-100):

```ts
export function hayFiltrosDeTemas(filtros: FiltrosDeTemas): boolean {
  return Boolean(filtros.pilar || filtros.sinTratar || filtros.tratados || filtros.unAutor || filtros.interes)
}
```

`hrefDeTemas` (lines 103-112): after the `un-autor` line add

```ts
  if (filtros.interes) params.set("interes", filtros.interes)
```

After `alternarCombinar` (line 136) add:

```ts
/** One «Interés» option: the chosen one again takes it out. */
export function conInteres(filtros: FiltrosDeTemas, interes: FiltroDeInteres): FiltrosDeTemas {
  return armar(filtros.red, filtros.pilar, {
    ...interruptores(filtros),
    interes: filtros.interes === interes ? undefined : interes,
  })
}
```

`filtrarTemas` (lines 148-156):

```ts
/** The switches over the topics already read for the network and pillar; `niveles` is her interest in that network. */
export function filtrarTemas(
  temas: readonly TemaResumido[],
  filtros: FiltrosDeTemas,
  niveles: ReadonlyMap<string, NivelDeInteres> = new Map(),
): TemaResumido[] {
  return temas.filter(
    (tema) =>
      (!filtros.sinTratar || !tema.tratado) &&
      (!filtros.tratados || tema.tratado) &&
      (!filtros.unAutor || tema.autores === 1) &&
      (!filtros.interes || (niveles.get(tema.id) ?? "sin") === filtros.interes),
  )
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: `pnpm exec vitest run tests/unit/biblioteca-fila-de-temas.test.ts`
Expected: PASS (the old tests too: no existing address carries `interes`).

- [ ] **Step 5: Commit**

```bash
git add lib/dominio/biblioteca/fila-de-temas.ts tests/unit/biblioteca-fila-de-temas.test.ts
git commit -m "Filter Temas by interest in the chosen network

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: The rating control

**Files:**
- Create: `app/(app)/biblioteca/temas/calificar-interes.tsx`
- Test: `tests/unit/biblioteca-calificar-interes.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
// tests/unit/biblioteca-calificar-interes.test.tsx
import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { Resultado } from "@/lib/acciones/resultado"

const { calificar, push } = vi.hoisted(() => ({
  calificar: vi.fn(async (_: unknown): Promise<Resultado> => ({ ok: true })),
  push: vi.fn(),
}))
vi.mock("@/app/(app)/biblioteca/acciones", () => ({ calificarTemaAccion: calificar }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn(), replace: vi.fn() }) }))

import { CalificarInteres } from "@/app/(app)/biblioteca/temas/calificar-interes"
import { ERROR_GENERICO, ERROR_SESION_VENCIDA } from "@/lib/acciones/resultado"
import { NO_PUDE_GUARDAR_LA_CALIFICACION, QUITASTE_TU_CALIFICACION, TEMA_NO_DISPONIBLE } from "@/lib/dominio/interes"

const TEMA = "22222222-2222-4333-8444-555555555555"
const grupo = () => screen.getByRole("group", { name: "Interés en LinkedIn" })
const boton = (nombre: string) => within(grupo()).getByRole("button", { name: nombre })
const tocar = async (nombre: string) => {
  await act(async () => {
    fireEvent.click(boton(nombre))
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  calificar.mockResolvedValue({ ok: true })
})

describe("CalificarInteres", () => {
  it("shows three buttons in a labelled group with the current level pressed and its date", () => {
    render(
      <CalificarInteres
        temaId={TEMA}
        red="linkedin"
        calificacion={{ nivel: "medio", creadaEn: "2026-12-16T15:00:00Z" }}
        conFecha
      />,
    )
    expect(within(grupo()).getAllByRole("button").map((b) => b.textContent)).toEqual(["Alto", "Medio", "Bajo"])
    expect(boton("Medio")).toHaveAttribute("aria-pressed", "true")
    expect(boton("Alto")).toHaveAttribute("aria-pressed", "false")
    expect(screen.getByText("Lo calificaste el 16-12")).toBeInTheDocument()
  })

  it("marks the level at once, before the server answers, and announces it", async () => {
    let responder: (r: Resultado) => void = () => undefined
    calificar.mockImplementationOnce(() => new Promise((r) => (responder = r)))
    render(<CalificarInteres temaId={TEMA} red="linkedin" calificacion={null} conFecha />)
    expect(screen.getByText("Sin calificar")).toBeInTheDocument()
    await tocar("Alto")
    expect(boton("Alto")).toHaveAttribute("aria-pressed", "true")
    expect(screen.getByText("Interés en LinkedIn: alto")).toBeInTheDocument()
    expect(calificar).toHaveBeenCalledWith({ temaId: TEMA, red: "linkedin", nivel: "alto" })
    await act(async () => responder({ ok: true }))
    expect(boton("Alto")).toHaveAttribute("aria-pressed", "true")
  })

  it("goes back and says it could not save when the server refuses", async () => {
    calificar.mockResolvedValueOnce({ ok: false, error: ERROR_GENERICO })
    render(<CalificarInteres temaId={TEMA} red="linkedin" calificacion={{ nivel: "bajo", creadaEn: "2026-12-16T15:00:00Z" }} />)
    await tocar("Alto")
    expect(boton("Bajo")).toHaveAttribute("aria-pressed", "true")
    expect(boton("Alto")).toHaveAttribute("aria-pressed", "false")
    expect(await screen.findByText(NO_PUDE_GUARDAR_LA_CALIFICACION)).toBeInTheDocument()
  })

  it("says the topic is gone when it was merged meanwhile", async () => {
    calificar.mockResolvedValueOnce({ ok: false, error: TEMA_NO_DISPONIBLE })
    render(<CalificarInteres temaId={TEMA} red="linkedin" calificacion={null} />)
    await tocar("Medio")
    expect(await screen.findByText(TEMA_NO_DISPONIBLE)).toBeInTheDocument()
    expect(boton("Medio")).toHaveAttribute("aria-pressed", "false")
  })

  it("removes the rating with the marked button, and «Deshacer» writes the level back", async () => {
    render(<CalificarInteres temaId={TEMA} red="linkedin" calificacion={{ nivel: "alto", creadaEn: "2026-12-16T15:00:00Z" }} />)
    await tocar("Alto")
    expect(calificar).toHaveBeenLastCalledWith({ temaId: TEMA, red: "linkedin", nivel: "sin" })
    expect(boton("Alto")).toHaveAttribute("aria-pressed", "false")
    expect(await screen.findByText(QUITASTE_TU_CALIFICACION)).toBeInTheDocument()
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Deshacer" }))
    })
    expect(calificar).toHaveBeenLastCalledWith({ temaId: TEMA, red: "linkedin", nivel: "alto" })
    expect(boton("Alto")).toHaveAttribute("aria-pressed", "true")
  })

  it("takes her to sign in when the session ended, with the level back as it was", async () => {
    calificar.mockResolvedValueOnce({ ok: false, error: ERROR_SESION_VENCIDA })
    render(<CalificarInteres temaId={TEMA} red="linkedin" calificacion={null} />)
    await tocar("Bajo")
    expect(push).toHaveBeenCalledWith("/ingreso")
    expect(boton("Bajo")).toHaveAttribute("aria-pressed", "false")
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm exec vitest run tests/unit/biblioteca-calificar-interes.test.tsx`
Expected: FAIL with `Failed to resolve import "@/app/(app)/biblioteca/temas/calificar-interes"`.

- [ ] **Step 3: Write the component**

```tsx
// app/(app)/biblioteca/temas/calificar-interes.tsx
"use client"

import { useRouter } from "next/navigation"
import { useCallback, useEffect, useRef, useState, useTransition } from "react"
import { Chip } from "@/components/chip"
import { Aviso } from "@/components/ui/aviso"
import { ERROR_SESION_VENCIDA } from "@/lib/acciones/resultado"
import { ZONA_DE_LA_BIBLIOTECA } from "@/lib/dominio/biblioteca/fechas"
import {
  anuncioDeInteres,
  type Calificacion,
  etiquetaDeInteres,
  lineaDeCalificacion,
  NIVELES_DE_INTERES,
  NO_PUDE_GUARDAR_LA_CALIFICACION,
  NOMBRE_DE_NIVEL,
  type NivelDeInteres,
  type NivelGuardado,
  QUITASTE_TU_CALIFICACION,
  siguienteNivel,
  TEMA_NO_DISPONIBLE,
} from "@/lib/dominio/interes"
import type { Red } from "@/lib/dominio/pilares"
import { RUTA_DE_INGRESO } from "@/lib/sesion/rutas"
import { calificarTemaAccion } from "../acciones"

interface Propiedades {
  temaId: string
  red: Red
  calificacion: Calificacion | null
  /** The small line «Lo calificaste el 16-12» / «Sin calificar» (topic page and side panel). */
  conFecha?: boolean
}

interface Mostrado {
  nivel: NivelDeInteres | null
  creadaEn: string | null
}

const desde = (calificacion: Calificacion | null): Mostrado => ({
  nivel: calificacion?.nivel ?? null,
  creadaEn: calificacion?.creadaEn ?? null,
})

/**
 * Change 3a: «Alto», «Medio», «Bajo» for one topic in one network. Optimistic: the mark moves at once and goes back if
 * the server refuses. The marked button removes the rating, with «Deshacer» in the toast.
 */
export function CalificarInteres({ temaId, red, calificacion, conFecha = false }: Propiedades) {
  const router = useRouter()
  const [, empezar] = useTransition()
  const [mostrado, setMostrado] = useState<Mostrado>(() => desde(calificacion))
  const [aviso, setAviso] = useState<{ texto: string; deshacer?: NivelDeInteres } | null>(null)
  const [anuncio, setAnuncio] = useState("")
  // What the server last accepted: a refusal goes back here.
  const confirmado = useRef<Mostrado>(desde(calificacion))
  // Each tap is numbered: an answer to an older one never overrides what a newer one did on screen.
  const vez = useRef(0)
  const vezConfirmada = useRef(0)
  const pendientes = useRef(0)
  const cerrarAviso = useCallback(() => setAviso(null), [])
  const nivelDelServidor = calificacion?.nivel ?? null
  const fechaDelServidor = calificacion?.creadaEn ?? null

  // The server's rating wins once none of her taps is on its way (another tab, a merge, the refresh after saving).
  useEffect(() => {
    if (pendientes.current > 0) return
    const delServidor = { nivel: nivelDelServidor, creadaEn: fechaDelServidor }
    confirmado.current = delServidor
    setMostrado(delServidor)
  }, [nivelDelServidor, fechaDelServidor])

  function guardar(nivel: NivelGuardado, alGuardar?: (anterior: NivelDeInteres | null) => void) {
    const anterior = mostrado.nivel
    const esta = ++vez.current
    pendientes.current += 1
    const nuevo: Mostrado =
      nivel === "sin" ? { nivel: null, creadaEn: null } : { nivel, creadaEn: new Date().toISOString() }
    setMostrado(nuevo)
    setAviso(null)
    setAnuncio(anuncioDeInteres(red, nuevo.nivel))
    empezar(async () => {
      const resultado = await calificarTemaAccion({ temaId, red, nivel })
      pendientes.current -= 1
      if (resultado.ok && esta > vezConfirmada.current) {
        vezConfirmada.current = esta
        confirmado.current = nuevo
      }
      if (esta !== vez.current) return
      if (resultado.ok) {
        alGuardar?.(anterior)
        return
      }
      setMostrado(confirmado.current)
      setAnuncio(anuncioDeInteres(red, confirmado.current.nivel))
      if (resultado.error === ERROR_SESION_VENCIDA) {
        router.push(RUTA_DE_INGRESO)
        return
      }
      setAviso({ texto: resultado.error === TEMA_NO_DISPONIBLE ? TEMA_NO_DISPONIBLE : NO_PUDE_GUARDAR_LA_CALIFICACION })
    })
  }

  function tocar(nivel: NivelDeInteres) {
    const siguiente = siguienteNivel(mostrado.nivel, nivel)
    guardar(siguiente, (anterior) => {
      if (siguiente === "sin" && anterior !== null) setAviso({ texto: QUITASTE_TU_CALIFICACION, deshacer: anterior })
    })
  }

  const deshacer = aviso?.deshacer
  return (
    <div className="grid gap-1.5">
      <div role="group" aria-label={etiquetaDeInteres(red)} className="grid grid-cols-3 gap-2">
        {NIVELES_DE_INTERES.map((nivel) => (
          <Chip
            key={nivel}
            presionado={mostrado.nivel === nivel}
            conCheck={false}
            onClick={() => tocar(nivel)}
            className="w-full px-2"
          >
            {NOMBRE_DE_NIVEL[nivel]}
          </Chip>
        ))}
      </div>
      {conFecha ? (
        <p className="text-meta text-apagado">{lineaDeCalificacion(mostrado.creadaEn, ZONA_DE_LA_BIBLIOTECA)}</p>
      ) : null}
      <p className="sr-only" aria-live="polite">
        {anuncio}
      </p>
      {aviso ? (
        <Aviso
          mensaje={aviso.texto}
          alCerrar={cerrarAviso}
          alDeshacer={deshacer ? () => guardar(deshacer) : undefined}
        />
      ) : null}
    </div>
  )
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: `pnpm exec vitest run tests/unit/biblioteca-calificar-interes.test.tsx`
Expected: PASS, 6 tests.
Run: `pnpm exec biome check --write "app/(app)/biblioteca/temas/calificar-interes.tsx" tests/unit/biblioteca-calificar-interes.test.tsx && head -1 "app/(app)/biblioteca/temas/calificar-interes.tsx"`
Expected: `"use client"`.

- [ ] **Step 5: Commit**

```bash
git add "app/(app)/biblioteca/temas/calificar-interes.tsx" tests/unit/biblioteca-calificar-interes.test.tsx
git commit -m "Add the interest control with optimistic marks and undo

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: «Tu interés» on the topic page

**Files:**
- Create: `app/(app)/biblioteca/temas/[id]/interes-del-tema.tsx`
- Modify: `app/(app)/biblioteca/temas/[id]/page.tsx:1-25` (imports), `:45-50` (reads), `:84-86` (panel column)
- Test: `tests/unit/biblioteca-pagina-temas.test.tsx` (mocks at lines 1-51, a new test in `describe("a topic's page")`)

- [ ] **Step 1: Write the failing test**

In `tests/unit/biblioteca-pagina-temas.test.tsx`, after the `afirmaciones` mock (line 46) add:

```ts
const interesDatos = vi.hoisted(() => ({
  leerInteres: vi.fn(async (..._: unknown[]): Promise<Map<string, unknown>> => new Map()),
}))
vi.mock("@/lib/datos/interes", () => interesDatos)
```

add `calificarTemaAccion: vi.fn(),` to the `@/app/(app)/biblioteca/acciones` mock (lines 47-51), import `InteresDelTema` from `@/app/(app)/biblioteca/temas/[id]/interes-del-tema`, and add to `describe("a topic's page")`:

```ts
  it("shows «Tu interés» with the topic's ratings, read for that topic only", async () => {
    esConi.valor = true
    datos.destinoDeTema.mockResolvedValue(CARGA)
    datos.leerTema.mockResolvedValueOnce(leido([UNA]))
    const linkedin = { nivel: "alto", creadaEn: "2026-12-16T15:00:00Z" }
    interesDatos.leerInteres.mockResolvedValueOnce(new Map([[CARGA, { linkedin }]]))
    const arbol = elementos(await abrir(CARGA))
    expect(interesDatos.leerInteres).toHaveBeenCalledWith(expect.anything(), { tema: CARGA })
    expect(arbol.find((e) => e.type === InteresDelTema)?.props).toEqual({ temaId: CARGA, interes: { linkedin } })
  })
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm exec vitest run tests/unit/biblioteca-pagina-temas.test.tsx`
Expected: FAIL with `Failed to resolve import "@/app/(app)/biblioteca/temas/[id]/interes-del-tema"`.

- [ ] **Step 3: Implement**

```tsx
// app/(app)/biblioteca/temas/[id]/interes-del-tema.tsx
import { Seccion } from "@/components/seccion"
import { type InteresDeTema, REDES_DEL_INTERES } from "@/lib/dominio/interes"
import { NOMBRE_DE_RED } from "@/lib/dominio/pilares"
import { CalificarInteres } from "../calificar-interes"

/** Change 3a: one row per network, also where the topic has no pillar in it. */
export function InteresDelTema({ temaId, interes }: { temaId: string; interes: InteresDeTema }) {
  return (
    <Seccion titulo="Tu interés" id="interes-del-tema" espacio="ninguno">
      <div className="grid gap-4">
        {REDES_DEL_INTERES.map((red) => (
          <div key={red} className="grid gap-2">
            <p className="text-cuerpo font-medium">{NOMBRE_DE_RED[red]}</p>
            <CalificarInteres temaId={temaId} red={red} calificacion={interes[red] ?? null} conFecha />
          </div>
        ))}
      </div>
    </Seccion>
  )
}
```

In `app/(app)/biblioteca/temas/[id]/page.tsx`: add the imports

```ts
import { leerInteres } from "@/lib/datos/interes"
import { InteresDelTema } from "./interes-del-tema"
```

read the ratings with the rest (lines 45-50):

```ts
  const [leido, pilares, opciones, origen, interes] = await Promise.all([
    leerTema(db, destino),
    leerPilaresDeTema(db, destino),
    listarPilaresDeTemas(db),
    leerOrigenDeTema(db, destino),
    leerInteres(db, { tema: destino }),
  ])
```

and replace the panel column (lines 84-86):

```tsx
      <div data-testid="pagina-panel" className="grid content-start gap-8 md:col-start-2 md:row-span-2 md:row-start-1">
        <InteresDelTema temaId={tema.id} interes={interes.get(tema.id) ?? {}} />
        <PilaresDelTema temaId={tema.id} pilares={pilares} opciones={opciones} />
      </div>
```

- [ ] **Step 4: Run it to verify it passes**

Run: `pnpm exec vitest run tests/unit/biblioteca-pagina-temas.test.tsx`
Expected: PASS (all of the file).

- [ ] **Step 5: Commit**

```bash
git add "app/(app)/biblioteca/temas/[id]/interes-del-tema.tsx" "app/(app)/biblioteca/temas/[id]/page.tsx" tests/unit/biblioteca-pagina-temas.test.tsx
git commit -m "Rate a topic per network from its page

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: Temas list: cards, table, side panel and «Más filtros»

**Files:**
- Modify: `app/(app)/biblioteca/temas/page.tsx:5` (imports), `:41-53` (reads, filter, counts), `:87`, `:99-106`, `:121`
- Modify: `app/(app)/biblioteca/temas/tarjeta-de-tema.tsx:8-17`
- Modify: `app/(app)/biblioteca/temas/tabla-de-temas.tsx:8-22`, `:31-63`
- Modify: `app/(app)/biblioteca/temas/panel-de-tema.tsx:10-31`
- Modify: `app/(app)/biblioteca/temas/mas-filtros-de-temas.tsx:1-61`
- Test: `tests/unit/biblioteca-pagina-temas.test.tsx` (`describe("the Temas page")`), `tests/unit/biblioteca-filtros-de-temas-pantalla.test.tsx:17-20`, `:44-47` and a new test

Width check (1rem = 17px): at xl (1280) the main column is about 1237 - 340 - 34 = 863px; Ideas 136, Autores 110, Interés 14rem = 238 leaves ~379px for the name. At 768 and 1024 the name would get under 110px, so the column starts at xl and the side panel carries the control at every desktop width.

- [ ] **Step 1: Write the failing tests**

In `tests/unit/biblioteca-pagina-temas.test.tsx`, add to `describe("the Temas page")`:

```ts
  it("reads the chosen network's interest, filters by it and counts each level", async () => {
    esConi.valor = true
    // `Once` twice: `vi.clearAllMocks` keeps a persistent value, which would leak into the next tests.
    const alto = { nivel: "alto", creadaEn: "2026-12-16T15:00:00Z" }
    for (const _ of [1, 2]) {
      datos.listarTemas.mockResolvedValueOnce([carga, pausas])
      interesDatos.leerInteres.mockResolvedValueOnce(new Map([[CARGA, { linkedin: alto }]]))
    }

    let arbol = elementos(await Temas(conParams({ red: "linkedin", interes: "sin" })))
    expect(interesDatos.leerInteres).toHaveBeenLastCalledWith(expect.anything(), { red: "linkedin" })
    expect(ids(arbol)).toEqual([PAUSAS])
    expect(arbol.find((e) => e.type === MasFiltrosDeTemas)?.props.conteosDeInteres).toEqual({
      alto: 1,
      medio: 0,
      bajo: 0,
      sin: 1,
    })

    arbol = elementos(await Temas(conParams({ red: "linkedin", interes: "alto" })))
    expect(arbol.find((e) => e.type === TarjetaDeTema)?.props).toMatchObject({
      tema: { id: CARGA },
      red: "linkedin",
      calificacion: alto,
    })
  })
```

In `tests/unit/biblioteca-filtros-de-temas-pantalla.test.tsx`, pass `conteosDeInteres={{ alto: 0, medio: 0, bajo: 0, sin: 0 }}` to the two existing renders (lines 17-20 and 44-47), and add:

```tsx
  it("offers «Interés» in the chosen network with counts, one tap on and one tap off", () => {
    const { container } = render(
      <MasFiltrosDeTemas
        filtros={{ red: "linkedin", interes: "sin" }}
        conteos={{ sinTratar: 2, tratados: 1, unAutor: 0 }}
        conteosDeInteres={{ alto: 2, medio: 0, bajo: 1, sin: 3 }}
      />,
    )
    expect(screen.getByText("Más filtros · 1")).toBeInTheDocument()
    expect(container.querySelector("details")).toHaveAttribute("open")
    const lista = screen.getByRole("list", { name: "Interés en LinkedIn" })
    expect(
      within(lista)
        .getAllByRole("link")
        .map((enlace) => enlace.textContent),
    ).toEqual(["Alto · 2", "Medio", "Bajo · 1", "Sin calificar · 3"])
    expect(within(lista).getByRole("link", { name: "Sin calificar · 3" })).toHaveAttribute("aria-current", "page")
    expect(within(lista).getByRole("link", { name: "Sin calificar · 3" })).toHaveAttribute(
      "href",
      "/biblioteca/temas?red=linkedin",
    )
    expect(within(lista).getByRole("link", { name: "Alto · 2" })).toHaveAttribute(
      "href",
      "/biblioteca/temas?red=linkedin&interes=alto",
    )
  })
```

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm exec vitest run tests/unit/biblioteca-pagina-temas.test.tsx tests/unit/biblioteca-filtros-de-temas-pantalla.test.tsx`
Expected: FAIL: `leerInteres` never called, no `conteosDeInteres` prop, no list «Interés en LinkedIn».

- [ ] **Step 3: Implement the page**

In `app/(app)/biblioteca/temas/page.tsx`, add the imports:

```ts
import { leerInteres } from "@/lib/datos/interes"
import { contarInteres, nivelesEnRed } from "@/lib/dominio/interes"
```

Replace lines 50-53:

```ts
  // The network and the pillar narrow what is read; the switches split it, so their counts are the pillar's.
  const [temas, interes] = await Promise.all([
    listarTemas(db, { red: filtros.red, pilar: filtros.pilar }),
    leerInteres(db, { red: filtros.red }),
  ])
  const niveles = nivelesEnRed(interes, filtros.red)
  const visibles = filtrarTemas(temas, filtros, niveles)
  const conteos = contarFiltros(temas)
  const conteosDeInteres = contarInteres(temas, niveles)
  const calificacionDe = (temaId: string) => interes.get(temaId)?.[filtros.red] ?? null
```

Line 87 becomes:

```tsx
          <MasFiltrosDeTemas filtros={filtros} conteos={conteos} conteosDeInteres={conteosDeInteres} />
```

Lines 99-106 become:

```tsx
            <ul aria-label="Temas" className="grid gap-3 md:hidden">
              {visibles.map((tema) => (
                <TarjetaDeTema key={tema.id} tema={tema} red={filtros.red} calificacion={calificacionDe(tema.id)} />
              ))}
            </ul>
            <div className="hidden md:block">
              <TablaDeTemas temas={visibles} filtros={filtros} seleccion={seleccion} calificaciones={calificaciones} />
            </div>
```

Line 121 becomes:

```tsx
          <PanelDeTema tema={elegido} filtros={filtros} calificacion={calificacionDe(elegido.id)} />
```

- [ ] **Step 4: Implement the card**

```tsx
// app/(app)/biblioteca/temas/tarjeta-de-tema.tsx
import Link from "next/link"
import { cuentasDeTema } from "@/lib/dominio/biblioteca/cuentas"
import { hrefDeTema } from "@/lib/dominio/biblioteca/filtros-de-temas"
import type { TemaResumido } from "@/lib/dominio/biblioteca/temas"
import type { Calificacion } from "@/lib/dominio/interes"
import type { Red } from "@/lib/dominio/pilares"
import { CalificarInteres } from "./calificar-interes"
import { Insignias } from "./insignias"

/** A topic on the phone: the text opens its page; below, her interest in the chosen network (change 3a). */
export function TarjetaDeTema({
  tema,
  red,
  calificacion,
}: {
  tema: TemaResumido
  red: Red
  calificacion: Calificacion | null
}) {
  return (
    <li className="grid gap-2 rounded-panel bg-piedra p-4 shadow-relieve">
      <Link href={hrefDeTema(tema.id)} className="grid gap-1">
        <span className="text-cuerpo font-semibold text-balance text-tinta">{tema.nombre}</span>
        <span className="text-meta text-apagado">{cuentasDeTema(tema)}</span>
      </Link>
      <Insignias tema={tema} />
      <CalificarInteres temaId={tema.id} red={red} calificacion={calificacion} />
    </li>
  )
}
```

- [ ] **Step 5: Implement the table**

In `app/(app)/biblioteca/temas/tabla-de-temas.tsx`, add the imports:

```ts
import { type Calificacion, NOMBRE_DE_NIVEL } from "@/lib/dominio/interes"
import { CalificarInteres } from "./calificar-interes"
```

`Propiedades` (lines 15-19) gains `calificaciones: ReadonlyMap<string, Calificacion>` (her rating in `filtros.red`, by topic), and the signature becomes `TablaDeTemas({ temas, filtros, seleccion, calificaciones }: Propiedades)`. After `const CELDA` (line 13) add:

```ts
// From xl only: at 768 and 1024 three buttons would leave the topic's name about 6rem; the side panel rates there.
const SOLO_ANCHO = "hidden xl:table-cell"
```

The header row (lines 32-38) gains a fourth cell after the map. Its width lives on the th, because a `col` cannot be hidden:

```tsx
          <th scope="col" className={cn(SOLO_ANCHO, "w-[14rem] px-2 py-2 text-meta font-medium text-apagado")}>
            Interés
          </th>
```

In the row map (line 41), next to `const elegido`, add `const calificacion = calificaciones.get(tema.id) ?? null`. Under `<Insignias tema={tema} />` (line 57) add the read-only line for narrower screens:

```tsx
                  {calificacion ? (
                    <span className="text-meta text-apagado xl:hidden">
                      Interés: {NOMBRE_DE_NIVEL[calificacion.nivel]}
                    </span>
                  ) : null}
```

After the Autores cell (line 61) add:

```tsx
              <td className={cn(SOLO_ANCHO, "px-2 py-3")}>
                <CalificarInteres temaId={tema.id} red={filtros.red} calificacion={calificacion} />
              </td>
```

In `page.tsx`, after `calificacionDe` (Step 3), build the map the table takes:

```ts
  const calificaciones = new Map(
    visibles.flatMap((tema) => {
      const calificacion = calificacionDe(tema.id)
      return calificacion ? [[tema.id, calificacion] as const] : []
    }),
  )
```

and render the table with `calificaciones={calificaciones}` (not `niveles`):

```tsx
              <TablaDeTemas temas={visibles} filtros={filtros} seleccion={seleccion} calificaciones={calificaciones} />
```

- [ ] **Step 6: Implement the side panel**

```tsx
// app/(app)/biblioteca/temas/panel-de-tema.tsx
import Link from "next/link"
import { clasesDeBoton } from "@/components/ui/clases-de-boton"
import { cuentasDeTema } from "@/lib/dominio/biblioteca/cuentas"
import { type FiltrosDeTemas, hrefDeTemas } from "@/lib/dominio/biblioteca/fila-de-temas"
import { hrefDeTema } from "@/lib/dominio/biblioteca/filtros-de-temas"
import type { TemaResumido } from "@/lib/dominio/biblioteca/temas"
import type { Calificacion } from "@/lib/dominio/interes"
import { CalificarInteres } from "./calificar-interes"
import { Insignias } from "./insignias"

/** The computer's side panel of a topic, built from the list already read (D4); closing keeps the filters. */
export function PanelDeTema({
  tema,
  filtros,
  calificacion,
}: {
  tema: TemaResumido
  filtros: FiltrosDeTemas
  calificacion: Calificacion | null
}) {
  return (
    <section aria-labelledby="panel-titulo" className="grid gap-6 rounded-panel bg-piedra-alta p-5">
      <h2 id="panel-titulo" tabIndex={-1} className="text-pieza text-balance">
        {tema.nombre}
      </h2>
      {tema.descripcion ? <p className="text-cuerpo">{tema.descripcion}</p> : null}
      <p className="text-meta text-apagado">{cuentasDeTema(tema)}</p>
      <Insignias tema={tema} />
      <CalificarInteres temaId={tema.id} red={filtros.red} calificacion={calificacion} conFecha />
      <Link href={hrefDeTema(tema.id)} className={clasesDeBoton({ variante: "callado" })}>
        Ver sus ideas
      </Link>
      <Link
        href={hrefDeTemas(filtros)}
        scroll={false}
        data-cierra-panel={tema.id}
        className={clasesDeBoton({ variante: "callado" })}
      >
        Cerrar el panel
      </Link>
    </section>
  )
}
```

- [ ] **Step 7: Implement «Más filtros»**

In `app/(app)/biblioteca/temas/mas-filtros-de-temas.tsx`, add the imports:

```ts
import { conInteres } from "@/lib/dominio/biblioteca/fila-de-temas"
import { etiquetaDeInteres, FILTROS_DE_INTERES, type FiltroDeInteres, NOMBRE_DE_FILTRO } from "@/lib/dominio/interes"
```

(merge `conInteres` into the existing import block from `fila-de-temas`). Change the signature and body:

```tsx
export function MasFiltrosDeTemas({
  filtros,
  conteos,
  conteosDeInteres,
}: {
  filtros: FiltrosDeTemas
  conteos: ConteosDeTemas
  /** Change 3a: topics per level of her interest in `filtros.red`. */
  conteosDeInteres: Record<FiltroDeInteres, number>
}) {
  const opciones = [
    {
      clave: "tratados",
      texto: conCuenta("Ya los traté", conteos.tratados),
      actual: filtros.tratados === true,
      href: hrefDeTemas(alternarTratados(filtros)),
    },
    {
      clave: "un-autor",
      texto: conCuenta("Un solo autor", conteos.unAutor),
      actual: filtros.unAutor === true,
      href: hrefDeTemas(alternarUnAutor(filtros)),
    },
  ]
  const deInteres = FILTROS_DE_INTERES.map((nivel) => ({
    clave: nivel,
    texto: conCuenta(NOMBRE_DE_FILTRO[nivel], conteosDeInteres[nivel]),
    actual: filtros.interes === nivel,
    href: hrefDeTemas(conInteres(filtros, nivel)),
  }))
  const activos = opciones.filter((opcion) => opcion.actual).length + (filtros.interes ? 1 : 0)
  return (
    <MasOpciones
      titulo={activos === 0 ? "Más filtros" : `Más filtros · ${activos}`}
      forma="boton"
      icono={<Funnel aria-hidden="true" size={ICONO.chico} />}
      abiertaAlInicio={activos > 0}
      className="[&>summary]:w-fit [&>summary]:gap-2 [&>summary]:px-4 [&>summary]:text-meta"
    >
      <div className="grid gap-3">
        <Chips etiqueta="Más filtros de temas" opciones={opciones} />
        <p className="text-meta font-medium text-apagado">Interés</p>
        <Chips etiqueta={etiquetaDeInteres(filtros.red)} opciones={deInteres} />
      </div>
    </MasOpciones>
  )
}

function Chips({
  etiqueta,
  opciones,
}: {
  etiqueta: string
  opciones: { clave: string; texto: string; actual: boolean; href: string }[]
}) {
  return (
    <ul aria-label={etiqueta} className="flex min-w-0 flex-wrap gap-2">
      {opciones.map(({ clave, texto, actual, href }) => (
        <li key={clave}>
          <Link
            href={href}
            scroll={false}
            aria-current={actual ? "page" : undefined}
            className={cn(FORMA_DE_CHIP, TRANSICION_DE_CHIP, CHIP_ELEGIDO)}
          >
            {actual ? <Check aria-hidden="true" weight="bold" size={ICONO.chico} /> : null}
            {texto}
          </Link>
        </li>
      ))}
    </ul>
  )
}
```

Update the doc comment above it to mention «Interés» (change 3a).

- [ ] **Step 8: Run the tests to verify they pass**

Run: `pnpm exec vitest run tests/unit/biblioteca-pagina-temas.test.tsx tests/unit/biblioteca-filtros-de-temas-pantalla.test.tsx`
Expected: PASS. The existing assertion that `MasFiltrosDeTemas` gets `conteos` with exactly three keys still holds (interest counts are their own prop).
Run: `pnpm type && pnpm lint`
Expected: no errors.

- [ ] **Step 9: Commit**

```bash
git add "app/(app)/biblioteca/temas/page.tsx" "app/(app)/biblioteca/temas/tarjeta-de-tema.tsx" "app/(app)/biblioteca/temas/tabla-de-temas.tsx" "app/(app)/biblioteca/temas/panel-de-tema.tsx" "app/(app)/biblioteca/temas/mas-filtros-de-temas.tsx" tests/unit/biblioteca-pagina-temas.test.tsx tests/unit/biblioteca-filtros-de-temas-pantalla.test.tsx
git commit -m "Rate and filter topics by interest from the Temas list

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 11: E2E on the phone

**Files:**
- Create: `tests/e2e/biblioteca-interes.spec.ts`

- [ ] **Step 1: Write the spec**

```ts
// tests/e2e/biblioteca-interes.spec.ts
import { expect, type Locator, type Page, test } from "@playwright/test"
import { ZONA_DE_LA_BIBLIOTECA } from "@/lib/dominio/biblioteca/fechas"
import { diaLocal } from "@/lib/dominio/fechas"
import { pool } from "../integration/db"
import { bloquearRedExterna, revisarConAxe } from "./ayudas"
import {
  type EscenaDeAutoresYTemas,
  OTRO_TEMA,
  sembrarAutoresYTemas,
  TEMA_DE_UN_AUTOR,
  TEMA_PRINCIPAL,
} from "./biblioteca-escena"
import { cajaDe, sobraDeAncho } from "./medidas-de-escritorio"

let escena: EscenaDeAutoresYTemas

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  escena = await sembrarAutoresYTemas()
})

async function nivel(temaId: string, red: string): Promise<string | null> {
  const { rows } = await pool.query<{ nivel: string }>(
    "select nivel from public.tema_interes_vigente where tema_id = $1 and red = $2",
    [temaId, red],
  )
  return rows[0]?.nivel ?? null
}

const tarjeta = (page: Page, nombre: string): Locator =>
  page.getByRole("list", { name: "Temas" }).getByRole("listitem").filter({ hasText: nombre })
const control = (page: Page, nombre: string) => tarjeta(page, nombre).getByRole("group", { name: "Interés en LinkedIn" })

async function calificar(page: Page, nombre: string, boton: string, temaId: string, esperado: string | null) {
  await control(page, nombre).getByRole("button", { name: boton }).click()
  await expect.poll(() => nivel(temaId, "linkedin")).toBe(esperado)
}

test("Coni rates three topics in LinkedIn, removes one with undo, filters by interest and sees it on the topic page", async ({
  page,
}) => {
  await page.goto("/biblioteca/temas?red=linkedin")
  await calificar(page, TEMA_PRINCIPAL, "Alto", escena.carga, "alto")
  await calificar(page, TEMA_DE_UN_AUTOR, "Medio", escena.deUnAutor, "medio")
  await calificar(page, OTRO_TEMA, "Bajo", escena.pausas, "bajo")
  await expect(control(page, TEMA_PRINCIPAL).getByRole("button", { name: "Alto" })).toHaveAttribute(
    "aria-pressed",
    "true",
  )

  // The marked button removes the rating; «Deshacer» writes it back.
  await calificar(page, OTRO_TEMA, "Bajo", escena.pausas, null)
  await expect(page.getByRole("status").filter({ hasText: "Quitaste tu calificación." })).toBeVisible()
  await page.getByRole("button", { name: "Deshacer" }).click()
  await expect.poll(() => nivel(escena.pausas, "linkedin")).toBe("bajo")
  await expect(control(page, OTRO_TEMA).getByRole("button", { name: "Bajo" })).toHaveAttribute("aria-pressed", "true")
  await calificar(page, OTRO_TEMA, "Bajo", escena.pausas, null)

  await page.getByText("Más filtros", { exact: true }).click()
  const interes = page.getByRole("list", { name: "Interés en LinkedIn" })
  await interes.getByRole("link", { name: "Sin calificar · 1" }).click()
  await expect(page).toHaveURL(/[?&]interes=sin(?:&|$)/)
  await expect(page.getByRole("list", { name: "Temas" }).getByRole("listitem")).toHaveCount(1)
  await expect(tarjeta(page, OTRO_TEMA)).toBeVisible()
  await interes.getByRole("link", { name: "Alto · 1" }).click()
  await expect(page).toHaveURL(/[?&]interes=alto(?:&|$)/)
  await expect(page.getByRole("list", { name: "Temas" }).getByRole("listitem")).toHaveCount(1)
  await expect(tarjeta(page, TEMA_PRINCIPAL)).toBeVisible()
  expect(await revisarConAxe(page, "temas filtrados por interés")).toEqual([])

  await page.goto(`/biblioteca/temas/${escena.carga}`)
  const seccion = page.getByRole("region", { name: "Tu interés" })
  const hoy = diaLocal(Date.now(), ZONA_DE_LA_BIBLIOTECA).split("-")
  const linkedin = seccion.getByRole("group", { name: "Interés en LinkedIn" })
  await expect(linkedin.getByRole("button", { name: "Alto" })).toHaveAttribute("aria-pressed", "true")
  await expect(seccion.getByText(`Lo calificaste el ${hoy[2]}-${hoy[1]}`)).toBeVisible()
  const instagram = seccion.getByRole("group", { name: "Interés en Instagram" })
  for (const boton of ["Alto", "Medio", "Bajo"]) {
    await expect(instagram.getByRole("button", { name: boton })).toHaveAttribute("aria-pressed", "false")
  }
  await expect(seccion.getByText("Sin calificar")).toBeVisible()
  expect(await revisarConAxe(page, "página del tema con su interés")).toEqual([])
})

test("the three buttons fit one row of a card at 375 px", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto("/biblioteca/temas?red=linkedin")
  const caja = await cajaDe(tarjeta(page, TEMA_PRINCIPAL))
  const botones = control(page, TEMA_PRINCIPAL).getByRole("button")
  await expect(botones).toHaveCount(3)
  const cajas = await Promise.all([0, 1, 2].map((i) => cajaDe(botones.nth(i))))
  expect(new Set(cajas.map((c) => Math.round(c.top))).size).toBe(1)
  for (const c of cajas) {
    expect(c.left).toBeGreaterThanOrEqual(caja.left)
    expect(c.right).toBeLessThanOrEqual(caja.right)
  }
  expect(await sobraDeAncho(page)).toBe(0)
})
```

The cards' order (most authors first) is not relied on: every locator filters by name.

- [ ] **Step 2: Run it**

Run: `pnpm exec playwright test tests/e2e/biblioteca-interes.spec.ts --project=app`
Expected: PASS, 2 tests. If it fails, fix the code (not the expectations) unless an expectation contradicts the spec.

- [ ] **Step 3: Run the Temas specs it sits next to**

Run, one at a time: `pnpm exec playwright test tests/e2e/biblioteca-temas.spec.ts --project=app`, then `pnpm exec playwright test tests/e2e/biblioteca-temas-por-red.spec.ts --project=app`
Expected: PASS (they assert with `toContainText` and `toHaveCount`, which the buttons do not change).

- [ ] **Step 4: Commit**

```bash
git add tests/e2e/biblioteca-interes.spec.ts
git commit -m "Cover rating and filtering by interest on the phone

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 12: E2E on the computer at 768, 1024 and 1280, and the baselines

**Files:**
- Create: `tests/e2e/biblioteca-interes.escritorio.ts`
- Modify: `tests/e2e/biblioteca-autores-temas.escritorio.ts:70`
- Regenerate: `tests/e2e/biblioteca-autores-temas.escritorio.ts-snapshots/biblioteca-temas-escritorio-escritorio-darwin.png`, `biblioteca-tema-escritorio-escritorio-darwin.png`; `tests/e2e/visual.spec.ts-snapshots/biblioteca-temas-app-darwin.png`, `biblioteca-tema-app-darwin.png`, `biblioteca-temas-falta-angulo-app-darwin.png`

- [ ] **Step 1: Write the spec**

```ts
// tests/e2e/biblioteca-interes.escritorio.ts
import { expect, type Page, test } from "@playwright/test"
import { pool } from "../integration/db"
import { bloquearRedExterna, revisarConAxe } from "./ayudas"
import { type EscenaDeAutoresYTemas, sembrarAutoresYTemas, TEMA_PRINCIPAL } from "./biblioteca-escena"
import { cajaDe, sobraDeAncho } from "./medidas-de-escritorio"

// Runs only in the `escritorio` project. The desktop rule: measured at 768, 1024 and 1280.
const ANCHOS = [768, 1024, 1280] as const
let escena: EscenaDeAutoresYTemas

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  escena = await sembrarAutoresYTemas()
})

async function nivel(temaId: string): Promise<string | null> {
  const { rows } = await pool.query<{ nivel: string }>(
    "select nivel from public.tema_interes_vigente where tema_id = $1 and red = 'linkedin'",
    [temaId],
  )
  return rows[0]?.nivel ?? null
}

const grupoDelPanel = (page: Page) =>
  page.getByRole("region", { name: TEMA_PRINCIPAL }).getByRole("group", { name: "Interés en LinkedIn" })

test("the side panel rates at every width; the table's «Interés» column shows from 1280 and follows the panel", async ({
  page,
}) => {
  const hallazgos: string[] = []
  for (const ancho of ANCHOS) {
    await page.setViewportSize({ width: ancho, height: 900 })
    await page.goto(`/biblioteca/temas?red=linkedin&t=${escena.carga}`)
    const panel = page.getByRole("region", { name: TEMA_PRINCIPAL })
    const grupo = grupoDelPanel(page)
    await expect(grupo.getByRole("button")).toHaveCount(3)
    const caja = await cajaDe(panel)
    for (const i of [0, 1, 2]) {
      const boton = await cajaDe(grupo.getByRole("button").nth(i))
      expect(boton.left).toBeGreaterThanOrEqual(caja.left)
      expect(boton.right).toBeLessThanOrEqual(caja.right)
    }
    const columna = page.getByRole("table", { name: "Temas" }).getByRole("columnheader", { name: "Interés" })
    if (ancho >= 1280) await expect(columna).toBeVisible()
    else await expect(columna).toBeHidden()
    expect(await sobraDeAncho(page)).toBe(0)
    hallazgos.push(...(await revisarConAxe(page, `temas con panel a ${ancho}`)))
  }
  expect(hallazgos).toEqual([])

  // At 1280 the row and the panel are two controls of one rating: saving from the panel refreshes the row.
  await grupoDelPanel(page).getByRole("button", { name: "Medio" }).click()
  await expect.poll(() => nivel(escena.carga)).toBe("medio")
  const fila = page.getByRole("table", { name: "Temas" }).getByRole("row", { name: new RegExp(TEMA_PRINCIPAL) })
  await expect(fila.getByRole("group", { name: "Interés en LinkedIn" }).getByRole("button", { name: "Medio" })).toHaveAttribute(
    "aria-pressed",
    "true",
  )
})

test("a topic's page puts «Tu interés» in the panel column, above the pillars, at every width", async ({ page }) => {
  const hallazgos: string[] = []
  for (const ancho of ANCHOS) {
    await page.setViewportSize({ width: ancho, height: 900 })
    await page.goto(`/biblioteca/temas/${escena.carga}`)
    const seccion = page.getByRole("region", { name: "Tu interés" })
    const panel = await cajaDe(page.getByTestId("pagina-panel"))
    const principal = await cajaDe(page.getByTestId("pagina-principal"))
    const interes = await cajaDe(seccion)
    expect(interes.left).toBeGreaterThanOrEqual(panel.left)
    expect(interes.right).toBeLessThanOrEqual(panel.right)
    expect(interes.left).toBeGreaterThan(principal.right)
    const pilares = await cajaDe(page.getByRole("region", { name: "Pilares" }))
    expect(interes.bottom).toBeLessThanOrEqual(pilares.top)
    expect(await sobraDeAncho(page)).toBe(0)
    hallazgos.push(...(await revisarConAxe(page, `página del tema a ${ancho}`)))
  }
  expect(hallazgos).toEqual([])
})
```

«Pilares» is a region because `PilaresDelTema` renders `<Seccion titulo="Pilares">` (`app/(app)/biblioteca/temas/[id]/pilares-del-tema.tsx:137`), a `section` labelled by its heading.

- [ ] **Step 2: Update the column list the existing desktop spec expects (1280 shows the new column)**

`tests/e2e/biblioteca-autores-temas.escritorio.ts:70`:

```ts
  await expect(tabla.getByRole("columnheader")).toHaveText(["Tema", "Ideas sacadas", "Autores", "Interés"])
```

- [ ] **Step 3: Run the desktop specs, one at a time**

Run: `pnpm exec playwright test tests/e2e/biblioteca-interes.escritorio.ts --project=escritorio`
Expected: PASS, 2 tests.
Run: `pnpm exec playwright test tests/e2e/biblioteca-temas-por-red.escritorio.ts --project=escritorio`, then `pnpm exec playwright test tests/e2e/biblioteca-pilares.escritorio.ts --project=escritorio`
Expected: PASS.
Run: `pnpm exec playwright test tests/e2e/biblioteca-autores-temas.escritorio.ts --project=escritorio`
Expected: the functional tests PASS; the visual test FAILS on `biblioteca-temas-escritorio.png` and `biblioteca-tema-escritorio.png` (the new control).

- [ ] **Step 4: Regenerate the five baselines and look at them**

Run: `pnpm exec playwright test tests/e2e/biblioteca-autores-temas.escritorio.ts --project=escritorio -g "visual" --update-snapshots`
Run: `pnpm exec playwright test tests/e2e/visual.spec.ts --project=app -g "biblioteca: Autores and Temas on the phone|biblioteca: Temas with an angle that falls short" --update-snapshots`
Then open each of the five PNGs with the Read tool and check: three chips per card on the phone, one row; «Tu interés» above «Pilares» on the topic page; the panel's control at 1280 with the «Interés» column; nothing overlaps; no stray dates (the scenes have no ratings, so every line says «Sin calificar»). Run both commands again without `--update-snapshots`: PASS.

- [ ] **Step 5: Commit**

```bash
git add tests/e2e/biblioteca-interes.escritorio.ts tests/e2e/biblioteca-autores-temas.escritorio.ts tests/e2e/biblioteca-autores-temas.escritorio.ts-snapshots/biblioteca-temas-escritorio-escritorio-darwin.png tests/e2e/biblioteca-autores-temas.escritorio.ts-snapshots/biblioteca-tema-escritorio-escritorio-darwin.png tests/e2e/visual.spec.ts-snapshots/biblioteca-temas-app-darwin.png tests/e2e/visual.spec.ts-snapshots/biblioteca-tema-app-darwin.png tests/e2e/visual.spec.ts-snapshots/biblioteca-temas-falta-angulo-app-darwin.png
git commit -m "Measure the interest control on the computer and refresh the baselines

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 13: Verify

- [ ] **Step 1: Static checks**

Run: `pnpm type && pnpm lint`
Expected: no errors. Then `head -1 "app/(app)/biblioteca/temas/calificar-interes.tsx"` prints `"use client"`.

- [ ] **Step 2: Unit**

Run: `pnpm test:run`
Expected: PASS, whole suite.

- [ ] **Step 3: Integration, each touched file alone**

Run, one at a time:
`pnpm test:db tests/integration/tema-calificaciones.test.ts`
`pnpm test:db tests/integration/interes.test.ts`
`pnpm test:db tests/integration/taller-sugerencias-datos.test.ts`
`pnpm test:db tests/integration/fusiones.test.ts`
`pnpm test:db tests/integration/taller-panel.test.ts` (the Taller's panel calls the reader for real)
`pnpm test:db tests/integration/taller-sugerencias.test.ts`
Expected: PASS each.

- [ ] **Step 4: E2E, one spec at a time**

`pnpm exec playwright test tests/e2e/biblioteca-interes.spec.ts --project=app`
`pnpm exec playwright test tests/e2e/biblioteca-temas.spec.ts --project=app`
`pnpm exec playwright test tests/e2e/biblioteca-temas-por-red.spec.ts --project=app`
`pnpm exec playwright test tests/e2e/biblioteca-interes.escritorio.ts --project=escritorio`
`pnpm exec playwright test tests/e2e/biblioteca-autores-temas.escritorio.ts --project=escritorio`
`pnpm exec playwright test tests/e2e/biblioteca-temas-por-red.escritorio.ts --project=escritorio`
`pnpm exec playwright test tests/e2e/biblioteca-pilares.escritorio.ts --project=escritorio`
`pnpm exec playwright test tests/e2e/taller.escritorio.ts --project=escritorio`
`pnpm exec playwright test tests/e2e/visual.spec.ts --project=app -g "biblioteca"`
Expected: PASS each.

- [ ] **Step 5: Render the real routes**

With the dev server running (`pnpm dev`, signed in as Coni's local account through the app), load `/biblioteca/temas?red=linkedin`, `/biblioteca/temas?red=linkedin&interes=sin`, `/biblioteca/temas/<a topic id>` and `/taller`, and confirm each answers 200 with no server error in the dev log (`grep -i "error" ` on the dev server output). A client boundary mistake only shows at request time.

- [ ] **Step 6: No dashes in the new copy**

Run: `git diff origin/main --name-only | grep -E '\.(ts|tsx|sql)$' | xargs grep -nP '[\x{2013}\x{2014}]'`
Expected: no output.

- [ ] **Step 7: Dry run against production**

Run: `supabase db push --dry-run`
Expected: exactly two migrations listed, `20261217000100_tema_calificaciones.sql` and `20261217000200_calificaciones_siguen_la_fusion.sql`, and nothing else. If anything else shows up, stop and tell Federico.

---

### Task 14: Roll out

Per the standing authorisation (issue on the board, CI green, reviews, dry run): this change adds a table, a view, two functions and a trigger; it deletes and rewrites nothing, so it does not need Federico's extra OK. No Trigger.dev deploy: the Taller computes suggestions on page load (`lib/taller/panel.ts:70`).

- [ ] **Step 1: Open the PR**

`git push -u origin feat/territorio-3a`, then `gh pr create` with a body that says what 3a does, lists the two migrations, says «Part of #25 (3a). #25 stays open for 3b and 3c.» and **does not** use `Closes`/`Fixes`, and ends with the attribution line. Move the board card of #25 to «Para Revisar» (project `PVT_kwDOEFiqEs4Bps25`, field `PVTSSF_lADOEFiqEs4Bps25zhoHPq4`, option `df73e18b`).

- [ ] **Step 2: Wait for CI and the review**

Watch CI in the background (`gh pr checks --watch`) and act as soon as it ends. Run `superpowers:requesting-code-review` on the diff and fix what it finds before merging.

- [ ] **Step 3: Database first**

Run: `supabase db push --dry-run` (same two migrations), then `supabase db push`.
Then a read-only check on production:

```sql
select count(*) from public.tema_calificaciones;                       -- 0
select count(*) from public.tema_interes_vigente;                      -- 0
select tgname from pg_trigger where tgname = 'calificaciones_siguen_la_fusion';  -- 1 row
select has_function_privilege('anon', 'public.calificar_tema(uuid, text, text)', 'execute');  -- false
```

- [ ] **Step 4: Merge and confirm the deploy**

`gh pr merge --squash --delete-branch`. Then confirm the Vercel production deployment of the merge commit is `READY` (Vercel MCP `list_deployments`, or `vercel ls`), and that the live app serves it: load `https://conidolly.vercel.app/biblioteca/temas?red=linkedin` signed in and see the three buttons on a card (a stale browser cache is not a failure: hard refresh first).

- [ ] **Step 5: Paperwork**

Update `docs/TRASPASO.md`: migrations applied up to `20261217000200`, and a short entry for 3a (table, view, trigger, where the control lives, the weights). Commit it on `main` through a small docs PR. Move #25's card back to «En curso» or leave it in «Para Revisar» per the board's rule for multi-part issues (it is not «Listo» until 3c). Update the memory note «Pedido de Coni: 29 cambios» with «3a en producción 17-12».

---

## Spec vs code

1. **Two migrations, not one.** The spec names `20261217000100_tema_calificaciones.sql`. The plan adds `20261217000200_calificaciones_siguen_la_fusion.sql` for the merge trigger, so Task 2 can apply it with `supabase migration up` without resetting the local database.
2. **A trigger on `fusiones`, not edits to the merge functions.** The spec says `fusionar_par_de_temas` and `unir_temas_a_mano` write the rows. All three merge paths, and the undo, end by changing `fusiones.estado`, so one trigger covers them without redefining 120-line functions that could drift.
3. **Undo keeps a rating Coni gave after the merge.** The spec says the undo restores «as they were just before that fusion». The plan restores the winner only where its latest row is still this merge's row. If Coni re-rated the winner after the merge, her newer rating stays. This follows Federico's 2026-11-09 rule that an undo never overwrites what she changed since. **Federico decides:** keep it, or restore exactly. Federico kept it (16-12-2026). The trigger writes only to the winner: the loser's history is never touched and comes back into the view as soon as its `fusionado_en` is null again, so «restore both topics' ratings» holds.
4. **A removal on the winner counts as the newer word.** If the winner's last row is a «sin» newer than the loser's rating, the merge does not bring the loser's level back. The spec compares «current ratings» and does not cover this case.
5. **`creada_en` defaults to `clock_timestamp()`, not `now()`.** This orders rows within one transaction: a merge and its undo, and the integration tests.
6. **Ratings are deleted with their topic (`on delete cascade`).** The spec says «nothing is ever deleted». That still holds for ratings, but `recalcular_tema` and the cleanups delete whole topics, and a rating cannot outlive its topic. `fusion_id` is `on delete set null`.
7. **The desktop «Interés» column shows only from xl (1280).** At 768 and 1024, three buttons would leave the topic name about 6rem. There, the row shows a read-only «Interés: Alto» and the side panel has the control at every desktop width. **Federico decides** if he wants another arrangement.
8. **«Only Coni sees the controls; other sessions see read-only».** This is moot today: every Temas page calls `exigirConi()`, so other sessions get 404. No read-only variant is built.
9. **«With no network chosen, no control» and «hidden when no network»** do not apply. Temas always has a network: from the address, then the stored one, then LinkedIn.
10. **The «Interés» filter is kept when she switches network.** It then means her interest in the new network, like the other switches. It also counts toward «Más filtros · N».
11. **Origin `carta` is allowed by the check but unused** until change 11 (#36).
12. **The topic page lists Instagram first, then LinkedIn**, as the spec says. Pillars list LinkedIn first (`REDES`), so the two sections differ in order on the same page.
