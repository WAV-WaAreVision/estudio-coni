# Change 6c-4 · Provisional pillar for claims without topic Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A live claim without topic stores its nearest topic (score 0.5 or more) as `tema_provisorio_id`, and the hooks
library and the claim page show that topic's pillars per network, marked «provisorio», until the claim enters a topic.

**Architecture:** One migration adds `afirmaciones.tema_provisorio_id` and `parecido_provisorio` (both or neither, never
beside a real topic; a plain uuid, no foreign key), triggers that drop them when the claim enters a topic or the
provisional topic is deleted or merged,
`calibraciones_de_parecido.pilar_provisorio` (default 0.5), the view `pilares_provisorios`, and replaces the 6b view
`biblioteca_de_ganchos` so `pilares` falls back to the provisional pillars with `provisorio: true`. A new module
`lib/ingesta/pilar-provisorio.ts` (`asignarTemasProvisorios`) runs at the end of `mantenerTemas` (every 10 minutes): no
Claude, no Voyage, only `tema_mas_cercano` over the vectors already stored. The screens read the pillars from the views;
a pure helper (`lib/dominio/biblioteca/pilar-provisorio.ts`) writes «X (LinkedIn) · Y (Instagram)».

**Tech Stack:** TypeScript strict, Next.js 16 App Router (server components), Supabase Postgres (views with
`security_invoker`, plpgsql trigger), Zod 4, Vitest (unit, integration against local Supabase), Playwright (phone
project `app`, desktop project `escritorio`).

Spec: `docs/superpowers/specs/2026-11-28-pilar-provisorio-6c4-design.md` (authoritative, approved by Federico).

## Ajustes a la spec

Places where the code does not match the spec, or where the spec leaves a choice open. The plan follows the code and
says so here; nothing is changed silently.

1. **`tema_provisorio_id` has no foreign key; triggers on `temas` clear it.** A second foreign key from
   `afirmaciones` to `temas` makes every unqualified `temas ( ... )` PostgREST embed ambiguous («more than one
   relationship was found»): five in `lib/datos` and possibly some in conidolly-ingesta, which shares the database.
   Production applies the migration before the app deploy, so those embeds would break in between. So the column is a
   plain uuid, and `soltar_provisorios_del_tema` (security definer) runs `after delete` on `temas` and `after update of
   fusionado_en` when it becomes not null, nulling both columns on the claims that point to that topic (topics are
   deleted for real: `recalcular_tema` deletes a topic with no claims left). `soltar_tema_provisorio` stays a plain
   `before update` trigger on `afirmaciones` that nulls both columns when `tema_id` is set or `tema_provisorio_id`
   becomes null. Integration tests delete and merge a provisional topic and pin that `afirmaciones` has a single
   foreign key to `temas`. **Never add a foreign key on `tema_provisorio_id`, and never qualify the existing
   `temas ( ... )` embeds.**
2. **`pilar_provisorio` is `numeric`**, like the other five thresholds of `calibraciones_de_parecido` (all `numeric`,
   read with `z.coerce.number()`); the spec said `double precision`. `parecido_provisorio` stays `double precision`, the
   type `tema_mas_cercano` returns.
3. **Who creates calibrations.** New rows come from the SQL function `aplicar_prueba_de_modelo`
   (20261111000200), called by `lib/modelo/aplicar.ts`, not by `probar-modelo-de-huellas`. It inserts named columns, so
   nothing breaks and a new model's calibration takes 0.5 again (no percentile translation of this threshold). The
   plan leaves the function untouched, as the spec says («take the default»). Flagged for Federico in the report.
4. **`pilares_provisorios` columns.** Besides `afirmacion_id, red, pilar_id, nombre, parecido` it carries `principal`
   (`fuerza = 'alta'`) and `orden` (the pillar's order) so the 6b view and the claim page can order provisional pillars
   the way 6b orders real ones. `nombre` is `coalesce(nombre_corto, nombre)` and only active pillars count, exactly as
   6b. Hidden claims (`excluida`) are left out.
5. **The hooks table and the phone card show no pillars today** (only the panel and the hook's page do). The plan adds
   one muted line «Pilar provisorio: X (LinkedIn) · Y (Instagram)» under the phrase in the table and in the card, and a
   « · provisorio» marker on each network row of the panel / hook page. Real pillars stay out of the table and card.
6. **«Sin red» keeps the 6b rule** (`pilares` is empty). A provisional hook has pillars, so it leaves «Sin red»; a hook
   whose real topic has no pillar stays in «Sin red» (production has none: all 13 topics have a pillar).
7. **«Sin tema todavía» only on the claim page**, as the spec says. The author page, the material map and the «Mostrar»
   notice keep «Sin tema todavía». Flagged for Federico.
8. **No filter code changes.** `filtrarGanchos` reads `gancho.pilares`, which the replaced view now fills. Unit tests pin
   the behavior with provisional pillars.
9. **When the step does not run.** `mantenimientoFrecuente` skips the whole topics job while Claude is paused
   (`PAUSADO_CLAUDE`, lib/mantenimiento/ejecutar.ts), and a Claude failure inside `formarTemas` aborts the job before
   the step. Then provisional topics wait for the next good run. The step also runs when the embeddings hit the
   monthly limit (it costs nothing).
10. **Deploy order matters.** `leerCalibracion` selects `pilar_provisorio` and the claim page reads
    `pilares_provisorios`: the migration must reach a database before the Trigger deploy and the app that use it. The
    hooks reader accepts a row without `provisorio` so the library survives either order.
11. **The step is one SQL statement.** `asignar_temas_provisorios(p_umbral numeric) returns jsonb` (security definer,
    `search_path = ''`, service role only) updates every live claim with a vector and no topic in one `update ... from`
    over `tema_mas_cercano`, writes only rows whose value changed, and rechecks `a.tema_id is null`, so a claim that
    enters a topic while the step waits for its row keeps no provisional one. It answers
    `{revisadas, con_provisorio, cambiadas}`; `asignarTemasProvisorios` is one `rpc` call. A failure of the step is
    logged and answered as `provisorios: null` so it never drops `tope` or the provider pause; the next run retries.
12. **Accepted gaps of the threshold.** The nearest topic may have no active pillar outside the layers: the claim then
    gets a provisional topic but no provisional pillar, and its hook stays in «Sin red». Accepted: it matches the
    spec's «tema más parecido» (the nearest topic, not the nearest topic with pillars); production has none today. And a
    model switch resets `pilar_provisorio` to 0.5 (the new calibration takes the column default, not a translated
    value). To revisit when switching models.

## Conventions for every task

- Worktree: `~/Projects/estudio-coni/.worktrees/pilar-6c4`, branch `feat/pilar-6c4`. Work only there. Never push,
  deploy, touch staging or production, or deploy Trigger. Never run SQL against a remote database.
- First time in the worktree: `pnpm install --frozen-lockfile` (it has no `node_modules`).
- Local database: `colima start` and `pnpm exec supabase start` if they are not running. Apply new migrations with
  `pnpm exec supabase migration up`. Never `supabase db reset` (nor `pnpm db:reset`).
- Unit: `pnpm exec vitest run <file>` (the default config excludes integration and e2e).
- Integration: `pnpm exec vitest run --config vitest.integration.config.ts <file>` (files run one after another).
- e2e: `pnpm exec playwright test <file> --project=app` (phone) or `--project=escritorio` (desktop); the config builds
  and starts the app itself.
- After the migration: `pnpm db:types` and stage `lib/supabase/database.types.ts`.
- Format with `pnpm exec biome check --write <files>` (safe only, never `--unsafe`).
- Stage files by explicit path. Every commit message is English and ends with a blank line and
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- TypeScript strict: no `any`, no `@ts-expect-error`, no non-null assertions, no silent `catch`.
- No em dashes anywhere (code strings, comments, docs, test data). Spanish domain names; comments in English and only
  for the why. Texts for Coni: Chilean Spanish, «tú».
- Pillar names always come from `categorias` (through the views); never write a pillar name in app code. Network names
  come from `NOMBRE_DE_RED`, as everywhere else.
- Colors and type only through the existing tokens (`text-meta`, `text-apagado`, ...). Desktop keeps the existing
  layouts of both pages (the hooks table beside the 20rem panel; the claim page's two columns).
- Never read or print `.env*` or any key.

## File structure

| File | Responsibility |
|---|---|
| `supabase/migrations/20261128000200_pilar_provisorio.sql` | columns, checks, index, triggers, calibration column, `pilares_provisorios`, replaced `biblioteca_de_ganchos` |
| `tests/integration/pilar-provisorio-esquema.test.ts` | triggers, checks, topic delete and merge, no foreign key, calibration default, both views, who reads them |
| `lib/supabase/database.types.ts` | regenerated |
| `lib/dominio/parecido.ts` | `Calibracion.pilarProvisorio`, `CALIBRACION_INICIAL.pilarProvisorio = 0.5` |
| `lib/datos/huellas.ts` | `leerCalibracion` reads `pilar_provisorio` |
| `tests/unit/parecido.test.ts`, `tests/integration/huellas-datos.test.ts` | the calibration's new value |
| `lib/ingesta/pilar-provisorio.ts` | `asignarTemasProvisorios` |
| `tests/integration/pilar-provisorio.test.ts` | threshold, exclusions, clearing, writes only changes |
| `lib/mantenimiento/temas.ts` | runs the step, `provisorios` in the result |
| `tests/integration/mantenimiento-temas.test.ts`, `tests/unit/mantenimiento-ejecutar.test.ts` | the hook-up and the result shape |
| `lib/dominio/biblioteca/pilar-provisorio.ts` | pure: `PilarProvisorio`, `textoDePilaresProvisorios`, `lineaDePilarProvisorio`, texts |
| `tests/unit/biblioteca-pilar-provisorio.test.ts` | the pure helper |
| `lib/dominio/biblioteca/ganchos.ts`, `lib/datos/ganchos.ts` | `PilarDeGancho.provisorio` and its reading |
| `tests/integration/datos-ganchos.test.ts`, `tests/unit/biblioteca-filtros-de-ganchos.test.ts` | provisional hooks read and filtered |
| `app/(app)/biblioteca/ganchos/detalle-de-gancho.tsx`, `tabla-de-ganchos.tsx`, `tarjeta-de-gancho.tsx` | the «provisorio» marker and line |
| `tests/unit/biblioteca-ganchos-pantalla.test.tsx` | the three screens |
| `lib/dominio/biblioteca/etiquetas-de-afirmacion.ts`, `lib/datos/afirmaciones.ts`, `tests/fixtures/afirmaciones.ts` | `AfirmacionLeida.pilaresProvisorios` and its reading |
| `tests/integration/datos-afirmaciones.test.ts` | the claim's provisional pillars read |
| `app/(app)/biblioteca/afirmaciones/[id]/cabecera-de-afirmacion.tsx` | «Sin tema todavía» and «Pilar provisorio» |
| `tests/unit/biblioteca-etiquetas-pantalla.test.tsx` | the claim header |
| `tests/e2e/biblioteca-escena.ts` | `sembrarGanchoProvisorio` and its constants |
| `tests/e2e/biblioteca-pilar-provisorio.spec.ts` | phone: filter by a provisional-only pillar, hook page, claim page |
| `tests/e2e/biblioteca-pilar-provisorio.escritorio.ts` | desktop and captures at 375, 768, 1024, 1280 |

## Batches

| Batch | Tasks | Needs |
|---|---|---|
| Lote 1 · Database | 1, 2, 3 | nothing |
| Lote 2 · Computing and maintenance | 4, 5, 6 | Lote 1 |
| Lote 3 · Screens | 7, 8, 9, 10, 11 | Lote 1 (it touches no file of Lote 2; on the same branch run it after Lote 2) |
| Lote 4 · e2e, visual and full verification | 12, 13, 14 | Lotes 1, 2 and 3 |

---

# Lote 1 · Database (one implementer)

**Before you start:** read «Ajustes a la spec» and «Conventions for every task». This batch adds the migration, its
integration tests and the regenerated types. Nothing in `lib/` or `app/` changes.

### Task 1: The failing integration tests

**Files:**
- Create: `tests/integration/pilar-provisorio-esquema.test.ts`

- [ ] **Step 1: Write the tests**

```ts
import { randomUUID } from "node:crypto"
import type pg from "pg"
import { afterAll, describe, expect, it } from "vitest"
import { asumir, CONI, como, comoConi, comoMantenedor, comoOtra, comoPostgres, fallaCon, pool } from "./db"

afterAll(() => pool.end())

const CENTROIDE = `[${Array.from({ length: 1024 }, () => "0.1").join(",")}]`

interface Escena {
  autor: string
  material: string
  /** Mujeres líderes (LinkedIn), Game Over Impostora and the TDAH layer (Instagram). */
  cercano: string
  /** Diagnóstico doble (LinkedIn). */
  real: string
  /** Merged into `cercano`, with Mi nueva partida (Instagram). */
  fusionado: string
  /** No claims and no pillars: deleted by a test. */
  suelto: string
}

interface Extra {
  tema?: string | null
  provisorio?: string | null
  parecido?: number | null
  gancho?: string | null
  excluida?: boolean
}

async function uno(c: pg.PoolClient, sql: string, params: unknown[] = []): Promise<string> {
  const { rows } = await c.query<{ id: string }>(sql, params)
  const id = rows[0]?.id
  if (!id) throw new Error(`No se creó: ${sql.slice(0, 60)}`)
  return id
}

/** As postgres, inside the test's transaction. */
async function sembrar(c: pg.PoolClient): Promise<Escena> {
  const sufijo = randomUUID().slice(0, 8)
  const autor = await uno(c, "insert into public.autores (nombre, tipo) values ($1, 'persona') returning id", [
    `Autora provisoria ${sufijo}`,
  ])
  const material = await uno(
    c,
    `insert into public.materiales (titulo, tipo, autor_id, rol, texto_pegado, declaracion_sin_pacientes_en, subido_por, estado)
     values ($1, 'documento', $2, 'referente', 'texto', now(), $3, 'listo') returning id`,
    [`Material provisorio ${sufijo}`, autor, CONI],
  )
  const tema = (nombre: string, fusionadoEn: string | null = null) =>
    uno(
      c,
      "insert into public.temas (nombre, centroide, fusionado_en) values ($1, $2::extensions.vector, $3) returning id",
      [`${nombre} ${sufijo}`, CENTROIDE, fusionadoEn],
    )
  const cercano = await tema("Tema cercano")
  const real = await tema("Tema real")
  const fusionado = await tema("Tema fusionado", cercano)
  const suelto = await tema("Tema suelto")
  await c.query(
    `insert into public.tema_pilares (tema_id, pilar_id, red, es_capa, fuerza, origen)
     select f.tema_id, cat.id, cat.red, cat.es_capa, f.fuerza, 'coni'
       from (values ($1::uuid, 'mujeres-lideres', 'alta'), ($1::uuid, 'game-over-impostora', 'alta'),
                    ($1::uuid, 'capa-tdah', null), ($2::uuid, 'diagnostico-doble', 'alta'),
                    ($3::uuid, 'mi-nueva-partida', 'alta')) as f (tema_id, slug, fuerza)
       join public.categorias cat on cat.slug = f.slug`,
    [cercano, real, fusionado],
  )
  return { autor, material, cercano, real, fusionado, suelto }
}

function afirmacion(c: pg.PoolClient, e: Escena, extra: Extra = {}): Promise<string> {
  return uno(
    c,
    `insert into public.afirmaciones
       (material_id, autor_id, tramo, ubicacion, texto, cita, tipo, evidencia, tema_id, tema_provisorio_id,
        parecido_provisorio, gancho, excluida)
     values ($1, $2, 0, '{"pagina":1}'::jsonb, 'Una idea', 'cita', 'dato', 'estudio', $3, $4, $5, $6, $7) returning id`,
    [
      e.material,
      e.autor,
      extra.tema ?? null,
      extra.provisorio ?? null,
      extra.parecido ?? null,
      extra.gancho ?? null,
      extra.excluida ?? false,
    ],
  )
}

async function provisorioDe(c: pg.PoolClient, id: string) {
  const { rows } = await c.query<{ tema_provisorio_id: string | null; parecido_provisorio: number | null }>(
    "select tema_provisorio_id, parecido_provisorio from public.afirmaciones where id = $1",
    [id],
  )
  return rows[0]
}

interface FilaProvisoria {
  red: string
  nombre: string
  principal: boolean
  parecido: number
}

const provisoriosDe = async (c: pg.PoolClient, id: string) =>
  (
    await c.query<FilaProvisoria>(
      `select red, nombre, principal, parecido from public.pilares_provisorios
        where afirmacion_id = $1 order by red, nombre`,
      [id],
    )
  ).rows

const pilaresDelGancho = async (c: pg.PoolClient, id: string) => {
  const { rows } = await c.query<{ pilares: { red: string; nombre: string; provisorio: boolean }[] }>(
    "select pilares from public.biblioteca_de_ganchos where afirmacion_id = $1",
    [id],
  )
  return rows[0]?.pilares.map((p) => [p.red, p.nombre, p.provisorio])
}

describe("afirmaciones.tema_provisorio_id", () => {
  it("drops the provisional topic and its score when the claim enters a topic", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      const id = await afirmacion(c, e, { provisorio: e.cercano, parecido: 0.6 })
      await c.query("update public.afirmaciones set tema_id = $2 where id = $1", [id, e.real])
      expect(await provisorioDe(c, id)).toEqual({ tema_provisorio_id: null, parecido_provisorio: null })
    })
  })

  it("refuses a score without its topic, a topic without its score, and a provisional topic beside a real one", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      const valores = (extra: Extra) => [
        e.material,
        e.autor,
        extra.tema ?? null,
        extra.provisorio ?? null,
        extra.parecido ?? null,
      ]
      const insertar = `insert into public.afirmaciones
          (material_id, autor_id, tramo, ubicacion, texto, cita, tipo, evidencia, tema_id, tema_provisorio_id,
           parecido_provisorio)
        values ($1, $2, 0, '{"pagina":1}'::jsonb, 'Una idea', 'cita', 'dato', 'estudio', $3, $4, $5)`
      expect((await fallaCon(c, insertar, valores({ parecido: 0.6 }))).code).toBe("23514")
      expect((await fallaCon(c, insertar, valores({ provisorio: e.cercano }))).code).toBe("23514")
      expect((await fallaCon(c, insertar, valores({ tema: e.real, provisorio: e.cercano, parecido: 0.6 }))).code).toBe(
        "23514",
      )
    })
  })

  it("drops the score with its topic when that topic is deleted", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      const id = await afirmacion(c, e, { provisorio: e.suelto, parecido: 0.55 })
      await c.query("delete from public.temas where id = $1", [e.suelto])
      expect(await provisorioDe(c, id)).toEqual({ tema_provisorio_id: null, parecido_provisorio: null })
    })
  })

  it("drops the provisional topic when that topic is merged, and leaves the other claims alone", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      const delFusionado = await afirmacion(c, e, { provisorio: e.suelto, parecido: 0.55 })
      const otra = await afirmacion(c, e, { provisorio: e.cercano, parecido: 0.6 })
      await c.query("update public.temas set fusionado_en = $2 where id = $1", [e.suelto, e.cercano])
      expect(await provisorioDe(c, delFusionado)).toEqual({ tema_provisorio_id: null, parecido_provisorio: null })
      expect(await provisorioDe(c, otra)).toEqual({ tema_provisorio_id: e.cercano, parecido_provisorio: 0.6 })
    })
  })

  it("is not a foreign key, so temas keeps a single relationship with afirmaciones", async () => {
    await como(comoPostgres, async (c) => {
      const { rows } = await c.query<{ n: number }>(
        `select count(*)::int as n from pg_constraint
          where contype = 'f' and conrelid = 'public.afirmaciones'::regclass and confrelid = 'public.temas'::regclass`,
      )
      expect(rows).toEqual([{ n: 1 }])
    })
  })
})

describe("calibraciones_de_parecido.pilar_provisorio", () => {
  it("is 0.5 in version 1 and by default, and stays between 0 and 1", async () => {
    await como(comoPostgres, async (c) => {
      const inicial = await c.query<{ p: number }>(
        "select pilar_provisorio::float8 as p from public.calibraciones_de_parecido where version = 1",
      )
      expect(inicial.rows).toEqual([{ p: 0.5 }])
      const nueva = await c.query<{ p: number }>(
        `insert into public.calibraciones_de_parecido (version, modelo, tema, grupo, fusion, puente_min, puente_max, motivo)
         values (2, 'voyage-4', 0.6, 0.6, 0.6, 0.4, 0.6, 'x') returning pilar_provisorio::float8 as p`,
      )
      expect(nueva.rows).toEqual([{ p: 0.5 }])
      const fuera = await fallaCon(
        c,
        `insert into public.calibraciones_de_parecido
           (version, modelo, tema, grupo, fusion, puente_min, puente_max, pilar_provisorio, motivo)
         values (3, 'voyage-4', 0.6, 0.6, 0.6, 0.4, 0.6, 1.5, 'x')`,
      )
      expect(fuera.code).toBe("23514")
    })
  })
})

describe("pilares_provisorios", () => {
  it("gives one row per network and pillar of the nearest topic, without layers", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      const id = await afirmacion(c, e, { provisorio: e.cercano, parecido: 0.61 })
      await asumir(c, comoConi)
      expect(await provisoriosDe(c, id)).toEqual([
        { red: "instagram", nombre: "Game Over Impostora", principal: true, parecido: 0.61 },
        { red: "linkedin", nombre: "Mujeres líderes", principal: true, parecido: 0.61 },
      ])
    })
  })

  it("leaves out a merged nearest topic and a hidden claim", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      const deFusionado = await afirmacion(c, e, { provisorio: e.fusionado, parecido: 0.7 })
      const oculta = await afirmacion(c, e, { provisorio: e.cercano, parecido: 0.7, excluida: true })
      await asumir(c, comoConi)
      expect(await provisoriosDe(c, deFusionado)).toEqual([])
      expect(await provisoriosDe(c, oculta)).toEqual([])
    })
  })

  it("is read by Coni and the maintainer, by no one else", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      const id = await afirmacion(c, e, { provisorio: e.cercano, parecido: 0.61 })
      await asumir(c, comoMantenedor)
      expect(await provisoriosDe(c, id)).toHaveLength(2)
      await asumir(c, comoOtra)
      expect(await provisoriosDe(c, id)).toEqual([])
    })
  })
})

describe("biblioteca_de_ganchos with provisional pillars", () => {
  it("falls back to the nearest topic's pillars, marked provisional, only for a hook without topic", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      const provisoria = await afirmacion(c, e, { provisorio: e.cercano, parecido: 0.61, gancho: "Gancho sin tema" })
      const conTema = await afirmacion(c, e, { tema: e.real, gancho: "Gancho con tema" })
      await asumir(c, comoConi)
      expect(await pilaresDelGancho(c, provisoria)).toEqual([
        ["instagram", "Game Over Impostora", true],
        ["linkedin", "Mujeres líderes", true],
      ])
      expect(await pilaresDelGancho(c, conTema)).toEqual([["linkedin", "Diagnóstico doble", false]])
    })
  })

  it("shows no pillar when the nearest topic was merged", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      const id = await afirmacion(c, e, { provisorio: e.fusionado, parecido: 0.7, gancho: "Gancho de un fusionado" })
      await asumir(c, comoConi)
      expect(await pilaresDelGancho(c, id)).toEqual([])
    })
  })
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm exec vitest run --config vitest.integration.config.ts tests/integration/pilar-provisorio-esquema.test.ts`
Expected: FAIL, every test, with `column "tema_provisorio_id" of relation "afirmaciones" does not exist` or
`column "pilar_provisorio" does not exist`.

- [ ] **Step 3: Commit the failing tests**

```bash
git add tests/integration/pilar-provisorio-esquema.test.ts
git commit -m "Test the provisional topic columns, trigger and views of change 6c-4

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 2: The migration

**Files:**
- Create: `supabase/migrations/20261128000200_pilar_provisorio.sql`

- [ ] **Step 1: Write the migration**

```sql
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
-- takes 0.5 again.
alter table public.calibraciones_de_parecido
  add column pilar_provisorio numeric not null default 0.5 check (pilar_provisorio between 0 and 1);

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
```

- [ ] **Step 2: Apply it locally**

Run: `pnpm exec supabase migration up`
Expected: `Applying migration 20261128000200_pilar_provisorio.sql...` and no error.

- [ ] **Step 3: Run the new tests**

Run: `pnpm exec vitest run --config vitest.integration.config.ts tests/integration/pilar-provisorio-esquema.test.ts`
Expected: PASS (11 tests).

- [ ] **Step 4: Run the suites that touch the same tables and views**

Run: `pnpm exec vitest run --config vitest.integration.config.ts tests/integration/ganchos-esquema.test.ts tests/integration/modelo-de-huellas-esquema.test.ts tests/integration/modelo-de-huellas-aplicar.test.ts tests/integration/temas.test.ts tests/integration/fusiones.test.ts tests/integration/acciones-autores-temas.test.ts`
Expected: PASS (the replaced view keeps its columns; new calibrations take the default).

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261128000200_pilar_provisorio.sql
git commit -m "Add the provisional topic of a claim and its pillars view (6c-4)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 3: Regenerate the types

**Files:**
- Modify: `lib/supabase/database.types.ts` (generated)

- [ ] **Step 1: Regenerate and check**

Run: `pnpm db:types && grep -n "tema_provisorio_id\|parecido_provisorio\|pilar_provisorio\|pilares_provisorios" lib/supabase/database.types.ts`
Expected: `tema_provisorio_id: string | null` and `parecido_provisorio: number | null` under `afirmaciones` (Row, Insert,
Update), no `afirmaciones_tema_provisorio_id_fkey` relationship, `pilar_provisorio: number` under `calibraciones_de_parecido`, and `pilares_provisorios` under `Views` with
`afirmacion_id`, `red`, `pilar_id`, `nombre`, `principal`, `orden`, `parecido` (all nullable, as views are).

Run: `pnpm type`
Expected: PASS.

- [ ] **Step 2: Commit**

```bash
git add lib/supabase/database.types.ts
git commit -m "Regenerate database types for change 6c-4

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

# Lote 2 · Computing and maintenance (one implementer)

**Before you start:** read «Ajustes a la spec» and «Conventions for every task». Lote 1 must be committed and the
migration applied locally. This batch makes the calibration carry the threshold, adds `asignarTemasProvisorios` and
runs it inside `mantenerTemas`. No screen changes.

### Task 4: The calibration carries `pilarProvisorio`

**Files:**
- Modify: `tests/integration/huellas-datos.test.ts`
- Modify: `tests/unit/parecido.test.ts:72-80`
- Modify: `lib/dominio/parecido.ts:25-36`
- Modify: `lib/datos/huellas.ts`

- [ ] **Step 1: Change the tests to expect the new value**

In `tests/integration/huellas-datos.test.ts`, replace the second test:

```ts
  it("reads a given version, vigente or not", async () => {
    await pool.query(
      `insert into public.calibraciones_de_parecido
         (version, modelo, tema, grupo, fusion, puente_min, puente_max, pilar_provisorio, motivo)
       values (2, 'voyage-4', 0.61, 0.62, 0.63, 0.41, 0.64, 0.55, 'x')`,
    )
    expect(await leerCalibracion(db, 2)).toEqual({
      version: 2,
      modelo: "voyage-4",
      tema: 0.61,
      grupo: 0.62,
      fusion: 0.63,
      puenteMin: 0.41,
      puenteMax: 0.64,
      pilarProvisorio: 0.55,
    })
    expect((await leerCalibracion(db)).version).toBe(1)
  })
```

In `tests/unit/parecido.test.ts`, replace the expectation of «is version 1 with the thresholds measured in
calibracion-c1.md»:

```ts
    expect(CALIBRACION_INICIAL).toEqual({
      version: 1,
      modelo: "voyage-3.5",
      tema: 0.8,
      grupo: 0.8,
      fusion: 0.8,
      puenteMin: 0.6,
      puenteMax: 0.8,
      pilarProvisorio: 0.5,
    })
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm exec vitest run tests/unit/parecido.test.ts && pnpm exec vitest run --config vitest.integration.config.ts tests/integration/huellas-datos.test.ts`
Expected: FAIL: the objects lack `pilarProvisorio`.

- [ ] **Step 3: Add the value to the type and the initial calibration**

In `lib/dominio/parecido.ts`, replace lines 25 to 36 (the `Calibracion` type and `CALIBRACION_INICIAL`):

```ts
export type Calibracion = Umbrales & {
  version: number
  modelo: ModeloDeHuellas
  /**
   * A claim without topic takes its nearest topic as provisional from this score (change 6c-4). Not one of the
   * `Umbrales`: a model switch does not translate it, the new calibration takes the column's default.
   */
  pilarProvisorio: number
}

/** Version 1, seeded by 20261111000100: the values measured for voyage-3.5 in calibracion-c1.md; 0.5 is Coni's. */
export const CALIBRACION_INICIAL: Calibracion = {
  version: 1,
  modelo: "voyage-3.5",
  tema: 0.8,
  grupo: 0.8,
  fusion: 0.8,
  puenteMin: 0.6,
  puenteMax: 0.8,
  pilarProvisorio: 0.5,
}
```

- [ ] **Step 4: Read the column**

Replace the body of `lib/datos/huellas.ts` from `const Fila` to the end with:

```ts
const Fila = z.object({
  version: z.number().int(),
  modelo: z.enum(MODELOS_DE_HUELLAS),
  tema: z.coerce.number(),
  grupo: z.coerce.number(),
  fusion: z.coerce.number(),
  puente_min: z.coerce.number(),
  puente_max: z.coerce.number(),
  pilar_provisorio: z.coerce.number(),
})

/**
 * The vigente calibration (or a given version): the model every embed uses and the thresholds every similarity test
 * reads. Callers read it once per run and pass it down.
 */
export async function leerCalibracion(db: Db, version?: number): Promise<Calibracion> {
  const consulta = db
    .from("calibraciones_de_parecido")
    .select("version, modelo, tema, grupo, fusion, puente_min, puente_max, pilar_provisorio")
  const { data, error } = await (version === undefined
    ? consulta.eq("vigente", true)
    : consulta.eq("version", version)
  ).single()
  if (error) throw falloDeBase("No pude leer la calibración de parecido", error)
  const f = Fila.parse(data)
  return {
    version: f.version,
    modelo: f.modelo,
    tema: f.tema,
    grupo: f.grupo,
    fusion: f.fusion,
    puenteMin: f.puente_min,
    puenteMax: f.puente_max,
    pilarProvisorio: f.pilar_provisorio,
  }
}
```

- [ ] **Step 5: Run the tests and the type check**

Run: `pnpm exec vitest run tests/unit/parecido.test.ts tests/unit/informe-de-modelo.test.ts && pnpm exec vitest run --config vitest.integration.config.ts tests/integration/huellas-datos.test.ts && pnpm type`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
pnpm exec biome check --write lib/dominio/parecido.ts lib/datos/huellas.ts tests/unit/parecido.test.ts tests/integration/huellas-datos.test.ts
git add lib/dominio/parecido.ts lib/datos/huellas.ts tests/unit/parecido.test.ts tests/integration/huellas-datos.test.ts
git commit -m "Read the provisional pillar threshold with the calibration

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 5: `asignarTemasProvisorios`

**Files:**
- Create: `tests/integration/pilar-provisorio.test.ts`
- Create: `lib/ingesta/pilar-provisorio.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest"
import { CALIBRACION_INICIAL } from "@/lib/dominio/parecido"
import { asignarTemasProvisorios } from "@/lib/ingesta/pilar-provisorio"
import { pool } from "./db"
import { afirmacion, reiniciarHuellas, tema, vec } from "./huellas-comun"
import { clienteDeServicio } from "./servicio"

afterAll(() => pool.end())
beforeEach(reiniciarHuellas)
afterEach(reiniciarHuellas)

const db = clienteDeServicio()

async function provisorioDe(id: string) {
  const { rows } = await pool.query<{ tema: string | null; parecido: number | null }>(
    `select tema_provisorio_id as tema, round(parecido_provisorio::numeric, 4)::float8 as parecido
       from public.afirmaciones where id = $1`,
    [id],
  )
  return rows[0]
}

/**
 * One active topic on axis 0 and one merged into it. Scores against it (inner product of unit vectors): `igual` 1,
 * `media` 0.7071, `lejos` 0.4472.
 */
async function escena() {
  const cercano = await tema("Cercano", vec({ 0: 1 }))
  await tema("Fusionado", vec({ 0: 1 }), { fusionado: cercano })
  return {
    cercano,
    igual: await afirmacion(vec({ 0: 1 })),
    media: await afirmacion(vec({ 0: 1, 1: 1 })),
    lejos: await afirmacion(vec({ 0: 1, 1: 2 })),
    oculta: await afirmacion(vec({ 0: 1 }), { excluida: true }),
    conTema: await afirmacion(vec({ 0: 1 }), { tema: cercano }),
    sinVector: await afirmacion(null),
  }
}

describe("asignarTemasProvisorios", () => {
  it("gives each live claim without topic its nearest active topic from 0.5, and nothing below", async () => {
    const e = await escena()

    const resultado = await asignarTemasProvisorios(db, CALIBRACION_INICIAL)

    expect(resultado).toEqual({ revisadas: 3, conProvisorio: 2, cambiadas: 2 })
    expect(await provisorioDe(e.igual)).toEqual({ tema: e.cercano, parecido: 1 })
    expect(await provisorioDe(e.media)).toEqual({ tema: e.cercano, parecido: 0.7071 })
    expect(await provisorioDe(e.lejos)).toEqual({ tema: null, parecido: null })
  })

  it("leaves hidden claims, claims with a topic and claims without a vector alone", async () => {
    const e = await escena()

    await asignarTemasProvisorios(db, CALIBRACION_INICIAL)

    for (const id of [e.oculta, e.conTema, e.sinVector]) {
      expect(await provisorioDe(id)).toEqual({ tema: null, parecido: null })
    }
  })

  it("follows the calibration's threshold and clears what no longer reaches it", async () => {
    const e = await escena()
    await asignarTemasProvisorios(db, CALIBRACION_INICIAL)

    const resultado = await asignarTemasProvisorios(db, { ...CALIBRACION_INICIAL, pilarProvisorio: 0.75 })

    expect(resultado).toEqual({ revisadas: 3, conProvisorio: 1, cambiadas: 1 })
    expect(await provisorioDe(e.media)).toEqual({ tema: null, parecido: null })
    expect(await provisorioDe(e.igual)).toEqual({ tema: e.cercano, parecido: 1 })
  })

  it("clears a stale provisional topic that nothing reaches any more", async () => {
    const e = await escena()
    await pool.query("update public.afirmaciones set tema_provisorio_id = $2, parecido_provisorio = 0.9 where id = $1", [
      e.lejos,
      e.cercano,
    ])

    await asignarTemasProvisorios(db, CALIBRACION_INICIAL)

    expect(await provisorioDe(e.lejos)).toEqual({ tema: null, parecido: null })
  })

  it("writes nothing on a second run when nothing moved", async () => {
    await escena()
    await asignarTemasProvisorios(db, CALIBRACION_INICIAL)

    expect(await asignarTemasProvisorios(db, CALIBRACION_INICIAL)).toEqual({
      revisadas: 3,
      conProvisorio: 2,
      cambiadas: 0,
    })
  })
})
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm exec vitest run --config vitest.integration.config.ts tests/integration/pilar-provisorio.test.ts`
Expected: FAIL with `Failed to resolve import "@/lib/ingesta/pilar-provisorio"`.

- [ ] **Step 3: Write the module**

Create `lib/ingesta/pilar-provisorio.ts`:

```ts
import type { SupabaseClient } from "@supabase/supabase-js"
import { leerTodas } from "@/lib/datos/paginas"
import type { Calibracion } from "@/lib/dominio/parecido"
import { falloDeBase } from "@/lib/ingesta/gasto-material"
import type { Database } from "@/lib/supabase/database.types"

type Db = SupabaseClient<Database>

// `tema_mas_cercano` answers float8 and the column stores float8: the same score reads back equal unless the centroid
// moved. The margin only absorbs a last-digit difference in the round trip.
const MARGEN = 1e-9

export interface ResultadoProvisorios {
  /** Live claims with a vector and no topic. */
  revisadas: number
  /** Those whose nearest active topic reaches the threshold. */
  conProvisorio: number
  /** Rows written because their value changed. */
  cambiadas: number
}

interface SinTema {
  id: string
  vector: string
  tema_provisorio_id: string | null
  parecido_provisorio: number | null
}

async function leerSinTema(db: Db): Promise<SinTema[]> {
  const filas = await leerTodas("las afirmaciones sin tema", (despuesDe, limite) => {
    const consulta = db
      .from("afirmaciones")
      .select("id, vector, tema_provisorio_id, parecido_provisorio")
      .is("tema_id", null)
      .eq("excluida", false)
      .not("vector", "is", null)
    return (despuesDe === null ? consulta : consulta.gt("id", despuesDe)).order("id").limit(limite)
  })
  return filas.flatMap((fila) => (fila.vector ? [{ ...fila, vector: fila.vector }] : []))
}

function sinCambio(fila: SinTema, temaId: string | null, parecido: number | null): boolean {
  if (fila.tema_provisorio_id !== temaId) return false
  if (fila.parecido_provisorio === null || parecido === null) return fila.parecido_provisorio === parecido
  return Math.abs(fila.parecido_provisorio - parecido) < MARGEN
}

/**
 * Change 6c-4: every live claim with a vector and no topic gets its nearest active topic as provisional when the score
 * reaches `calibracion.pilarProvisorio`, or none. Only rows whose value changed are written, and never a claim that
 * entered a topic meanwhile. No provider is called: the vectors are already stored.
 */
export async function asignarTemasProvisorios(db: Db, calibracion: Calibracion): Promise<ResultadoProvisorios> {
  const afirmaciones = await leerSinTema(db)
  const resultado: ResultadoProvisorios = { revisadas: afirmaciones.length, conProvisorio: 0, cambiadas: 0 }
  for (const afirmacion of afirmaciones) {
    const { data: cercano, error } = await db.rpc("tema_mas_cercano", {
      p_vector: afirmacion.vector,
      p_umbral: calibracion.pilarProvisorio,
    })
    if (error) throw falloDeBase("No pude buscar el tema más cercano de una afirmación sin tema", error)
    const mejor = cercano[0]
    if (mejor) resultado.conProvisorio += 1
    const temaId = mejor?.tema_id ?? null
    const parecido = mejor?.similitud ?? null
    if (sinCambio(afirmacion, temaId, parecido)) continue
    const { error: errorEscritura } = await db
      .from("afirmaciones")
      .update({ tema_provisorio_id: temaId, parecido_provisorio: parecido })
      .eq("id", afirmacion.id)
      .is("tema_id", null)
    if (errorEscritura) throw falloDeBase("No pude guardar el tema provisorio", errorEscritura)
    resultado.cambiadas += 1
  }
  return resultado
}
```

- [ ] **Step 4: Run the test**

Run: `pnpm exec vitest run --config vitest.integration.config.ts tests/integration/pilar-provisorio.test.ts && pnpm type`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
pnpm exec biome check --write lib/ingesta/pilar-provisorio.ts tests/integration/pilar-provisorio.test.ts
git add lib/ingesta/pilar-provisorio.ts tests/integration/pilar-provisorio.test.ts
git commit -m "Give each claim without topic its nearest topic as provisional

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 6: Run it inside `mantenerTemas`

**Files:**
- Modify: `tests/integration/mantenimiento-temas.test.ts` (new test in `describe("mantenerTemas")`)
- Modify: `tests/unit/mantenimiento-ejecutar.test.ts:29,178-184`
- Modify: `lib/mantenimiento/temas.ts`

- [ ] **Step 1: Write the failing test**

In `tests/integration/mantenimiento-temas.test.ts`, add this test at the end of `describe("mantenerTemas", ...)`
(after «returns tope without failing when the monthly cap is reached»):

```ts
  it("gives a claim that found no topic its nearest one as provisional, in the same run", async () => {
    const [id] = await sinVector(1)
    const unitario = (a: number, b: number) => {
      const norma = Math.hypot(a, b)
      return `[${Array.from({ length: 1024 }, (_, k) => (k === 0 ? a / norma : k === 1 ? b / norma : 0)).join(",")}]`
    }
    // 0.7071 against the topic: under the topic threshold (0.8), over the provisional one (0.5).
    await pool.query("update public.afirmaciones set vector = $1::extensions.vector where id = $2", [
      unitario(1, 1),
      id,
    ])
    const { rows } = await pool.query<{ id: string }>(
      "insert into public.temas (nombre, descripcion, centroide) values ('Cercano', 'd', $1::extensions.vector) returning id",
      [unitario(1, 0)],
    )
    simularVoyage()
    const claude = simularClaude()

    const resultado = await mantenerTemas(deps())

    expect(claude.nombres).toBe(0)
    expect(resultado.asignadas).toBe(0)
    expect(resultado.provisorios).toEqual({ revisadas: 1, conProvisorio: 1, cambiadas: 1 })
    const fila = await pool.query<{ tema_id: string | null; tema_provisorio_id: string | null; parecido: number }>(
      `select tema_id, tema_provisorio_id, round(parecido_provisorio::numeric, 4)::float8 as parecido
         from public.afirmaciones where id = $1`,
      [id],
    )
    expect(fila.rows[0]).toEqual({ tema_id: null, tema_provisorio_id: rows[0]?.id, parecido: 0.7071 })
  })
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm exec vitest run --config vitest.integration.config.ts tests/integration/mantenimiento-temas.test.ts -t "provisional"`
Expected: FAIL: `resultado.provisorios` is `undefined`.

- [ ] **Step 3: Run the step at the end of `mantenerTemas`**

In `lib/mantenimiento/temas.ts`:

Add the import after the `@/lib/ingesta/gasto-material` import:

```ts
import { asignarTemasProvisorios, type ResultadoProvisorios } from "@/lib/ingesta/pilar-provisorio"
```

Replace the `ResultadoMantenerTemas` interface with:

```ts
export interface ResultadoMantenerTemas {
  tope: boolean
  embebidas: number
  asignadas: number
  formacion: ResultadoFormacion | null
  /** Change 6c-4: the nearest topic of each claim still without one. */
  provisorios: ResultadoProvisorios
  /** A provider pause the embeddings met; the caller opens it (it holds the notifier). */
  pausa: PausaDeProveedor | null
}
```

Replace the doc comment of `mantenerTemas` and its last three lines (from `if (embebidas.tope) return` to the closing
`return`) so the function ends like this:

```ts
/**
 * The frequent topics job: embeds up to 200 claims left without a vector (nothing to do without a Voyage key, which is
 * not a failure), assigns them, and the pending ones that already had a vector, to the nearest topic, forms new topics
 * from what stays pending, and gives what is still pending its nearest topic as provisional (change 6c-4, free).
 * Reaching the month's limit returns `tope: true`; the maintenance run tells Coni (lib/mantenimiento/ejecutar.ts).
 */
export async function mantenerTemas(deps: DepsMantenimientoTemas): Promise<ResultadoMantenerTemas> {
```

and, at the end of the function body:

```ts
  if (embebidas.tope) {
    // The limit stops what costs money; the provisional topics cost nothing.
    const provisorios = await asignarTemasProvisorios(deps.db, calibracion)
    return { tope: true, embebidas: embebidas.ids.length, asignadas, formacion: null, provisorios, pausa }
  }
  const formacion = await formarTemas(deps, calibracion)
  // Last, so a claim that just joined or formed a topic is no longer read.
  const provisorios = await asignarTemasProvisorios(deps.db, calibracion)
  return { tope: formacion.tope, embebidas: embebidas.ids.length, asignadas, formacion, provisorios, pausa }
}
```

- [ ] **Step 4: Bring the unit mocks to the new shape**

In `tests/unit/mantenimiento-ejecutar.test.ts`, line 29, replace:

```ts
  mantenerTemas: vi.fn(async () => ({ tope: true, embebidas: 0, asignadas: 0, formacion: null, pausa: null })),
```

with:

```ts
  mantenerTemas: vi.fn(async () => ({
    tope: true,
    embebidas: 0,
    asignadas: 0,
    formacion: null,
    provisorios: { revisadas: 0, conProvisorio: 0, cambiadas: 0 },
    pausa: null,
  })),
```

and in «does not look for the notice when the limit did not stop the job», replace the `mockResolvedValueOnce` argument:

```ts
    vi.mocked(mantenerTemas).mockResolvedValueOnce({
      tope: false,
      embebidas: 0,
      asignadas: 0,
      formacion: null,
      provisorios: { revisadas: 0, conProvisorio: 0, cambiadas: 0 },
      pausa: null,
    })
```

- [ ] **Step 5: Run the tests and the type check**

Run: `pnpm exec vitest run --config vitest.integration.config.ts tests/integration/mantenimiento-temas.test.ts && pnpm exec vitest run tests/unit/mantenimiento-ejecutar.test.ts && pnpm type`
Expected: PASS (every test of both files).

- [ ] **Step 6: Commit**

```bash
pnpm exec biome check --write lib/mantenimiento/temas.ts tests/integration/mantenimiento-temas.test.ts tests/unit/mantenimiento-ejecutar.test.ts
git add lib/mantenimiento/temas.ts tests/integration/mantenimiento-temas.test.ts tests/unit/mantenimiento-ejecutar.test.ts
git commit -m "Run the provisional topics step in the ten-minute topics job

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

# Lote 3 · Screens (one implementer)

**Before you start:** read «Ajustes a la spec» and «Conventions for every task». Lote 1 must be committed and the
migration applied locally (Task 8 and Task 10 read the new view and columns). This batch shows the provisional pillars
in the hooks library and on the claim page. Desktop and phone keep their layouts.

### Task 7: The pure helper

**Files:**
- Create: `tests/unit/biblioteca-pilar-provisorio.test.ts`
- Create: `lib/dominio/biblioteca/pilar-provisorio.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest"
import type { PilarDeGancho } from "@/lib/dominio/biblioteca/ganchos"
import {
  lineaDePilarProvisorio,
  MARCA_PROVISORIO,
  SIN_TEMA_AUN,
  textoDePilaresProvisorios,
} from "@/lib/dominio/biblioteca/pilar-provisorio"

const instagram = { red: "instagram" as const, pilarId: "p-ig", nombre: "Game Over Impostora" }
const linkedin = { red: "linkedin" as const, pilarId: "p-li", nombre: "Mujeres líderes" }
const otroDeLinkedin = { red: "linkedin" as const, pilarId: "p-li-2", nombre: "Diagnóstico doble" }

describe("textoDePilaresProvisorios", () => {
  it("names each network's pillars after them, LinkedIn first whatever the order read", () => {
    expect(textoDePilaresProvisorios([instagram, linkedin])).toBe(
      "Mujeres líderes (LinkedIn) · Game Over Impostora (Instagram)",
    )
  })

  it("joins two pillars of one network with a comma, and leaves out a network without any", () => {
    expect(textoDePilaresProvisorios([linkedin, otroDeLinkedin])).toBe("Mujeres líderes, Diagnóstico doble (LinkedIn)")
  })

  it("is null without pillars", () => {
    expect(textoDePilaresProvisorios([])).toBeNull()
  })
})

describe("lineaDePilarProvisorio", () => {
  it("writes the line of a hook whose pillars are provisional", () => {
    const pilares: PilarDeGancho[] = [
      { ...linkedin, provisorio: true },
      { ...instagram, provisorio: true },
    ]
    expect(lineaDePilarProvisorio(pilares)).toBe(
      "Pilar provisorio: Mujeres líderes (LinkedIn) · Game Over Impostora (Instagram)",
    )
  })

  it("is null for a hook with real pillars or none", () => {
    expect(lineaDePilarProvisorio([linkedin])).toBeNull()
    expect(lineaDePilarProvisorio([])).toBeNull()
  })
})

describe("the texts", () => {
  it("are Coni's words", () => {
    expect(SIN_TEMA_AUN).toBe("Sin tema todavía")
    expect(MARCA_PROVISORIO).toBe("provisorio")
  })
})
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm exec vitest run tests/unit/biblioteca-pilar-provisorio.test.ts`
Expected: FAIL with `Failed to resolve import "@/lib/dominio/biblioteca/pilar-provisorio"`.

- [ ] **Step 3: Write the helper**

Create `lib/dominio/biblioteca/pilar-provisorio.ts`:

```ts
import { NOMBRE_DE_RED, REDES } from "@/lib/dominio/pilares"
import type { PilarDeGancho } from "./ganchos"

/** Change 6c-4: a pillar of the nearest topic of a claim without topic. Its name comes from `categorias`. */
export type PilarProvisorio = Pick<PilarDeGancho, "red" | "pilarId" | "nombre">

export const SIN_TEMA_AUN = "Sin tema todavía"
export const MARCA_PROVISORIO = "provisorio"
export const TITULO_PILAR_PROVISORIO = "Pilar provisorio"

/** «X (LinkedIn) · Y (Instagram)»: each network's pillars, in the networks' order; null without any. */
export function textoDePilaresProvisorios(pilares: readonly Pick<PilarProvisorio, "red" | "nombre">[]): string | null {
  const partes = REDES.flatMap((red) => {
    const nombres = pilares.filter((pilar) => pilar.red === red).map((pilar) => pilar.nombre)
    return nombres.length > 0 ? [`${nombres.join(", ")} (${NOMBRE_DE_RED[red]})`] : []
  })
  return partes.length > 0 ? partes.join(" · ") : null
}

/** The muted line of a hook in the table and the card: only its provisional pillars count. */
export function lineaDePilarProvisorio(pilares: readonly PilarDeGancho[]): string | null {
  const texto = textoDePilaresProvisorios(pilares.filter((pilar) => pilar.provisorio === true))
  return texto ? `${TITULO_PILAR_PROVISORIO}: ${texto}` : null
}
```

The helper reads `PilarDeGancho.provisorio`, which this task adds. In `lib/dominio/biblioteca/ganchos.ts`, replace the
`PilarDeGancho` interface with:

```ts
export interface PilarDeGancho {
  red: Red
  pilarId: string
  nombre: string
  /** Change 6c-4: present only for a pillar of the nearest topic of a hook without topic. */
  provisorio?: true
}
```

- [ ] **Step 4: Run the test**

Run: `pnpm exec vitest run tests/unit/biblioteca-pilar-provisorio.test.ts && pnpm type`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
pnpm exec biome check --write lib/dominio/biblioteca/pilar-provisorio.ts lib/dominio/biblioteca/ganchos.ts tests/unit/biblioteca-pilar-provisorio.test.ts
git add lib/dominio/biblioteca/pilar-provisorio.ts lib/dominio/biblioteca/ganchos.ts tests/unit/biblioteca-pilar-provisorio.test.ts
git commit -m "Write the provisional pillars of a claim per network

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 8: Read provisional pillars in the hooks library, and pin the filters

**Files:**
- Modify: `tests/integration/datos-ganchos.test.ts` (new test in `describe("leerGancho")`)
- Modify: `tests/unit/biblioteca-filtros-de-ganchos.test.ts` (new `describe` at the end)
- Modify: `lib/datos/ganchos.ts`

- [ ] **Step 1: Write the failing integration test**

In `tests/integration/datos-ganchos.test.ts`, add inside `describe("leerGancho", ...)`:

```ts
  it("reads a hook without topic with its nearest topic's pillars, marked provisional (6c-4)", async () => {
    const { rows } = await pool.query<{ id: string }>(
      `insert into public.afirmaciones
         (material_id, autor_id, tramo, ubicacion, texto, cita, tipo, evidencia, gancho, tema_provisorio_id,
          parecido_provisorio)
       values ($1, $2, 0, '{"pagina":3}'::jsonb, 'Sin tema', 'cita', 'dato', 'estudio', 'Un gancho sin tema', $3, 0.55)
       returning id`,
      [material, autora, tema],
    )
    const provisoria = rows[0]?.id ?? ""
    try {
      const gancho = await leerGancho(coni, provisoria)
      expect(gancho?.tema).toBeNull()
      expect(gancho?.pilares).toEqual([
        { red: "linkedin", pilarId: expect.any(String), nombre: "Diagnóstico doble", provisorio: true },
      ])
    } finally {
      // listarGanchos above counts this material's hooks: the extra one must not stay.
      await pool.query("delete from public.afirmaciones where id = $1", [provisoria])
    }
  })
```

- [ ] **Step 2: Write the filter tests (they pin behavior the view now feeds)**

At the end of `tests/unit/biblioteca-filtros-de-ganchos.test.ts`:

```ts
describe("provisional pillars in the filters (6c-4)", () => {
  const provisorio = ganchoDePrueba({
    afirmacionId: "p",
    tema: null,
    pilares: [{ red: "instagram", pilarId: PILAR_DE_INSTAGRAM, nombre: "Mi nueva partida", provisorio: true }],
  })
  const sinNada = ganchoDePrueba({ afirmacionId: "s", tema: null, pilares: [] })
  const ids = (filtros: FiltrosDeGanchos) =>
    filtrarGanchos([provisorio, sinNada], filtros, []).map((gancho) => gancho.afirmacionId)

  it("reads a provisional hook's network and pillar from the address like any other", () => {
    expect(leerFiltrosDeGanchos({ red: "instagram", pilar: PILAR_DE_INSTAGRAM }, CONTEXTO)).toEqual({
      red: "instagram",
      pilar: PILAR_DE_INSTAGRAM,
    })
  })

  it("counts a provisional pillar for its network and its pillar", () => {
    expect(ids({ red: "instagram" })).toEqual(["p"])
    expect(ids({ red: "instagram", pilar: PILAR_DE_INSTAGRAM })).toEqual(["p"])
    expect(ids({ red: "linkedin" })).toEqual([])
  })

  it("keeps in «Sin red» only a hook with neither topic nor provisional pillar", () => {
    expect(ids({ red: "sin_red" })).toEqual(["s"])
  })
})
```

- [ ] **Step 3: Run them**

Run: `pnpm exec vitest run tests/unit/biblioteca-filtros-de-ganchos.test.ts && pnpm exec vitest run --config vitest.integration.config.ts tests/integration/datos-ganchos.test.ts`
Expected: the unit file PASSES (the filters already read `pilares`; these tests pin it). The integration test FAILS:
`pilares` lacks `provisorio: true` (Zod drops the key).

- [ ] **Step 4: Read the flag**

In `lib/datos/ganchos.ts`, replace the `pilares` line of `FilaDeGancho` with:

```ts
  // Optional: a row of the 6b view (before 20261128000200) has no flag, and the library must not break on deploy order.
  pilares: z.array(
    z.object({ red: z.enum(REDES), pilar_id: z.string(), nombre: z.string(), provisorio: z.boolean().optional() }),
  ),
```

and the `pilares` line of `ganchoDeFila` with:

```ts
    pilares: fila.pilares.map((pilar) => ({
      red: pilar.red,
      pilarId: pilar.pilar_id,
      nombre: pilar.nombre,
      ...(pilar.provisorio === true && { provisorio: true as const }),
    })),
```

- [ ] **Step 5: Run the tests**

Run: `pnpm exec vitest run --config vitest.integration.config.ts tests/integration/datos-ganchos.test.ts && pnpm exec vitest run tests/unit/biblioteca-filtros-de-ganchos.test.ts tests/unit/biblioteca-ganchos.test.ts && pnpm type`
Expected: PASS (the existing `toEqual` of a hook with a real pillar still passes: no `provisorio` key for it).

- [ ] **Step 6: Commit**

```bash
pnpm exec biome check --write lib/datos/ganchos.ts tests/integration/datos-ganchos.test.ts tests/unit/biblioteca-filtros-de-ganchos.test.ts
git add lib/datos/ganchos.ts tests/integration/datos-ganchos.test.ts tests/unit/biblioteca-filtros-de-ganchos.test.ts
git commit -m "Read which hook pillars are provisional

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 9: Show «provisorio» in the panel, the hook page, the table and the card

**Files:**
- Modify: `tests/unit/biblioteca-ganchos-pantalla.test.tsx`
- Modify: `app/(app)/biblioteca/ganchos/detalle-de-gancho.tsx`
- Modify: `app/(app)/biblioteca/ganchos/tabla-de-ganchos.tsx`
- Modify: `app/(app)/biblioteca/ganchos/tarjeta-de-gancho.tsx`

- [ ] **Step 1: Write the failing tests**

In `tests/unit/biblioteca-ganchos-pantalla.test.tsx`:

Add the import next to the other screen imports:

```ts
import { TarjetaDeGancho } from "@/app/(app)/biblioteca/ganchos/tarjeta-de-gancho"
```

Add a shared hook after the imports block (after `beforeEach(...)`):

```ts
const ganchoProvisorio = () =>
  ganchoDePrueba({
    tema: null,
    pilares: [
      { red: "linkedin", pilarId: "p-li", nombre: "Mujeres líderes", provisorio: true },
      { red: "instagram", pilarId: PILAR_DE_INSTAGRAM, nombre: "Mi nueva partida", provisorio: true },
    ],
  })
const LINEA_PROVISORIA = "Pilar provisorio: Mujeres líderes (LinkedIn) · Mi nueva partida (Instagram)"
```

Inside `describe("DetalleDeGancho", ...)` add:

```ts
  it("marks each network's pillars of a hook without topic as provisional (6c-4)", () => {
    render(<DetalleDeGancho gancho={ganchoProvisorio()} tipos={TIPOS_DE_PRUEBA} />)
    const fila = (termino: string) => screen.getByText(termino, { selector: "dt" }).nextElementSibling
    expect(fila("Pilar en LinkedIn")).toHaveTextContent("Mujeres líderes · provisorio")
    expect(fila("Pilar en Instagram")).toHaveTextContent("Mi nueva partida · provisorio")
    expect(screen.queryByText("Red", { selector: "dt" })).toBeNull()
  })

  it("does not mark real pillars", () => {
    render(<DetalleDeGancho gancho={ganchoDePrueba()} tipos={TIPOS_DE_PRUEBA} />)
    expect(screen.queryByText(/provisorio/)).toBeNull()
  })
```

Inside `describe("TablaDeGanchos", ...)` add:

```ts
  it("adds the provisional pillars under the phrase of a hook without topic, keeping the link's name", () => {
    render(<TablaDeGanchos ganchos={[ganchoProvisorio()]} tipos={TIPOS_DE_PRUEBA} filtros={{}} seleccion={null} />)
    const fila = within(screen.getByRole("table", { name: "Ganchos" })).getAllByRole("row")[1] as HTMLElement
    expect(fila).toHaveTextContent(LINEA_PROVISORIA)
    expect(within(fila).getByRole("link", { name: "«El 70 % no descansa.»" })).toBeVisible()
  })

  it("adds no line for a hook with real pillars", () => {
    render(<TablaDeGanchos ganchos={[ganchoDePrueba()]} tipos={TIPOS_DE_PRUEBA} filtros={{}} seleccion={null} />)
    expect(screen.queryByText(/Pilar provisorio/)).toBeNull()
  })
```

At the end of the file add:

```ts
describe("TarjetaDeGancho", () => {
  it("adds the provisional pillars of a hook without topic on the phone (6c-4)", () => {
    render(
      <ul>
        <TarjetaDeGancho gancho={ganchoProvisorio()} tipos={TIPOS_DE_PRUEBA} filtros={{}} />
      </ul>,
    )
    expect(screen.getByRole("listitem")).toHaveTextContent(LINEA_PROVISORIA)
  })

  it("adds nothing for a hook with real pillars", () => {
    render(
      <ul>
        <TarjetaDeGancho gancho={ganchoDePrueba()} tipos={TIPOS_DE_PRUEBA} filtros={{}} />
      </ul>,
    )
    expect(screen.queryByText(/Pilar provisorio/)).toBeNull()
  })
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm exec vitest run tests/unit/biblioteca-ganchos-pantalla.test.tsx`
Expected: FAIL in the three «provisional» tests (no marker, no line); the others PASS.

- [ ] **Step 3: The marker in the detail**

In `app/(app)/biblioteca/ganchos/detalle-de-gancho.tsx`:

Add the import:

```ts
import { MARCA_PROVISORIO } from "@/lib/dominio/biblioteca/pilar-provisorio"
```

Replace the `redes` constant:

```ts
  const redes = REDES.flatMap((red) => {
    const deLaRed = gancho.pilares.filter((pilar) => pilar.red === red)
    if (deLaRed.length === 0) return []
    return [
      {
        red,
        nombres: deLaRed.map((pilar) => pilar.nombre),
        provisorio: deLaRed.every((pilar) => pilar.provisorio === true),
      },
    ]
  })
```

Replace the network rows (`redes.map(...)` inside the `dl`):

```tsx
          redes.map(({ red, nombres, provisorio }) => (
            <Fila key={red} termino={`Pilar en ${NOMBRE_DE_RED[red]}`}>
              {nombres.join(" · ")}
              {provisorio ? <span className="text-apagado">{` · ${MARCA_PROVISORIO}`}</span> : null}
            </Fila>
          ))
```

- [ ] **Step 4: The line in the table**

In `app/(app)/biblioteca/ganchos/tabla-de-ganchos.tsx`:

Add the import:

```ts
import { lineaDePilarProvisorio } from "@/lib/dominio/biblioteca/pilar-provisorio"
```

Inside `ganchos.map((gancho) => {`, after `const elegido = gancho.afirmacionId === seleccion`, add:

```ts
          const provisorio = lineaDePilarProvisorio(gancho.pilares)
```

and replace the row header cell (`<th scope="row" ...>...</th>`) with:

```tsx
              <th scope="row" className={cn(CELDA, "px-3 font-semibold")}>
                <Link
                  href={hrefDeGanchos(filtros, gancho.afirmacionId)}
                  scroll={false}
                  aria-current={elegido ? "true" : undefined}
                  data-abre-panel={gancho.afirmacionId}
                  className="text-balance text-tinta underline-offset-4 hover:underline"
                >
                  {`«${gancho.fraseExacta}»`}
                </Link>
                {provisorio ? (
                  <span className="mt-1 block text-meta font-normal text-apagado">{provisorio}</span>
                ) : null}
              </th>
```

- [ ] **Step 5: The line in the card**

Replace `app/(app)/biblioteca/ganchos/tarjeta-de-gancho.tsx` with:

```tsx
import { Star } from "@phosphor-icons/react/dist/ssr"
import Link from "next/link"
import { ICONO } from "@/components/ui/icono"
import { type FiltrosDeGanchos, hrefDeGancho } from "@/lib/dominio/biblioteca/filtros-de-ganchos"
import { etiquetaDeTipo, type GanchoDeLista, type TipoDeGancho } from "@/lib/dominio/biblioteca/ganchos"
import { lineaDePilarProvisorio } from "@/lib/dominio/biblioteca/pilar-provisorio"

/** A hook on the phone: the phrase, its type and author; the whole card opens its page, keeping her filters. */
export function TarjetaDeGancho({
  gancho,
  tipos,
  filtros,
}: {
  gancho: GanchoDeLista
  tipos: readonly TipoDeGancho[]
  filtros: FiltrosDeGanchos
}) {
  const linea = [etiquetaDeTipo(tipos, gancho.tipo), gancho.autor?.nombre].filter(Boolean).join(" · ")
  const provisorio = lineaDePilarProvisorio(gancho.pilares)
  return (
    <li className="grid rounded-panel bg-piedra p-4 shadow-relieve">
      <Link href={hrefDeGancho(gancho.afirmacionId, filtros)} className="grid gap-1">
        <span className="text-cuerpo font-semibold text-balance text-tinta">{`«${gancho.fraseExacta}»`}</span>
        <span className="text-meta text-apagado">{linea}</span>
        {provisorio ? <span className="text-meta text-apagado">{provisorio}</span> : null}
        {gancho.favorito ? (
          <span className="inline-flex items-center gap-1 text-meta font-semibold text-tinta">
            <Star aria-hidden="true" weight="fill" size={ICONO.chico} />
            Favorito
          </span>
        ) : null}
      </Link>
    </li>
  )
}
```

- [ ] **Step 6: Run the tests**

Run: `pnpm exec vitest run tests/unit/biblioteca-ganchos-pantalla.test.tsx tests/unit/biblioteca-pagina-ganchos.test.tsx && pnpm type`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
pnpm exec biome check --write "app/(app)/biblioteca/ganchos/detalle-de-gancho.tsx" "app/(app)/biblioteca/ganchos/tabla-de-ganchos.tsx" "app/(app)/biblioteca/ganchos/tarjeta-de-gancho.tsx" tests/unit/biblioteca-ganchos-pantalla.test.tsx
git add "app/(app)/biblioteca/ganchos/detalle-de-gancho.tsx" "app/(app)/biblioteca/ganchos/tabla-de-ganchos.tsx" "app/(app)/biblioteca/ganchos/tarjeta-de-gancho.tsx" tests/unit/biblioteca-ganchos-pantalla.test.tsx
git commit -m "Mark the provisional pillars of a hook without topic in the library

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 10: Read a claim's provisional pillars

**Files:**
- Modify: `tests/integration/datos-afirmaciones.test.ts` (new test in `describe("leerAfirmacion")`)
- Modify: `lib/dominio/biblioteca/etiquetas-de-afirmacion.ts:215-232`
- Modify: `tests/fixtures/afirmaciones.ts`
- Modify: `lib/datos/afirmaciones.ts`

- [ ] **Step 1: Write the failing test**

In `tests/integration/datos-afirmaciones.test.ts`, add inside `describe("leerAfirmacion", ...)`:

```ts
  it("reads the provisional pillars of a claim without topic, and none for a claim with one (6c-4)", async () => {
    await pool.query(
      `insert into public.tema_pilares (tema_id, pilar_id, red, es_capa, fuerza, origen)
       select $1, c.id, c.red, c.es_capa, 'alta', 'coni' from public.categorias c
        where c.slug in ('mujeres-lideres', 'game-over-impostora')`,
      [tema],
    )
    const { rows } = await pool.query<{ id: string }>(
      `insert into public.afirmaciones
         (material_id, autor_id, tramo, ubicacion, texto, cita, tipo, evidencia, tema_provisorio_id, parecido_provisorio)
       values ($1, $2, 0, '{"pagina":5}'::jsonb, 'Sin tema', 'La cita', 'consejo', 'estudio', $3, 0.55) returning id`,
      [material, autora, tema],
    )
    const sinTema = rows[0]?.id ?? ""
    try {
      const leida = await leerAfirmacion(coni, sinTema)
      expect(leida?.tema).toBeNull()
      expect(leida?.pilaresProvisorios.map((pilar) => [pilar.red, pilar.nombre]).sort()).toEqual([
        ["instagram", "Game Over Impostora"],
        ["linkedin", "Mujeres líderes"],
      ])
      expect((await leerAfirmacion(coni, nueva))?.pilaresProvisorios).toEqual([])
    } finally {
      // leerIdeasDelMaterial below lists this material's ideas: the extra one must not stay.
      await pool.query("delete from public.afirmaciones where id = $1", [sinTema])
    }
  })
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm exec vitest run --config vitest.integration.config.ts tests/integration/datos-afirmaciones.test.ts`
Expected: FAIL: `Cannot read properties of undefined (reading 'map')` (`pilaresProvisorios` does not exist).

- [ ] **Step 3: Add the field to the domain type and the fixture**

In `lib/dominio/biblioteca/etiquetas-de-afirmacion.ts`, add the import next to `import type { Ubicacion } from "./ficha"`:

```ts
import type { PilarProvisorio } from "./pilar-provisorio"
```

and in `AfirmacionLeida`, after `tema: { id: string; nombre: string } | null`, add:

```ts
  /** Change 6c-4: the pillars of the nearest topic of a claim without topic; empty with a topic or below 0.5. */
  pilaresProvisorios: PilarProvisorio[]
```

In `tests/fixtures/afirmaciones.ts`, inside `afirmacionDePrueba`, after `tema: { id: ID_DE_TEMA, nombre: "Carga mental" },`
add:

```ts
    pilaresProvisorios: [],
```

- [ ] **Step 4: Read them**

In `lib/datos/afirmaciones.ts`:

Add the import:

```ts
import { REDES } from "@/lib/dominio/pilares"
```

and the type import next to the other domain imports:

```ts
import type { PilarProvisorio } from "@/lib/dominio/biblioteca/pilar-provisorio"
```

Add, before `leerAfirmacion`:

```ts
const FilaDePilarProvisorio = z.object({ red: z.enum(REDES), pilar_id: z.string(), nombre: z.string() })

/** The claim's provisional pillars (view `pilares_provisorios`), each network's main pillar first. */
async function leerPilaresProvisorios(db: Db, id: string): Promise<PilarProvisorio[]> {
  const { data, error } = await db
    .from("pilares_provisorios")
    .select("red, pilar_id, nombre")
    .eq("afirmacion_id", id)
    .order("principal", { ascending: false })
    .order("orden")
  if (error) throw new Error(`No pude leer los pilares provisorios de la idea ${id}: ${error.message}`, { cause: error })
  return z
    .array(FilaDePilarProvisorio)
    .parse(data)
    .map((fila) => ({ red: fila.red, pilarId: fila.pilar_id, nombre: fila.nombre }))
}
```

In `leerAfirmacion`, after `const gancho = Array.isArray(fila.ganchos) ? (fila.ganchos[0] ?? null) : fila.ganchos`, add:

```ts
  // A claim with a topic has none (the view reads only claims without one): no request for it.
  const pilaresProvisorios = fila.tema_id === null ? await leerPilaresProvisorios(db, fila.id) : []
```

and in the returned object, after the `tema:` line, add:

```ts
    pilaresProvisorios,
```

- [ ] **Step 5: Run the tests**

Run: `pnpm exec vitest run --config vitest.integration.config.ts tests/integration/datos-afirmaciones.test.ts && pnpm exec vitest run tests/unit/biblioteca-pagina-afirmacion.test.tsx tests/unit/biblioteca-etiquetas-de-afirmacion.test.ts tests/unit/biblioteca-pagina-revisar-etiquetas.test.tsx tests/unit/biblioteca-lote-de-etiquetas.test.ts tests/unit/biblioteca-tarjeta-de-etiqueta.test.tsx && pnpm type`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
pnpm exec biome check --write lib/datos/afirmaciones.ts lib/dominio/biblioteca/etiquetas-de-afirmacion.ts tests/fixtures/afirmaciones.ts tests/integration/datos-afirmaciones.test.ts
git add lib/datos/afirmaciones.ts lib/dominio/biblioteca/etiquetas-de-afirmacion.ts tests/fixtures/afirmaciones.ts tests/integration/datos-afirmaciones.test.ts
git commit -m "Read the provisional pillars of a claim without topic

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 11: «Sin tema todavía» and «Pilar provisorio» on the claim page

**Files:**
- Modify: `tests/unit/biblioteca-etiquetas-pantalla.test.tsx:348-353`
- Modify: `app/(app)/biblioteca/afirmaciones/[id]/cabecera-de-afirmacion.tsx`

- [ ] **Step 1: Change and add the tests**

In `tests/unit/biblioteca-etiquetas-pantalla.test.tsx`, replace the test «says «Sin tema todavía» and leaves out an
author that is not there» with:

```ts
  it("says «Sin tema todavía», with no provisional pillar, and leaves out an author that is not there", () => {
    render(<CabeceraDeAfirmacion afirmacion={afirmacionDePrueba({ tema: null, autor: null, ubicacion: null })} />)
    expect(fila("Tema")).toHaveTextContent("Sin tema todavía")
    expect(screen.queryByText("Pilar provisorio", { selector: "dt" })).toBeNull()
    expect(screen.queryByText("Autor", { selector: "dt" })).toBeNull()
    expect(screen.queryByText("Dónde", { selector: "dt" })).toBeNull()
  })

  it("gives the provisional pillars of a claim without topic, per network (6c-4)", () => {
    render(
      <CabeceraDeAfirmacion
        afirmacion={afirmacionDePrueba({
          tema: null,
          pilaresProvisorios: [
            { red: "instagram", pilarId: "p-ig", nombre: "Game Over Impostora" },
            { red: "linkedin", pilarId: "p-li", nombre: "Mujeres líderes" },
          ],
        })}
      />,
    )
    expect(fila("Tema")).toHaveTextContent("Sin tema todavía")
    expect(fila("Pilar provisorio")).toHaveTextContent("Mujeres líderes (LinkedIn) · Game Over Impostora (Instagram)")
  })
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm exec vitest run tests/unit/biblioteca-etiquetas-pantalla.test.tsx -t "CabeceraDeAfirmacion"`
Expected: FAIL: the page still says «Sin tema todavía» and has no «Pilar provisorio» row.

- [ ] **Step 3: Write the header**

Replace `app/(app)/biblioteca/afirmaciones/[id]/cabecera-de-afirmacion.tsx` with:

```tsx
import Link from "next/link"
import type { ReactNode } from "react"
import { hrefDeAutor } from "@/lib/dominio/biblioteca/autores"
import type { AfirmacionLeida } from "@/lib/dominio/biblioteca/etiquetas-de-afirmacion"
import { textoDeUbicacion } from "@/lib/dominio/biblioteca/ficha"
import { hrefDeTema } from "@/lib/dominio/biblioteca/filtros-de-temas"
import {
  SIN_TEMA_AUN,
  TITULO_PILAR_PROVISORIO,
  textoDePilaresProvisorios,
} from "@/lib/dominio/biblioteca/pilar-provisorio"

const ENLACE = "font-semibold text-tinta underline decoration-1 underline-offset-4"

function Fila({ termino, children }: { termino: string; children: ReactNode }) {
  return (
    <div className="grid gap-0.5">
      <dt className="text-meta text-apagado">{termino}</dt>
      <dd className="text-cuerpo">{children}</dd>
    </div>
  )
}

/** The claim in its words and where it comes from (spec 6c-1), each with its link. */
export function CabeceraDeAfirmacion({ afirmacion }: { afirmacion: AfirmacionLeida }) {
  const donde = afirmacion.ubicacion ? textoDeUbicacion(afirmacion.ubicacion) : null
  // Change 6c-4: orientative only, until the claim enters a topic.
  const provisorios = afirmacion.tema ? null : textoDePilaresProvisorios(afirmacion.pilaresProvisorios)
  return (
    <header className="grid gap-4">
      <h1 className="text-pantalla text-balance">{`«${afirmacion.texto}»`}</h1>
      <dl className="grid gap-3">
        <Fila termino="Cita">{`«${afirmacion.cita}»`}</Fila>
        {afirmacion.autor ? (
          <Fila termino="Autor">
            <Link href={hrefDeAutor(afirmacion.autor.id)} className={ENLACE}>
              {afirmacion.autor.nombre}
            </Link>
          </Fila>
        ) : null}
        <Fila termino="Material">
          <Link href={`/biblioteca/materiales/${afirmacion.material.id}`} className={ENLACE}>
            {afirmacion.material.titulo ?? "Material sin título"}
          </Link>
        </Fila>
        {donde ? <Fila termino="Dónde">{donde}</Fila> : null}
        <Fila termino="Tema">
          {afirmacion.tema ? (
            <Link href={hrefDeTema(afirmacion.tema.id)} className={ENLACE}>
              {afirmacion.tema.nombre}
            </Link>
          ) : (
            SIN_TEMA_AUN
          )}
        </Fila>
        {provisorios ? <Fila termino={TITULO_PILAR_PROVISORIO}>{provisorios}</Fila> : null}
      </dl>
    </header>
  )
}
```

- [ ] **Step 4: Run the tests**

Run: `pnpm exec vitest run tests/unit/biblioteca-etiquetas-pantalla.test.tsx tests/unit/biblioteca-pagina-afirmacion.test.tsx && pnpm type`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
pnpm exec biome check --write "app/(app)/biblioteca/afirmaciones/[id]/cabecera-de-afirmacion.tsx" tests/unit/biblioteca-etiquetas-pantalla.test.tsx
git add "app/(app)/biblioteca/afirmaciones/[id]/cabecera-de-afirmacion.tsx" tests/unit/biblioteca-etiquetas-pantalla.test.tsx
git commit -m "Show the provisional pillars on the page of a claim without topic

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

# Lote 4 · e2e, visual and full verification (one implementer)

**Before you start:** read «Ajustes a la spec» and «Conventions for every task». Lotes 1 to 3 must be committed and the
migration applied locally. The e2e scene seeds the provisional topic by hand (no maintenance run in e2e).

### Task 12: The scene and the phone e2e

**Files:**
- Modify: `tests/e2e/biblioteca-escena.ts`
- Create: `tests/e2e/biblioteca-pilar-provisorio.spec.ts`

- [ ] **Step 1: Seed a provisional hook**

In `tests/e2e/biblioteca-escena.ts`:

Replace line 43:

```ts
const TEMAS_DE_AUTORES_Y_TEMAS = [TEMA_DE_UN_AUTOR, TEMA_FUSIONADO, BUCLE_UNO, BUCLE_DOS]
```

with:

```ts
/** The nearest topic of the provisional hook (6c-4): no claims of its own, only pillars no other scene topic has. */
export const TEMA_PROVISORIO = "Liderar sin permiso"
const TEMAS_DE_AUTORES_Y_TEMAS = [TEMA_DE_UN_AUTOR, TEMA_FUSIONADO, BUCLE_UNO, BUCLE_DOS, TEMA_PROVISORIO]
```

After `sembrarGanchos` (before `export const TEXTO_ANTIGUO`), add:

```ts
export const IDEA_PROVISORIA = "Liderar no espera un permiso."
export const GANCHO_PROVISORIO = "¿Y si nadie te va a dar permiso para liderar?"
/** TEMA_PROVISORIO's pillars, short names as the screens say them. */
export const PILAR_PROVISORIO_LINKEDIN = "Mujeres líderes"
export const PILAR_PROVISORIO_INSTAGRAM = "Game Over Impostora"

/**
 * On top of sembrarGanchos: a claim of Daniela without topic, with an old free-text hook, whose nearest topic is
 * TEMA_PROVISORIO (score 0.55), as maintenance leaves it. It is the newest hook. Answers the claim's id.
 */
export async function sembrarGanchoProvisorio(): Promise<string> {
  const tema = await uno(
    "insert into public.temas (nombre, centroide) values ($1, $2::extensions.vector) returning id",
    [TEMA_PROVISORIO, CENTROIDE],
  )
  await pool.query(
    `insert into public.tema_pilares (tema_id, pilar_id, red, es_capa, fuerza, origen)
     select $1, c.id, c.red, c.es_capa, 'alta', 'coni'
       from public.categorias c where c.nombre_corto = any($2::text[]) and c.red is not null and c.activa`,
    [tema, [PILAR_PROVISORIO_LINKEDIN, PILAR_PROVISORIO_INSTAGRAM]],
  )
  return uno(
    `insert into public.afirmaciones
       (material_id, autor_id, tramo, ubicacion, texto, cita, tipo, evidencia, gancho, tema_provisorio_id,
        parecido_provisorio)
     select material_id, autor_id, 0, '{"pagina":2}'::jsonb, $1, 'cita', 'consejo', 'opinion', $2, $3, 0.55
       from public.afirmaciones where texto = $4
     returning id`,
    [IDEA_PROVISORIA, GANCHO_PROVISORIO, tema, IDEA_QUE_SE_OCULTA],
  )
}
```

- [ ] **Step 2: Write the phone e2e**

Create `tests/e2e/biblioteca-pilar-provisorio.spec.ts`:

```ts
import { expect, type Page, test } from "@playwright/test"
import { bloquearRedExterna, revisarConAxe, tocarHastaLlegar } from "./ayudas"
import {
  GANCHO_ANTIGUO,
  GANCHO_PROVISORIO,
  IDEA_PROVISORIA,
  PILAR_PROVISORIO_INSTAGRAM,
  PILAR_PROVISORIO_LINKEDIN,
  sembrarAutoresYTemas,
  sembrarGanchoProvisorio,
  sembrarGanchos,
} from "./biblioteca-escena"

let provisoria = ""

const tarjetas = (page: Page) => page.getByRole("list", { name: "Ganchos" }).getByRole("listitem")
const direccion = (consulta: string) => new RegExp(`/biblioteca/ganchos\\?${consulta}(?:&v=\\d+)?$`)
const definicion = (page: Page, termino: string) =>
  page.locator("dt", { hasText: new RegExp(`^${termino}$`) }).locator("xpath=following-sibling::dd[1]")
const PILARES = `${PILAR_PROVISORIO_LINKEDIN} (LinkedIn) · ${PILAR_PROVISORIO_INSTAGRAM} (Instagram)`

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  await sembrarAutoresYTemas()
  await sembrarGanchos()
  provisoria = await sembrarGanchoProvisorio()
})

test("filters the hooks by a network and pillar only a provisional hook has; «Sin red» leaves it out", async ({
  page,
}) => {
  await page.goto("/biblioteca/ganchos")
  await expect(tarjetas(page)).toHaveCount(4)
  await expect(tarjetas(page).filter({ hasText: GANCHO_PROVISORIO })).toContainText(`Pilar provisorio: ${PILARES}`)

  const red = page.getByRole("group", { name: "Red" })
  await tocarHastaLlegar(page, red.getByRole("link", { name: "Sin red" }), direccion("red=sin_red"))
  await expect(tarjetas(page)).toHaveCount(1)
  await expect(tarjetas(page).nth(0)).toContainText(GANCHO_ANTIGUO)

  await tocarHastaLlegar(page, red.getByRole("link", { name: "Instagram" }), direccion("red=instagram"))
  await expect(tarjetas(page)).toHaveCount(2)
  const pilares = page.getByRole("group", { name: "Pilar de Instagram" })
  await tocarHastaLlegar(
    page,
    pilares.getByRole("link", { name: PILAR_PROVISORIO_INSTAGRAM }),
    direccion("red=instagram&pilar=[0-9a-f-]+"),
  )
  await expect(tarjetas(page)).toHaveCount(1)
  await expect(tarjetas(page).nth(0)).toContainText(GANCHO_PROVISORIO)
  expect(await revisarConAxe(page, "ganchos filtrados por un pilar provisorio")).toEqual([])
})

test("the hook's page marks its pillars provisional, and the claim's page reads «Sin tema todavía» with them", async ({
  page,
}) => {
  await page.goto(`/biblioteca/ganchos/${provisoria}`)
  await expect(page.getByRole("heading", { level: 1, name: `«${GANCHO_PROVISORIO}»` })).toBeVisible()
  await expect(definicion(page, "Pilar en LinkedIn")).toHaveText(`${PILAR_PROVISORIO_LINKEDIN} · provisorio`)
  await expect(definicion(page, "Pilar en Instagram")).toHaveText(`${PILAR_PROVISORIO_INSTAGRAM} · provisorio`)

  await tocarHastaLlegar(
    page,
    page.getByRole("link", { name: "Ver la afirmación" }),
    new RegExp(`/biblioteca/afirmaciones/${provisoria}(?:\\?.*)?$`),
  )
  await expect(page.getByRole("heading", { level: 1, name: `«${IDEA_PROVISORIA}»` })).toBeVisible()
  await expect(definicion(page, "Tema")).toHaveText("Sin tema todavía")
  await expect(definicion(page, "Pilar provisorio")).toHaveText(PILARES)
  expect(await revisarConAxe(page, "afirmación con pilar provisorio")).toEqual([])
})
```

- [ ] **Step 3: Run it**

Run: `pnpm exec playwright test tests/e2e/biblioteca-pilar-provisorio.spec.ts --project=app`
Expected: PASS (2 tests). If the very first run fails before the code of Lote 3 is there, that is the RED; with Lotes 1
to 3 committed it must pass.

- [ ] **Step 4: Run the existing hooks and claim specs (the scene changed)**

Run: `pnpm exec playwright test tests/e2e/biblioteca-ganchos.spec.ts tests/e2e/biblioteca-etiquetas.spec.ts tests/e2e/biblioteca-temas.spec.ts --project=app`
Expected: PASS (they never call `sembrarGanchoProvisorio`; the teardown now also deletes TEMA_PROVISORIO).

- [ ] **Step 5: Commit**

```bash
pnpm exec biome check --write tests/e2e/biblioteca-escena.ts tests/e2e/biblioteca-pilar-provisorio.spec.ts
git add tests/e2e/biblioteca-escena.ts tests/e2e/biblioteca-pilar-provisorio.spec.ts
git commit -m "Test the provisional pillar in the hooks library and the claim page on the phone

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 13: Desktop and captures at 375, 768, 1024 and 1280

**Files:**
- Create: `tests/e2e/biblioteca-pilar-provisorio.escritorio.ts`

- [ ] **Step 1: Write the desktop e2e**

```ts
import { expect, test } from "@playwright/test"
import { bloquearRedExterna, capturar, revisarConAxe } from "./ayudas"
import {
  GANCHO_PROVISORIO,
  PILAR_PROVISORIO_INSTAGRAM,
  PILAR_PROVISORIO_LINKEDIN,
  sembrarAutoresYTemas,
  sembrarGanchoProvisorio,
  sembrarGanchos,
} from "./biblioteca-escena"
import { cajaDe, sobraDeAncho } from "./medidas-de-escritorio"

// Runs only in the `escritorio` project (1280 x 900 unless a describe below changes it).
let provisoria = ""

const LINEA = `Pilar provisorio: ${PILAR_PROVISORIO_LINKEDIN} (LinkedIn) · ${PILAR_PROVISORIO_INSTAGRAM} (Instagram)`

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  await sembrarAutoresYTemas()
  await sembrarGanchos()
  provisoria = await sembrarGanchoProvisorio()
})

test("the table puts the provisional pillars under the phrase, and the panel marks them", async ({ page }) => {
  await page.goto(`/biblioteca/ganchos?g=${provisoria}`)
  const tabla = page.getByRole("table", { name: "Ganchos" })
  const fila = tabla.getByRole("row").filter({ hasText: GANCHO_PROVISORIO })
  await expect(fila).toContainText(LINEA)
  const panel = page.getByRole("region", { name: `«${GANCHO_PROVISORIO}»` })
  await expect(panel).toContainText(`${PILAR_PROVISORIO_INSTAGRAM} · provisorio`)
  await expect(panel).toContainText(`${PILAR_PROVISORIO_LINKEDIN} · provisorio`)
})

for (const ancho of [375, 768, 1024, 1280]) {
  test.describe(`at ${ancho} px`, () => {
    test.use({ viewport: { width: ancho, height: 900 } })

    test(`a provisional hook and its claim fit ${ancho} px, pass axe and are captured for review`, async ({ page }) => {
      const conPanel = ancho >= 768
      await page.goto(conPanel ? `/biblioteca/ganchos?g=${provisoria}` : "/biblioteca/ganchos")
      await expect(page.locator("main h1")).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      expect(await sobraDeAncho(page), `lista a ${ancho}`).toBeLessThanOrEqual(0)
      if (conPanel) {
        const tabla = await cajaDe(page.getByRole("table", { name: "Ganchos" }))
        const panel = await cajaDe(page.getByRole("complementary", { name: "Gancho elegido" }))
        expect(tabla.right, "la tabla no se mete bajo el panel").toBeLessThanOrEqual(panel.left + 1)
      } else {
        await expect(page.getByRole("list", { name: "Ganchos" }).getByRole("listitem").first()).toContainText(LINEA)
      }
      expect(await revisarConAxe(page, `ganchos con un provisorio a ${ancho}`)).toEqual([])
      await capturar(page, `biblioteca-ganchos-provisorio-${ancho}`, { completa: true })

      await page.goto(`/biblioteca/afirmaciones/${provisoria}`)
      await expect(page.locator("main h1")).toBeVisible()
      expect(await sobraDeAncho(page), `afirmación a ${ancho}`).toBeLessThanOrEqual(0)
      const texto = await cajaDe(page.getByTestId("pagina-principal"))
      const etiquetas = await cajaDe(page.getByTestId("pagina-etiquetas"))
      if (conPanel) expect(texto.right, "dos columnas").toBeLessThanOrEqual(etiquetas.left)
      else expect(etiquetas.top, "una columna, el texto primero").toBeGreaterThanOrEqual(texto.bottom)
      expect(await revisarConAxe(page, `afirmación provisoria a ${ancho}`)).toEqual([])
      await capturar(page, `biblioteca-afirmacion-provisoria-${ancho}`, { completa: true })
    })
  })
}
```

- [ ] **Step 2: Run it**

Run: `pnpm exec playwright test tests/e2e/biblioteca-pilar-provisorio.escritorio.ts --project=escritorio`
Expected: PASS (5 tests), and eight captures in `test-results/capturas/`:
`biblioteca-ganchos-provisorio-{375,768,1024,1280}.png` and `biblioteca-afirmacion-provisoria-{375,768,1024,1280}.png`.

- [ ] **Step 3: Look at the captures**

Open the eight PNG files. Check: the muted line sits under the phrase (table) or under type and author (card) and wraps
without pushing the table under the panel; the panel shows « · provisorio» in the muted color; the claim page reads
«Sin tema todavía» and the «Pilar provisorio» row under «Tema», in the left column from 768 px. Nothing overlaps; no
horizontal scroll. Fix only real defects, in the file that has them, with its own commit and a rerun of this task.

- [ ] **Step 4: Run the existing desktop specs of both pages**

Run: `pnpm exec playwright test tests/e2e/biblioteca-ganchos.escritorio.ts tests/e2e/biblioteca-etiquetas.escritorio.ts --project=escritorio`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
pnpm exec biome check --write tests/e2e/biblioteca-pilar-provisorio.escritorio.ts
git add tests/e2e/biblioteca-pilar-provisorio.escritorio.ts
git commit -m "Check the provisional pillar screens at four widths and capture them

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 14: Full verification

**Files:** none (fix only what fails, in the file that fails, with its own commit).

- [ ] **Step 1: Unit suite**

Run: `pnpm test:run`
Expected: PASS, and `git status` clean afterwards (no snapshot written).

- [ ] **Step 2: Integration suite**

Run: `pnpm test:db`
Expected: PASS (every file, the three new or extended ones included).

- [ ] **Step 3: Types, lint and build**

Run: `pnpm type && pnpm lint && pnpm build`
Expected: PASS with no errors.

- [ ] **Step 4: Every e2e of the Biblioteca**

Run: `pnpm exec playwright test tests/e2e/biblioteca --project=app --project=escritorio`
Expected: PASS.

- [ ] **Step 5: Banned patterns in the new and changed code**

Run: `perl -CSD -ne 'print "$ARGV:$.:$_" if /\x{2014}|as any|\@ts-expect-error/; close ARGV if eof' supabase/migrations/20261128000200_pilar_provisorio.sql lib/ingesta/pilar-provisorio.ts lib/dominio/biblioteca/pilar-provisorio.ts lib/datos/ganchos.ts lib/datos/afirmaciones.ts lib/datos/huellas.ts lib/dominio/parecido.ts lib/mantenimiento/temas.ts "app/(app)/biblioteca/ganchos/detalle-de-gancho.tsx" "app/(app)/biblioteca/ganchos/tabla-de-ganchos.tsx" "app/(app)/biblioteca/ganchos/tarjeta-de-gancho.tsx" "app/(app)/biblioteca/afirmaciones/[id]/cabecera-de-afirmacion.tsx" tests/integration/pilar-provisorio*.ts tests/unit/biblioteca-pilar-provisorio.test.ts tests/e2e/biblioteca-pilar-provisorio.*`
Expected: no output.

Run: `grep -n "Mujeres líderes\|Game Over Impostora\|Diagnóstico doble" lib app`
Expected: no output (pillar names live only in `categorias` and in tests).

- [ ] **Step 6: Confirm only the intended files changed against the base**

Run: `git diff --stat origin/main...HEAD`
Expected: the files of the «File structure» table, the spec and this plan; nothing else.

---

## Rollout (not for implementers)

From the spec, unchanged:

Migration to staging via MCP, Trigger staging deploy, check the first maintenance run there. Production `db push` and
Trigger deploy with Federico's OK; check the counts after the first run (expected about 92 of 110).

Order note from «Ajustes a la spec» 10: in each environment the migration goes before the Trigger deploy and before the
app that reads `pilares_provisorios`.

Deploy order in each environment: 1) `db push` (the migration); 2) merge the app; 3) Trigger deploy. Trigger goes last
because the old app has no «provisorio» marker: if the job filled the provisional topics first, the hooks library of
the old app would show those pillars as if they were real.
