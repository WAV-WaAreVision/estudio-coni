# Change 3b (guess interest, territorio nuevo, weekly questions, «acerté») Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The app guesses Coni's interest in topics she has not rated (from her 5 nearest rated topics), marks «territorio nuevo», asks up to 5 questions every Monday and reports «Este mes acerté N de M».

**Architecture:** Everything is computed in Postgres on read: `adivinar_interes(tema, red)` (pgvector cosine over `temas.centroide`) and the view `tema_interes_adivinado`. `calificar_tema` stamps the guess it replaces in `tema_calificaciones.nivel_adivinado`. The weekly batch copies the 6c-2 label batch (`lotes_de_preguntas`, built on Coni's first read of the week). The app reads through `lib/datos/interes-adivinado.ts` and `lib/datos/preguntas-de-interes.ts`.

**Tech Stack:** Next 16 App Router, React 19, Supabase (Postgres 17 + pgvector), Vitest (`pnpm test`, `pnpm test:db <file>`), Playwright, Biome, pnpm.

Spec: `docs/superpowers/specs/2026-12-17-territorio-3b-design.md`. Read it first.

## Ground rules (every task)

- Work in a new worktree on branch `feat/territorio-3b` created from `docs/spec-3b` (`git worktree add .worktrees/territorio-3b -b feat/territorio-3b docs/spec-3b`).
- Strict TDD: failing test, run it red, minimal code, run it green, commit. Stage files explicitly (`git add <paths>`), never `git add -A`.
- Local Supabase is shared (API 54421, DB 54422). Apply migrations with `supabase migration up`; then `pnpm db:types`. Never `supabase db reset`.
- `pnpm test:db` one file at a time.
- Never `biome --unsafe`. After touching a client file, check line 1 is still `"use client"`.
- Copy: Spanish of Chile, «tú», no em dashes (`rg -n '[–—]' <files>` must print nothing).
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## File map

| File | Responsibility |
|---|---|
| `supabase/migrations/20261218000100_adivinar_interes.sql` | cut column, `nivel_adivinado`, origin `preguntas`, `adivinar_interes`, view |
| `supabase/migrations/20261218000150_calificar_con_adivinanza.sql` | new `calificar_tema`, `aciertos_del_mes` |
| `supabase/migrations/20261218000200_preguntas_de_interes.sql` | weekly batch tables and `preguntas_de_la_semana` |
| `lib/dominio/interes-adivinado.ts` | types and copy of a guess, «acerté» and «llevas N» lines |
| `lib/datos/interes-adivinado.ts` | read the view and `aciertos_del_mes` |
| `lib/dominio/biblioteca/preguntas-de-interes.ts` | batch card model, copy, route, Inicio line |
| `lib/datos/preguntas-de-interes.ts` | read the batch, count for Inicio |
| `lib/acciones/interes.ts` | `origen` in `CalificacionDeTema` |
| `lib/datos/taller.ts` | guesses at half weight, `territorioNuevo` |
| `lib/dominio/biblioteca/fila-de-temas.ts` | filter `?interes=nuevo` |
| `lib/inicio/modelo.ts`, `app/(app)/page.tsx` | Inicio reminder |
| `app/(app)/biblioteca/temas/linea-de-adivinanza.tsx` | the guess line under the buttons |
| `app/(app)/biblioteca/temas/*.tsx`, `[id]/interes-del-tema.tsx` | show guesses, header lines |
| `app/(app)/biblioteca/temas/preguntas/page.tsx`, `tarjeta-de-pregunta.tsx` | weekly page |

---

### Task 1: Guess function and view

**Files:**
- Create: `supabase/migrations/20261218000100_adivinar_interes.sql`
- Test: `tests/integration/adivinar-interes.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import type pg from "pg"
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest"
import { asumir, como, comoConi, comoPostgres, pool } from "./db"
import { limpiarFusiones, tema, vec } from "./fusiones-comun"

afterAll(() => pool.end())
beforeEach(limpiarFusiones)
afterEach(limpiarFusiones)

interface Adivinanza {
  nivel: string | null
  territorio_nuevo: boolean
  seguridad: string | null
  vecinos: string[]
  motivo: string
}

const calificar = (c: pg.PoolClient, temaId: string, red: string, nivel: string) =>
  c.query("select public.calificar_tema($1, $2, $3)", [temaId, red, nivel])

async function adivinar(c: pg.PoolClient, temaId: string, red = "linkedin"): Promise<Adivinanza> {
  const { rows } = await c.query<Adivinanza>("select * from public.adivinar_interes($1, $2)", [temaId, red])
  const fila = rows[0]
  if (!fila) throw new Error("sin fila")
  return fila
}

/** Ten rated topics around axis 0 (cosine ~0.99 with `vec({0:1,1:0.1})`), each with `nivel`. */
async function diezCalificados(c: pg.PoolClient, nivel: (i: number) => string, red = "linkedin") {
  const ids: string[] = []
  for (let i = 0; i < 10; i++) ids.push(await tema(`Base ${i}`, vec({ 0: 1, [10 + i]: 0.05 * (i + 1) })))
  await asumir(c, comoConi)
  for (const [i, id] of ids.entries()) await calificar(c, id, red, nivel(i))
  return ids
}

describe("adivinar_interes", () => {
  it("does not guess with fewer than 10 rated topics in the network", async () => {
    const nuevo = await tema("Nuevo", vec({ 0: 1, 1: 0.1 }))
    await como(comoConi, async (c) => {
      for (let i = 0; i < 9; i++) await calificar(c, await tema(`B${i}`, vec({ 0: 1, [10 + i]: 0.1 })), "linkedin", "alto")
      expect(await adivinar(c, nuevo)).toMatchObject({ nivel: null, territorio_nuevo: false, motivo: "pocos_calificados" })
    })
  })

  it("guesses the weighted vote of the 5 nearest and names two that voted for it", async () => {
    const nuevo = await tema("Nuevo", vec({ 0: 1, 1: 0.1 }))
    await como(comoConi, async (c) => {
      await diezCalificados(c, (i) => (i < 8 ? "alto" : "bajo"))
      const a = await adivinar(c, nuevo)
      expect(a.nivel).toBe("alto")
      expect(a.motivo).toBe("adivinado")
      expect(Number(a.seguridad)).toBeGreaterThanOrEqual(0.6)
      expect(a.vecinos).toHaveLength(2)
    })
  })

  it("marks territorio nuevo when the nearest rated topic is below the cut", async () => {
    const lejano = await tema("Lejano", vec({ 500: 1 }))
    await como(comoConi, async (c) => {
      await diezCalificados(c, () => "alto")
      expect(await adivinar(c, lejano)).toMatchObject({ nivel: null, territorio_nuevo: true, motivo: "territorio_nuevo" })
    })
  })

  it("says sin_adivinar when the neighbours disagree", async () => {
    const nuevo = await tema("Nuevo", vec({ 0: 1, 1: 0.1 }))
    await como(comoConi, async (c) => {
      await diezCalificados(c, (i) => ["alto", "medio", "bajo"][i % 3] ?? "alto")
      expect(await adivinar(c, nuevo)).toMatchObject({ nivel: null, territorio_nuevo: false, motivo: "sin_adivinar" })
    })
  })

  it("leaves out ratings inherited from a fusion and the other network", async () => {
    const nuevo = await tema("Nuevo", vec({ 0: 1, 1: 0.1 }))
    await como(comoConi, async (c) => {
      const ids = await diezCalificados(c, () => "alto", "instagram")
      expect((await adivinar(c, nuevo, "linkedin")).motivo).toBe("pocos_calificados")
      await asumir(c, comoPostgres)
      await c.query(
        "insert into public.tema_calificaciones (tema_id, red, nivel, origen) select unnest($1::uuid[]), 'linkedin', 'alto', 'fusion'",
        [ids],
      )
      await asumir(c, comoConi)
      expect((await adivinar(c, nuevo, "linkedin")).motivo).toBe("pocos_calificados")
    })
  })

  it("does not guess a topic she rated, and the view lists only unrated topics", async () => {
    const nuevo = await tema("Nuevo", vec({ 0: 1, 1: 0.1 }))
    await como(comoConi, async (c) => {
      const ids = await diezCalificados(c, () => "alto")
      expect((await adivinar(c, ids[0] ?? "")).motivo).toBe("calificado")
      const { rows } = await c.query<{ tema_id: string }>(
        "select tema_id from public.tema_interes_adivinado where red = 'linkedin'",
      )
      expect(rows.map((r) => r.tema_id)).toEqual([nuevo])
    })
  })

  it("does not guess a topic whose centroid is of another model than the calibration's", async () => {
    const nuevo = await tema("Nuevo", vec({ 0: 1, 1: 0.1 }))
    await como(comoConi, async (c) => {
      await diezCalificados(c, () => "alto")
      await asumir(c, comoPostgres)
      await c.query(
        "update public.temas set modelo_centroide = case when modelo_centroide = 'voyage-4' then 'voyage-3.5' else 'voyage-4' end where id = $1",
        [nuevo],
      )
      await asumir(c, comoConi)
      expect((await adivinar(c, nuevo)).motivo).toBe("sin_centroide")
    })
  })
})
```

- [ ] **Step 2: Run it red**

Run: `pnpm test:db tests/integration/adivinar-interes.test.ts`
Expected: FAIL, `function public.adivinar_interes(uuid, unknown) does not exist`.

- [ ] **Step 3: Write the migration (first half)**

```sql
-- Change 3b (issue 25): the app guesses Coni's interest from her 5 nearest rated topics and marks new territory.
-- Spec docs/superpowers/specs/2026-12-17-territorio-3b-design.md, plan docs/superpowers/plans/2026-12-17-territorio-3b.md.

-- Decision 5: data, not code. Mean centroids of one field sit at 0.70 to 0.93 from their nearest topic (17-12-2026),
-- so the kit's 0.6 would never fire. The pilot round (change 1c) recalibrates it here.
alter table public.calibraciones_de_parecido
  add column territorio_nuevo numeric not null default 0.75 check (territorio_nuevo between 0 and 1);

alter table public.tema_calificaciones drop constraint tema_calificaciones_origen_check;
alter table public.tema_calificaciones add constraint tema_calificaciones_origen_check
  check (origen in ('temas', 'carta', 'preguntas', 'fusion', 'deshacer_fusion'));
-- What the app was guessing when Coni gave her first rating; null when it was not guessing. «Acerté» reads it.
alter table public.tema_calificaciones
  add column nivel_adivinado text check (nivel_adivinado in ('alto', 'medio', 'bajo'));

-- One guess for one topic in one network. Invoker: it reads only what the session may read (Coni and WAV).
-- motivo: calificado, sin_centroide, pocos_calificados, territorio_nuevo, sin_adivinar, adivinado.
create function public.adivinar_interes(p_tema uuid, p_red text)
returns table (nivel text, territorio_nuevo boolean, seguridad numeric, vecinos text[], motivo text)
language sql stable set search_path = '' as $$
  with calibracion as (
    select k.modelo, k.territorio_nuevo as corte from public.calibraciones_de_parecido k where k.vigente
  ),
  ultimas as (
    select distinct on (c.tema_id) c.tema_id, c.nivel, c.origen
      from public.tema_calificaciones c
     where c.red = p_red
     order by c.tema_id, c.creada_en desc, c.id desc
  ),
  propio as (
    select t.centroide, t.modelo_centroide from public.temas t where t.id = p_tema and t.fusionado_en is null
  ),
  -- Decision 2: only her own ratings (never a fusion's) form the base, so the app never learns from itself.
  base as (
    select t.nombre, u.nivel, (1 - (t.centroide operator(extensions.<=>) p.centroide))::numeric as s
      from ultimas u
      join public.temas t on t.id = u.tema_id
     cross join propio p
     cross join calibracion k
     where t.fusionado_en is null and t.id <> p_tema and t.modelo_centroide = k.modelo
       and u.nivel <> 'sin' and u.origen in ('temas', 'carta', 'preguntas')
  ),
  -- The 5 nearest; ties by name so the same data gives the same answer.
  cerca as (select b.* from base b order by b.s desc, b.nombre limit 5),
  -- Weighted vote; ties: medio, then the level whose best neighbour is nearest.
  ganador as (
    select v.nivel, v.peso
      from (select c.nivel, sum(c.s) as peso, max(c.s) as mejor from cerca c group by c.nivel) v
     order by v.peso desc, (v.nivel = 'medio') desc, v.mejor desc
     limit 1
  ),
  resumen as (
    select
      exists (select 1 from ultimas u where u.tema_id = p_tema and u.nivel <> 'sin') as calificado,
      not exists (select 1 from propio p join calibracion k on p.modelo_centroide = k.modelo) as sin_centroide,
      (select count(*) from base) as n,
      (select max(c.s) from cerca c) as mejor,
      (select k.corte from calibracion k) as corte,
      (select g.nivel from ganador g) as nivel,
      (select round(g.peso / nullif((select sum(c.s) from cerca c), 0), 2) from ganador g) as seguridad
  ),
  decision as (
    select r.*,
           case
             when r.calificado then 'calificado'
             when r.sin_centroide then 'sin_centroide'
             when r.n < 10 then 'pocos_calificados'
             when r.mejor < r.corte then 'territorio_nuevo'
             when r.seguridad < 0.6 then 'sin_adivinar'
             else 'adivinado'
           end as motivo
      from resumen r
  )
  select
    case when d.motivo = 'adivinado' then d.nivel end,
    d.motivo = 'territorio_nuevo',
    case when d.motivo in ('adivinado', 'sin_adivinar') then d.seguridad end,
    case when d.motivo = 'adivinado'
         then array(select c.nombre from cerca c where c.nivel = d.nivel order by c.s desc, c.nombre limit 2)
         else '{}'::text[] end,
    d.motivo
  from decision d
$$;
revoke execute on function public.adivinar_interes(uuid, text) from public, anon;
grant execute on function public.adivinar_interes(uuid, text) to authenticated, service_role;

-- One row per live topic and network she has not rated. Read by Temas, the topic page, the questions and the Taller.
create view public.tema_interes_adivinado with (security_invoker = true) as
select t.id as tema_id, r.red, a.nivel, a.territorio_nuevo, a.seguridad, a.vecinos, a.motivo
  from public.temas t
 cross join (values ('instagram'), ('linkedin')) as r (red)
 cross join lateral public.adivinar_interes(t.id, r.red) a
 where t.fusionado_en is null and a.motivo <> 'calificado';
revoke all on public.tema_interes_adivinado from anon, authenticated;
grant select on public.tema_interes_adivinado to authenticated, service_role;
```

- [ ] **Step 4: Apply and run green**

Run: `supabase migration up && pnpm db:types && pnpm test:db tests/integration/adivinar-interes.test.ts`
Expected: 7 passed.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261218000100_adivinar_interes.sql tests/integration/adivinar-interes.test.ts lib/supabase/database.types.ts
git commit -m "Guess Coni's interest from her nearest rated topics (3b)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: `calificar_tema` stamps the guess and accepts `preguntas`; `aciertos_del_mes`

**Files:**
- Create: `supabase/migrations/20261218000150_calificar_con_adivinanza.sql`
- Test: `tests/integration/adivinar-interes.test.ts` (append a `describe`)

- [ ] **Step 1: Write the failing tests**

```ts
describe("calificar_tema in 3b", () => {
  async function filas(c: pg.PoolClient, temaId: string) {
    await asumir(c, comoPostgres)
    const { rows } = await c.query<{ nivel: string; origen: string; nivel_adivinado: string | null }>(
      "select nivel, origen, nivel_adivinado from public.tema_calificaciones where tema_id = $1 and red = 'linkedin' order by creada_en, id",
      [temaId],
    )
    return rows
  }

  it("stores what the app guessed only on the first rating", async () => {
    const nuevo = await tema("Nuevo", vec({ 0: 1, 1: 0.1 }))
    await como(comoConi, async (c) => {
      await diezCalificados(c, () => "alto")
      await asumir(c, comoConi)
      await calificar(c, nuevo, "linkedin", "medio")
      await calificar(c, nuevo, "linkedin", "alto")
      expect(await filas(c, nuevo)).toEqual([
        { nivel: "medio", origen: "temas", nivel_adivinado: "alto" },
        { nivel: "alto", origen: "temas", nivel_adivinado: null },
      ])
    })
  })

  it("accepts origen preguntas and refuses other origins with origen_invalido", async () => {
    const t = await tema("T", vec({ 0: 1 }))
    await como(comoConi, async (c) => {
      await c.query("select public.calificar_tema($1, 'linkedin', 'alto', 'preguntas')", [t])
      expect((await filas(c, t))[0]?.origen).toBe("preguntas")
      await asumir(c, comoConi)
      const error = await c
        .query("select public.calificar_tema($1, 'linkedin', 'bajo', 'fusion')", [t])
        .then(() => null, (e: { code: string; message: string }) => e)
      expect([error?.code, error?.message]).toEqual(["22023", "origen_invalido"])
    })
  })
})

describe("aciertos_del_mes", () => {
  it("counts guessed first ratings of the Santiago month and skips one undone within 30 s", async () => {
    const [a, b, d] = [await tema("A", vec({ 0: 1 })), await tema("B", vec({ 1: 1 })), await tema("D", vec({ 2: 1 }))]
    await pool.query(
      `insert into public.tema_calificaciones (tema_id, red, nivel, origen, nivel_adivinado, creada_en) values
        ($1, 'linkedin', 'alto', 'temas', 'alto', '2026-12-10 12:00-03'),
        ($2, 'linkedin', 'bajo', 'preguntas', 'alto', '2026-12-11 12:00-03'),
        ($3, 'linkedin', 'alto', 'temas', 'alto', '2026-12-12 12:00:00-03'),
        ($3, 'linkedin', 'sin', 'temas', null, '2026-12-12 12:00:08-03'),
        ($1, 'linkedin', 'medio', 'temas', 'alto', '2026-11-30 23:00-03')`,
      [a, b, d],
    )
    await como(comoConi, async (c) => {
      const { rows } = await c.query("select * from public.aciertos_del_mes('linkedin', '2026-12-01')")
      expect(rows[0]).toEqual({ aciertos: 1, total: 2 })
    })
  })
})
```

- [ ] **Step 2: Run red**

Run: `pnpm test:db tests/integration/adivinar-interes.test.ts`
Expected: the 3 new tests FAIL (`nivel_adivinado` null, function with 4 args missing, `aciertos_del_mes` missing).

- [ ] **Step 3: Write the migration**

```sql
-- 3b replaces 3a's calificar_tema: same checks and errors, plus the origin and the guess it replaces.
drop function public.calificar_tema(uuid, text, text);
create function public.calificar_tema(p_tema uuid, p_red text, p_nivel text, p_origen text default 'temas')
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
  v_actual := coalesce((public.calificacion_actual(p_tema, p_red)).nivel, 'sin');
  if v_actual = p_nivel then
    return;
  end if;
  -- Only a first rating (nothing or «sin» before) is a guess put to the test.
  if v_actual = 'sin' then
    select a.nivel into v_adivinado from public.adivinar_interes(p_tema, p_red) a;
  end if;
  insert into public.tema_calificaciones (tema_id, red, nivel, origen, nivel_adivinado)
  values (p_tema, p_red, p_nivel, p_origen, v_adivinado);
end $$;
revoke execute on function public.calificar_tema(uuid, text, text, text) from public, anon;
grant execute on function public.calificar_tema(uuid, text, text, text) to authenticated;

-- «Este mes acerté N de M»: first ratings with a guess in the Santiago month. A row undone within 30 s (3a's 8 s
-- toast) does not count.
create function public.aciertos_del_mes(p_red text, p_mes date)
returns table (aciertos int, total int)
language sql stable set search_path = '' as $$
  select (count(*) filter (where c.nivel = c.nivel_adivinado))::int, count(*)::int
    from public.tema_calificaciones c
   where c.red = p_red
     and c.nivel_adivinado is not null
     and c.origen in ('temas', 'carta', 'preguntas')
     and (c.creada_en at time zone 'America/Santiago') >= date_trunc('month', p_mes::timestamp)
     and (c.creada_en at time zone 'America/Santiago') < date_trunc('month', p_mes::timestamp) + interval '1 month'
     and not exists (
       select 1 from public.tema_calificaciones n
        where n.tema_id = c.tema_id and n.red = c.red
          and n.creada_en > c.creada_en and n.creada_en < c.creada_en + interval '30 seconds'
     )
$$;
revoke execute on function public.aciertos_del_mes(text, date) from public, anon;
grant execute on function public.aciertos_del_mes(text, date) to authenticated;
```

- [ ] **Step 4: Run green, plus 3a's tests**

Run: `supabase migration up && pnpm db:types && pnpm test:db tests/integration/adivinar-interes.test.ts && pnpm test:db tests/integration/tema-calificaciones.test.ts && pnpm test:db tests/integration/interes.test.ts`
Expected: all pass (3a calls `calificar_tema` with 3 args; the default keeps them working).

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261218000150_calificar_con_adivinanza.sql tests/integration/adivinar-interes.test.ts lib/supabase/database.types.ts
git commit -m "Stamp the guess a first rating replaces and count hits per month (3b)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Weekly batch in the database

**Files:**
- Create: `supabase/migrations/20261218000200_preguntas_de_interes.sql`
- Test: `tests/integration/preguntas-de-interes.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import type pg from "pg"
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest"
import { asumir, como, comoConi, comoMantenedor, comoPostgres, fallaCon, pool } from "./db"
import { limpiarFusiones, tema, vec } from "./fusiones-comun"

afterAll(() => pool.end())
const limpiar = async () => {
  await pool.query("delete from public.lotes_de_preguntas")
  await limpiarFusiones()
}
beforeEach(limpiar)
afterEach(limpiar)

const calificar = (c: pg.PoolClient, temaId: string, red: string, nivel: string) =>
  c.query("select public.calificar_tema($1, $2, $3)", [temaId, red, nivel])

interface Item {
  posicion: number
  tema_id: string
  red: string
  estado: string
}
const leer = async (c: pg.PoolClient) =>
  (await c.query<Item>("select posicion, tema_id, red, estado from public.preguntas_de_la_semana()")).rows

async function escena(c: pg.PoolClient) {
  for (let i = 0; i < 10; i++) {
    await calificar(c, await tema(`Base ${i}`, vec({ 0: 1, [10 + i]: 0.05 * (i + 1) })), "linkedin", "alto")
  }
  const cerca = await tema("Cerca", vec({ 0: 1, 1: 0.1 }))
  const lejos = await tema("Lejos", vec({ 500: 1 }))
  return { cerca, lejos }
}

describe("preguntas_de_la_semana", () => {
  it("builds the batch once a week with guesses and new territory, only in networks with 10 ratings", async () => {
    await como(comoConi, async (c) => {
      const { cerca, lejos } = await escena(c)
      const items = await leer(c)
      expect(items.map((i) => [i.tema_id, i.red, i.estado])).toEqual([
        [cerca, "linkedin", "pendiente"],
        [lejos, "linkedin", "pendiente"],
      ])
      await tema("Llegó después", vec({ 0: 1, 2: 0.1 }))
      expect((await leer(c)).length).toBe(2)
    })
  })

  it("marks an item answered from the page, rated elsewhere or merged", async () => {
    await como(comoConi, async (c) => {
      const { cerca, lejos } = await escena(c)
      await leer(c)
      await c.query("select public.calificar_tema($1, 'linkedin', 'alto', 'preguntas')", [cerca])
      await calificar(c, lejos, "linkedin", "bajo")
      expect((await leer(c)).map((i) => i.estado)).toEqual(["respondida", "calificada"])
    })
  })

  it("an empty batch stays empty all week", async () => {
    await como(comoConi, async (c) => {
      expect(await leer(c)).toEqual([])
      await escena(c)
      expect(await leer(c)).toEqual([])
    })
  })

  it("carries last week's unanswered items first", async () => {
    await como(comoConi, async (c) => {
      const { cerca } = await escena(c)
      await asumir(c, comoPostgres)
      const { rows } = await c.query<{ id: string }>(
        "insert into public.lotes_de_preguntas (semana) values (date_trunc('week', now() at time zone 'America/Santiago')::date - 7) returning id",
      )
      await c.query(
        "insert into public.lote_de_preguntas_items (lote_id, posicion, tema_id, red) values ($1, 1, $2, 'linkedin')",
        [rows[0]?.id, cerca],
      )
      await asumir(c, comoConi)
      expect((await leer(c))[0]?.tema_id).toBe(cerca)
    })
  })

  it("is only Coni's", async () => {
    await como(comoMantenedor, async (c) => {
      const error = await fallaCon(c, "select * from public.preguntas_de_la_semana()")
      expect([error.code, error.message]).toEqual(["42501", "solo_coni"])
    })
  })
})
```

- [ ] **Step 2: Run red**

Run: `pnpm test:db tests/integration/preguntas-de-interes.test.ts`
Expected: FAIL, `relation "public.lotes_de_preguntas" does not exist`.

- [ ] **Step 3: Write the migration**

```sql
-- Change 3b (issue 25): up to 5 questions a week about her interest, the 6c-2 batch pattern
-- (supabase/migrations/20261114000900_*.sql). Built on Coni's first read of the Chilean week, no Trigger task.

create table public.lotes_de_preguntas (
  id uuid primary key default gen_random_uuid(),
  semana date not null unique,
  creado_en timestamptz not null default now()
);

create table public.lote_de_preguntas_items (
  lote_id uuid not null references public.lotes_de_preguntas (id) on delete cascade,
  posicion smallint not null check (posicion between 1 and 5),
  -- Cascade: a deleted topic's question has nothing to show.
  tema_id uuid not null references public.temas (id) on delete cascade,
  red text not null check (red in ('instagram', 'linkedin')),
  primary key (lote_id, posicion),
  unique (lote_id, tema_id, red)
);

alter table public.lotes_de_preguntas enable row level security;
alter table public.lote_de_preguntas_items enable row level security;
revoke all on public.lotes_de_preguntas, public.lote_de_preguntas_items from anon, authenticated;
grant select on public.lotes_de_preguntas, public.lote_de_preguntas_items to service_role;

-- An item is pending while the topic is live and unrated in that network.
create function public.pregunta_pendiente(p_tema uuid, p_red text) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.temas t where t.id = p_tema and t.fusionado_en is null)
     and coalesce((public.calificacion_actual(p_tema, p_red)).nivel, 'sin') = 'sin'
$$;

create function public.llenar_lote_de_preguntas(p_lote uuid, p_semana date) returns void
language sql set search_path = '' as $$
  with anteriores as (
    select i.tema_id, i.red, 0 as prioridad, i.posicion::numeric as orden
      from public.lote_de_preguntas_items i
      join public.lotes_de_preguntas l on l.id = i.lote_id
     where l.semana = (select max(x.semana) from public.lotes_de_preguntas x where x.semana < p_semana)
       and public.pregunta_pendiente(i.tema_id, i.red)
  ),
  adivinadas as (
    select a.tema_id, a.red,
           case when a.motivo in ('adivinado', 'sin_adivinar') then 1 else 2 end as prioridad,
           case when a.motivo in ('adivinado', 'sin_adivinar') then abs(a.seguridad - 0.6)
                else extract(epoch from t.creado_en)::numeric end as orden
      from public.tema_interes_adivinado a
      join public.temas t on t.id = a.tema_id
     where a.motivo in ('adivinado', 'sin_adivinar', 'territorio_nuevo')
  ),
  todas as (
    select distinct on (tema_id, red) tema_id, red, prioridad, orden
      from (select * from anteriores union all select * from adivinadas) u
     order by tema_id, red, prioridad
  ),
  elegidas as (
    select * from todas order by prioridad, orden, tema_id, red limit 5
  )
  insert into public.lote_de_preguntas_items (lote_id, posicion, tema_id, red)
  select p_lote, (row_number() over (order by e.prioridad, e.orden, e.tema_id, e.red))::smallint, e.tema_id, e.red
    from elegidas e
$$;

-- estado: pendiente, respondida (from this page), calificada (from Temas), no_esta (merged).
create function public.preguntas_de_la_semana()
returns table (posicion smallint, tema_id uuid, red text, estado text)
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
  select i.posicion, i.tema_id, i.red,
         case
           when t.fusionado_en is not null then 'no_esta'
           when public.pregunta_pendiente(i.tema_id, i.red) then 'pendiente'
           when (public.calificacion_actual(i.tema_id, i.red)).origen = 'preguntas' then 'respondida'
           else 'calificada'
         end
    from public.lote_de_preguntas_items i
    join public.lotes_de_preguntas l on l.id = i.lote_id
    join public.temas t on t.id = i.tema_id
   where l.semana = v_semana
   order by i.posicion;
end
$$;

revoke execute on function
  public.pregunta_pendiente(uuid, text),
  public.llenar_lote_de_preguntas(uuid, date)
from public, anon, authenticated;
revoke execute on function public.preguntas_de_la_semana() from public, anon;
grant execute on function public.preguntas_de_la_semana() to authenticated;
```

Note: `llenar_lote_de_preguntas` runs as the definer of `preguntas_de_la_semana`, so it reads `tema_interes_adivinado` as the owner; `adivinar_interes` is invoker and reads every rating, which is what the batch needs.

- [ ] **Step 4: Apply and run green**

Run: `supabase migration up && pnpm db:types && pnpm test:db tests/integration/preguntas-de-interes.test.ts`
Expected: 5 passed.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261218000200_preguntas_de_interes.sql tests/integration/preguntas-de-interes.test.ts lib/supabase/database.types.ts
git commit -m "Build the week's interest questions (3b)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Domain of a guess

**Files:**
- Create: `lib/dominio/interes-adivinado.ts`
- Test: `tests/unit/interes-adivinado.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest"
import {
  type Adivinanza,
  lineaDeAciertos,
  lineaDeAdivinanza,
  lineaDePocosCalificados,
  MINIMO_CALIFICADOS,
} from "@/lib/dominio/interes-adivinado"

const base: Adivinanza = { nivel: null, territorioNuevo: false, seguridad: null, vecinos: [], motivo: "sin_adivinar" }

describe("lineaDeAdivinanza", () => {
  it("names the level and up to two neighbours", () => {
    expect(lineaDeAdivinanza({ ...base, nivel: "alto", motivo: "adivinado", vecinos: ["Duelo", "Pareja"] }, "linkedin")).toBe(
      "Probablemente alto · se parece a Duelo y Pareja",
    )
    expect(lineaDeAdivinanza({ ...base, nivel: "bajo", motivo: "adivinado", vecinos: ["Duelo"] }, "linkedin")).toBe(
      "Probablemente bajo · se parece a Duelo",
    )
  })

  it("explains new territory per network", () => {
    expect(lineaDeAdivinanza({ ...base, territorioNuevo: true, motivo: "territorio_nuevo" }, "instagram")).toBe(
      "No se parece a nada que hayas calificado en Instagram",
    )
  })

  it("says sin adivinar only when asked for the long form", () => {
    expect(lineaDeAdivinanza(base, "linkedin")).toBeNull()
    expect(lineaDeAdivinanza(base, "linkedin", { completa: true })).toBe("Sin adivinar: tus temas parecidos no coinciden")
  })

  it("has no line while she has fewer than 10 ratings or the topic has no centroid", () => {
    expect(lineaDeAdivinanza({ ...base, motivo: "pocos_calificados" }, "linkedin", { completa: true })).toBeNull()
    expect(lineaDeAdivinanza({ ...base, motivo: "sin_centroide" }, "linkedin", { completa: true })).toBeNull()
  })
})

describe("lineaDePocosCalificados", () => {
  it("counts what she has and disappears at 10", () => {
    expect(MINIMO_CALIFICADOS).toBe(10)
    expect(lineaDePocosCalificados("linkedin", 3)).toBe("Califica unos 10 temas de LinkedIn y empiezo a adivinar (llevas 3).")
    expect(lineaDePocosCalificados("linkedin", 10)).toBeNull()
  })
})

describe("lineaDeAciertos", () => {
  it("needs 5 guesses in the month", () => {
    expect(lineaDeAciertos("linkedin", { aciertos: 8, total: 10 })).toBe("Este mes acerté 8 de 10 en LinkedIn")
    expect(lineaDeAciertos("linkedin", { aciertos: 3, total: 4 })).toBeNull()
  })
})
```

- [ ] **Step 2: Run red**

Run: `pnpm test tests/unit/interes-adivinado.test.ts`
Expected: FAIL, cannot find module.

- [ ] **Step 3: Implement**

```ts
import { type NivelDeInteres, NOMBRE_DE_NIVEL } from "./interes"
import { NOMBRE_DE_RED, type Red } from "./pilares"

/** Change 3b: `adivinar_interes`'s reasons (migration 20261218000100). */
export const MOTIVOS_DE_ADIVINANZA = [
  "sin_centroide",
  "pocos_calificados",
  "territorio_nuevo",
  "sin_adivinar",
  "adivinado",
] as const
export type MotivoDeAdivinanza = (typeof MOTIVOS_DE_ADIVINANZA)[number]

export interface Adivinanza {
  nivel: NivelDeInteres | null
  territorioNuevo: boolean
  seguridad: number | null
  vecinos: string[]
  motivo: MotivoDeAdivinanza
}
/** A topic's guesses; a network she rated (or with no row) is absent. */
export type AdivinanzasDeTema = Partial<Record<Red, Adivinanza>>

/** Decision 1 (Federico, 17-12-2026): no guess in a network until she rated this many topics there. */
export const MINIMO_CALIFICADOS = 10
/** «Acerté» shows from this many guessed ratings in the month. */
export const MINIMO_PARA_ACIERTOS = 5
/** A guess counts at half the weight of her rating in the Taller (kit, point 5). */
export const FACTOR_ADIVINADO = 0.5

const juntar = (nombres: readonly string[]) => nombres.join(" y ")

/** The line under the buttons; `completa` adds «Sin adivinar», which only the panel and the topic page show. */
export function lineaDeAdivinanza(a: Adivinanza, red: Red, opciones: { completa?: boolean } = {}): string | null {
  if (a.motivo === "adivinado" && a.nivel) {
    return `Probablemente ${NOMBRE_DE_NIVEL[a.nivel].toLowerCase()} · se parece a ${juntar(a.vecinos)}`
  }
  if (a.motivo === "territorio_nuevo") return `No se parece a nada que hayas calificado en ${NOMBRE_DE_RED[red]}`
  if (a.motivo === "sin_adivinar" && opciones.completa) return "Sin adivinar: tus temas parecidos no coinciden"
  return null
}

export function lineaDePocosCalificados(red: Red, llevas: number): string | null {
  if (llevas >= MINIMO_CALIFICADOS) return null
  return `Califica unos ${MINIMO_CALIFICADOS} temas de ${NOMBRE_DE_RED[red]} y empiezo a adivinar (llevas ${llevas}).`
}

export function lineaDeAciertos(red: Red, a: { aciertos: number; total: number }): string | null {
  if (a.total < MINIMO_PARA_ACIERTOS) return null
  return `Este mes acerté ${a.aciertos} de ${a.total} en ${NOMBRE_DE_RED[red]}`
}

export const SIN_ACIERTOS_AUN = "Aún no tengo cómo medir mis aciertos este mes."
export const TERRITORIO_NUEVO = "Territorio nuevo"
```

Check `NOMBRE_DE_RED` gives «LinkedIn» and «Instagram» (`lib/dominio/pilares.ts`); if not, use the names it has and adjust the test strings.

- [ ] **Step 4: Run green**

Run: `pnpm test tests/unit/interes-adivinado.test.ts`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add lib/dominio/interes-adivinado.ts tests/unit/interes-adivinado.test.ts
git commit -m "Word a guess, new territory and the month's hits (3b)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Read guesses and hits

**Files:**
- Create: `lib/datos/interes-adivinado.ts`
- Test: `tests/integration/interes-adivinado-datos.test.ts`

- [ ] **Step 1: Write the failing test** (pattern of `tests/integration/interes.test.ts`, which builds a Supabase client for Coni; copy its client helper import exactly)

```ts
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest"
import { leerAciertos, leerAdivinanzas } from "@/lib/datos/interes-adivinado"
import { como, comoConi, pool } from "./db"
import { limpiarFusiones, tema, vec } from "./fusiones-comun"
// Same client helper tests/integration/interes.test.ts uses for a Coni session:
import { clienteDeConi } from "./supabase"

afterAll(() => pool.end())
beforeEach(limpiarFusiones)
afterEach(limpiarFusiones)

describe("leerAdivinanzas", () => {
  it("maps the view per topic and network", async () => {
    await como(comoConi, async (c) => {
      for (let i = 0; i < 10; i++) {
        await c.query("select public.calificar_tema($1, 'linkedin', 'alto')", [
          await tema(`B${i}`, vec({ 0: 1, [10 + i]: 0.05 * (i + 1) })),
        ])
      }
    })
    const nuevo = await tema("Nuevo", vec({ 0: 1, 1: 0.1 }))
    const mapa = await leerAdivinanzas(await clienteDeConi(), { red: "linkedin" })
    expect(mapa.get(nuevo)?.linkedin).toMatchObject({ nivel: "alto", motivo: "adivinado", territorioNuevo: false })
  })
})

describe("leerAciertos", () => {
  it("reads the Santiago month of `ahora`", async () => {
    expect(await leerAciertos(await clienteDeConi(), "linkedin", Date.parse("2026-12-17T12:00:00Z"))).toEqual({
      aciertos: 0,
      total: 0,
    })
  })
})
```

If `./supabase` / `clienteDeConi` is named differently, use whatever `tests/integration/interes.test.ts` imports for a Coni client.

- [ ] **Step 2: Run red**

Run: `pnpm test:db tests/integration/interes-adivinado-datos.test.ts`
Expected: FAIL, cannot find module `@/lib/datos/interes-adivinado`.

- [ ] **Step 3: Implement**

```ts
import type { SupabaseClient } from "@supabase/supabase-js"
import { z } from "zod"
import { diaLocal } from "@/lib/dominio/fechas"
import { NIVELES_DE_INTERES } from "@/lib/dominio/interes"
import { type AdivinanzasDeTema, MOTIVOS_DE_ADIVINANZA } from "@/lib/dominio/interes-adivinado"
import { esRed, type Red } from "@/lib/dominio/pilares"
import type { Database } from "@/lib/supabase/database.types"
import { leerPorRangos } from "./paginas"

type Db = SupabaseClient<Database>

const Fila = z.object({
  tema_id: z.string(),
  red: z.string().refine(esRed),
  nivel: z.enum(NIVELES_DE_INTERES).nullable(),
  territorio_nuevo: z.boolean(),
  seguridad: z.number().nullable(),
  vecinos: z.array(z.string()),
  motivo: z.enum(MOTIVOS_DE_ADIVINANZA),
})

/** Change 3b: `tema_interes_adivinado`, one network or one topic. Only unrated topics have a row. */
export async function leerAdivinanzas(
  db: Db,
  filtro: { red?: Red; tema?: string } = {},
): Promise<Map<string, AdivinanzasDeTema>> {
  const filas = await leerPorRangos("las adivinanzas de interés", (desde, hasta) => {
    let consulta = db
      .from("tema_interes_adivinado")
      .select("tema_id, red, nivel, territorio_nuevo, seguridad, vecinos, motivo")
    if (filtro.red) consulta = consulta.eq("red", filtro.red)
    if (filtro.tema) consulta = consulta.eq("tema_id", filtro.tema)
    return consulta.order("tema_id").order("red").range(desde, hasta)
  })
  const mapa = new Map<string, AdivinanzasDeTema>()
  for (const cruda of filas) {
    const fila = Fila.parse({ ...cruda, seguridad: cruda.seguridad === null ? null : Number(cruda.seguridad) })
    const red = fila.red as Red
    mapa.set(fila.tema_id, {
      ...mapa.get(fila.tema_id),
      [red]: {
        nivel: fila.nivel,
        territorioNuevo: fila.territorio_nuevo,
        seguridad: fila.seguridad,
        vecinos: fila.vecinos,
        motivo: fila.motivo,
      },
    })
  }
  return mapa
}

/** «Acerté» for the Santiago month that contains `ahora`. */
export async function leerAciertos(db: Db, red: Red, ahora: number): Promise<{ aciertos: number; total: number }> {
  const mes = `${diaLocal(ahora, "America/Santiago").slice(0, 7)}-01`
  const { data, error } = await db.rpc("aciertos_del_mes", { p_red: red, p_mes: mes })
  if (error) throw new Error(`No pude leer los aciertos de ${red}: ${error.message}`, { cause: error })
  const fila = z.array(z.object({ aciertos: z.number(), total: z.number() })).parse(data)[0]
  return fila ?? { aciertos: 0, total: 0 }
}
```

- [ ] **Step 4: Run green**

Run: `pnpm test:db tests/integration/interes-adivinado-datos.test.ts && pnpm type`
Expected: pass; no type errors.

- [ ] **Step 5: Commit**

```bash
git add lib/datos/interes-adivinado.ts tests/integration/interes-adivinado-datos.test.ts
git commit -m "Read guesses and the month's hits (3b)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: The action accepts `origen`

**Files:**
- Modify: `lib/acciones/interes.ts`
- Test: `tests/unit/acciones-interes.test.ts` (create if absent; otherwise add a case to the existing test of `calificarTema`, found with `rg -l "calificarTema" tests/unit`)

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it, vi } from "vitest"
import { CalificacionDeTema, calificarTema } from "@/lib/acciones/interes"

const ID = "00000000-0000-4000-8000-000000000001"

describe("calificarTema", () => {
  it("passes origen preguntas to calificar_tema and defaults to temas", async () => {
    const rpc = vi.fn().mockResolvedValue({ error: null })
    const db = { rpc } as unknown as Parameters<typeof calificarTema>[0]["db"]
    await calificarTema({ db }, CalificacionDeTema.parse({ temaId: ID, red: "linkedin", nivel: "alto", origen: "preguntas" }))
    await calificarTema({ db }, CalificacionDeTema.parse({ temaId: ID, red: "linkedin", nivel: "bajo" }))
    expect(rpc.mock.calls.map((c) => c[1].p_origen)).toEqual(["preguntas", "temas"])
  })
})
```

- [ ] **Step 2: Run red**

Run: `pnpm test tests/unit/acciones-interes.test.ts`
Expected: FAIL (`p_origen` undefined).

- [ ] **Step 3: Implement**

In `lib/acciones/interes.ts`:

```ts
export const CalificacionDeTema = z.object({
  temaId: z.uuid(),
  red: z.enum(REDES),
  nivel: z.enum(NIVELES_GUARDADOS),
  /** Change 3b: «preguntas» from the weekly page; Temas and the topic page send nothing. */
  origen: z.enum(["temas", "preguntas"]).default("temas"),
})
```

and the RPC call:

```ts
const { error } = await deps.db.rpc("calificar_tema", {
  p_tema: c.temaId,
  p_red: c.red,
  p_nivel: c.nivel,
  p_origen: c.origen,
})
```

- [ ] **Step 4: Run green**

Run: `pnpm test tests/unit/acciones-interes.test.ts && pnpm type`
Expected: pass.

- [ ] **Step 5: Commit**

```bash
git add lib/acciones/interes.ts tests/unit/acciones-interes.test.ts
git commit -m "Let a rating say it came from the weekly questions (3b)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Taller uses guesses at half weight and new territory

**Files:**
- Modify: `lib/datos/taller.ts:255-310` (the reader that builds `TemaParaSugerir`)
- Test: `tests/integration/taller-sugerencias-datos.test.ts` (add cases)

- [ ] **Step 1: Write the failing tests** (inside the existing `describe` of the function that reads topics for `sugerir`; reuse that file's setup helpers)

```ts
it("uses a guess at half the weight of her rating and marks new territory (3b)", async () => {
  // Arrange with that file's helpers: 10 topics rated «alto» in LinkedIn near axis 0, one unrated near them
  // («Cerca»), one unrated far away («Lejos», vec({ 500: 1 })).
  const temas = await leerTemasParaSugerir(dbDeConi)
  expect(temas.get(cerca)?.interes.linkedin).toBe(0.5)
  expect(temas.get(lejos)?.territorioNuevo).toBe(true)
  expect(temas.get(cerca)?.territorioNuevo).toBe(false)
})

it("goes on without guesses when they cannot be read, and logs it", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {})
  const temas = await leerTemasParaSugerir(dbDeConi, leerInteres, async () => {
    throw new Error("caída")
  })
  expect([...temas.values()].every((t) => t.territorioNuevo === null)).toBe(true)
  expect(error).toHaveBeenCalled()
})
```

Use the real name of the reader (open `lib/datos/taller.ts` around line 255; it takes `leer = leerInteres` as its second parameter). Add a third parameter `adivinar = leerAdivinanzas`.

- [ ] **Step 2: Run red**

Run: `pnpm test:db tests/integration/taller-sugerencias-datos.test.ts`
Expected: the two new cases FAIL.

- [ ] **Step 3: Implement**

In `lib/datos/taller.ts`, next to `leer`:

```ts
import { leerAdivinanzas } from "./interes-adivinado"
import { type AdivinanzasDeTema, FACTOR_ADIVINADO } from "@/lib/dominio/interes-adivinado"
```

Add the parameter `adivinar: (db: Db) => Promise<Map<string, AdivinanzasDeTema>> = leerAdivinanzas`, read it in the same `Promise.all` as interest, with the same degrade-and-log as interest:

```ts
adivinar(db).catch((error: unknown) => {
  console.error("No pude leer las adivinanzas de interés para el Taller; sigo sin ellas", error)
  return null
}),
```

Then the value per network and the mark:

```ts
const valor = (temaId: string, red: RedDelTaller): number | null => {
  const calificacion = interes.get(temaId)?.[red]
  if (calificacion) return valorDeInteres(calificacion.nivel)
  const adivinado = adivinanzas?.get(temaId)?.[red]?.nivel
  return adivinado ? valorDeInteres(adivinado) * FACTOR_ADIVINADO : null
}
const territorioNuevo = (temaId: string): boolean | null => {
  if (!adivinanzas) return null
  const porRed = adivinanzas.get(temaId)
  return REDES_DEL_TALLER.some((red) => porRed?.[red]?.territorioNuevo === true)
}
```

and set `territorioNuevo: territorioNuevo(t.id)` where `TemaParaSugerir` is built (it is `null` today). Update the doc comment of `TemaParaSugerir.territorioNuevo` in `lib/dominio/taller/sugerencias.ts` to: `/** Change 3b: true when any network marks it «territorio nuevo»; null when the guesses could not be read. */`

- [ ] **Step 4: Run green**

Run: `pnpm test:db tests/integration/taller-sugerencias-datos.test.ts && pnpm test tests/unit/taller-sugerir.test.ts && pnpm type`
Expected: pass.

- [ ] **Step 5: Commit**

```bash
git add lib/datos/taller.ts lib/dominio/taller/sugerencias.ts tests/integration/taller-sugerencias-datos.test.ts
git commit -m "Weigh guessed interest at half in the Taller and explore new territory (3b)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Filter «Territorio nuevo»

**Files:**
- Modify: `lib/dominio/interes.ts` (filters), `lib/dominio/biblioteca/fila-de-temas.ts:94,165-180`
- Test: `tests/unit/fila-de-temas.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
it("filters «Territorio nuevo» with the topics the guesses mark (3b)", () => {
  const filtros = leerFiltrosDeTemas({ interes: "nuevo" }, contexto)
  expect(filtros.interes).toBe("nuevo")
  const visibles = filtrarTemas(temas, filtros, new Map(), new Set([temas[1]?.id ?? ""]))
  expect(visibles.map((t) => t.id)).toEqual([temas[1]?.id])
})
```

(`contexto` and `temas` are that file's existing fixtures; reuse them.)

- [ ] **Step 2: Run red**

Run: `pnpm test tests/unit/fila-de-temas.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

In `lib/dominio/interes.ts`:

```ts
/** «Más filtros» › Interés: the three levels, the unrated, and (3b) new territory. */
export const FILTROS_DE_INTERES = [...NIVELES_GUARDADOS, "nuevo"] as const
export type FiltroDeInteres = (typeof FILTROS_DE_INTERES)[number]
export const NOMBRE_DE_FILTRO: Record<FiltroDeInteres, string> = {
  ...NOMBRE_DE_NIVEL,
  sin: "Sin calificar",
  nuevo: "Territorio nuevo",
}
```

Make `contarInteres` count `nuevo` (give it an optional `nuevos: ReadonlySet<string> = new Set()` and count topics in it). In `fila-de-temas.ts`, `filtrarTemas(temas, filtros, niveles, nuevos: ReadonlySet<string> = new Set())`:

```ts
(!filtros.interes ||
  (filtros.interes === "nuevo" ? nuevos.has(tema.id) : (niveles.get(tema.id) ?? "sin") === filtros.interes)),
```

Run `pnpm type` and fix every caller the compiler lists (Record exhaustiveness).

- [ ] **Step 4: Run green**

Run: `pnpm test tests/unit/fila-de-temas.test.ts tests/unit/interes.test.ts && pnpm type`
Expected: pass.

- [ ] **Step 5: Commit**

```bash
git add lib/dominio/interes.ts lib/dominio/biblioteca/fila-de-temas.ts tests/unit/fila-de-temas.test.ts
git commit -m "Filter topics in new territory (3b)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: The guess line under the buttons

**Files:**
- Create: `app/(app)/biblioteca/temas/linea-de-adivinanza.tsx`
- Modify: `app/(app)/biblioteca/temas/calificar-interes.tsx` (new optional prop)
- Test: `tests/unit/calificar-interes.test.tsx` (add cases)

- [ ] **Step 1: Write the failing test**

```tsx
it("shows the guess under the buttons while she has not rated (3b)", () => {
  render(
    <AvisosDeInteres>
      <CalificarInteres
        temaId={ID}
        red="linkedin"
        calificacion={null}
        adivinanza={{ nivel: "alto", territorioNuevo: false, seguridad: 0.8, vecinos: ["Duelo", "Pareja"], motivo: "adivinado" }}
      />
    </AvisosDeInteres>,
  )
  expect(screen.getByText("Probablemente alto · se parece a Duelo y Pareja")).toBeInTheDocument()
})

it("marks new territory and hides the guess once she rates", async () => {
  const adivinanza = { nivel: null, territorioNuevo: true, seguridad: null, vecinos: [], motivo: "territorio_nuevo" } as const
  render(
    <AvisosDeInteres>
      <CalificarInteres temaId={ID} red="linkedin" calificacion={null} adivinanza={adivinanza} />
    </AvisosDeInteres>,
  )
  expect(screen.getByText("Territorio nuevo")).toBeInTheDocument()
  await userEvent.click(screen.getByRole("button", { name: "Alto" }))
  expect(screen.queryByText("Territorio nuevo")).not.toBeInTheDocument()
})
```

(Reuse the file's existing mock of `calificarTemaAccion` and `ID`.)

- [ ] **Step 2: Run red**

Run: `pnpm test tests/unit/calificar-interes.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement**

`linea-de-adivinanza.tsx` (server-safe, no hooks, so no `"use client"`):

```tsx
import { type Adivinanza, lineaDeAdivinanza, TERRITORIO_NUEVO } from "@/lib/dominio/interes-adivinado"
import type { Red } from "@/lib/dominio/pilares"

/** Change 3b: the guess (or «Territorio nuevo») under the interest buttons of an unrated topic. */
export function LineaDeAdivinanza({ adivinanza, red, completa = false }: { adivinanza: Adivinanza; red: Red; completa?: boolean }) {
  const linea = lineaDeAdivinanza(adivinanza, red, { completa })
  if (!linea) return null
  return (
    <p className="grid gap-1 text-meta text-apagado">
      {adivinanza.territorioNuevo ? (
        <span className="w-fit rounded-full border border-borde px-2 py-0.5 font-semibold text-texto">{TERRITORIO_NUEVO}</span>
      ) : null}
      <span>{linea}</span>
    </p>
  )
}
```

In `calificar-interes.tsx` add `adivinanza?: Adivinanza | null` and `adivinanzaCompleta?: boolean` to `Propiedades`, and render after the button group, only while the shown level is null:

```tsx
{mostrado.nivel === null && adivinanza ? (
  <LineaDeAdivinanza adivinanza={adivinanza} red={red} completa={adivinanzaCompleta} />
) : null}
```

(`mostrado` is the component's optimistic state; use the variable name the file uses.) Use only semantic tokens the project already has (`text-apagado`, `border-borde`, `text-texto`: check `app/globals.css` and use the existing names if they differ).

- [ ] **Step 4: Run green**

Run: `pnpm test tests/unit/calificar-interes.test.tsx && pnpm type && head -1 "app/(app)/biblioteca/temas/calificar-interes.tsx"`
Expected: pass; line 1 is `"use client"`.

- [ ] **Step 5: Commit**

```bash
git add "app/(app)/biblioteca/temas/linea-de-adivinanza.tsx" "app/(app)/biblioteca/temas/calificar-interes.tsx" tests/unit/calificar-interes.test.tsx
git commit -m "Show the guess under the interest buttons (3b)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: Temas, the panel, the table and the topic page show guesses

**Files:**
- Modify: `app/(app)/biblioteca/temas/page.tsx`, `tarjeta-de-tema.tsx`, `panel-de-tema.tsx`, `tabla-de-temas.tsx`, `mas-filtros-de-temas.tsx`, `[id]/interes-del-tema.tsx`, `[id]/page.tsx`
- Test: `tests/unit/pagina-temas.test.tsx`, `tests/unit/temas-piezas.test.tsx` (add cases)

- [ ] **Step 1: Write the failing tests**

In `tests/unit/temas-piezas.test.tsx`:

```tsx
it("the table shows an unrated topic's guess in muted text (3b)", () => {
  renderTabla({ adivinanzas: new Map([[TEMA.id, { linkedin: { nivel: "alto", territorioNuevo: false, seguridad: 0.8, vecinos: ["Duelo"], motivo: "adivinado" } }]]) })
  expect(screen.getByText("Probablemente Alto")).toBeInTheDocument()
})
```

In `tests/unit/pagina-temas.test.tsx` (it mocks the data readers; add mocks for `leerAdivinanzas` and `leerAciertos`):

```tsx
it("says how many topics she has rated while under 10, and the month's hits from 5 (3b)", async () => {
  vi.mocked(leerAciertos).mockResolvedValue({ aciertos: 4, total: 5 })
  render(await PaginaDeTemas({ searchParams: Promise.resolve({ red: "linkedin" }) }))
  expect(screen.getByText("Califica unos 10 temas de LinkedIn y empiezo a adivinar (llevas 0).")).toBeInTheDocument()
  expect(screen.getByText("Este mes acerté 4 de 5 en LinkedIn")).toBeInTheDocument()
})
```

(Use the file's existing names for the page import and helpers.)

- [ ] **Step 2: Run red**

Run: `pnpm test tests/unit/pagina-temas.test.tsx tests/unit/temas-piezas.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement**

`page.tsx`: read guesses and hits next to interest, with the same degrade as the Taller (a failure logs and shows the list without guesses):

```tsx
const [temas, interes, adivinanzas, aciertos] = await Promise.all([
  listarTemas(db, { red: filtros.red, pilar: filtros.pilar }),
  leerInteres(db, { red: filtros.red }),
  leerAdivinanzas(db, { red: filtros.red }).catch((error: unknown) => {
    console.error("No pude leer las adivinanzas de interés para Temas", error)
    return new Map<string, AdivinanzasDeTema>()
  }),
  leerAciertos(db, filtros.red, Date.now()).catch((error: unknown) => {
    console.error("No pude leer los aciertos del mes", error)
    return { aciertos: 0, total: 0 }
  }),
])
const adivinanzaDe = (temaId: string) => adivinanzas.get(temaId)?.[filtros.red] ?? null
const nuevos = new Set([...adivinanzas].flatMap(([id, porRed]) => (porRed[filtros.red]?.territorioNuevo ? [id] : [])))
const visibles = filtrarTemas(temas, filtros, niveles, nuevos)
const conteosDeInteres = contarInteres(temas, niveles, nuevos)
const pocos = lineaDePocosCalificados(filtros.red, niveles.size)
const lineaAciertos = lineaDeAciertos(filtros.red, aciertos)
```

Under `<NavDeBiblioteca …/>` render, when not null:

```tsx
{pocos ? <p className="text-meta text-apagado">{pocos}</p> : null}
{lineaAciertos ? <p className="text-meta text-apagado">{lineaAciertos}</p> : null}
```

Pass `adivinanza={adivinanzaDe(tema.id)}` to `TarjetaDeTema`, `adivinanzas` (the Map) to `TablaDeTemas`, and the elected topic's guess to the panel. Each forwards it to `CalificarInteres` (`adivinanzaCompleta` only in the panel). In `tabla-de-temas.tsx`, the «Interés» cell of an unrated row with a guess shows `Probablemente ${NOMBRE_DE_NIVEL[nivel]}` with `text-apagado`, in both the read-only text (768 and 1024) and above the buttons (1280). `niveles.size` counts every current rating, inherited ones included; the line is a nudge, so the small difference with the function's base is accepted (comment it).

Topic page: `[id]/page.tsx` reads `leerAdivinanzas(db, { tema: id })` (same `.catch`) and passes each network's guess to `interes-del-tema.tsx`, which renders `CalificarInteres` with `adivinanzaCompleta`.

`mas-filtros-de-temas.tsx`: the «Territorio nuevo» option comes from `FILTROS_DE_INTERES`; check it renders with its count.

- [ ] **Step 4: Run green**

Run: `pnpm test tests/unit/pagina-temas.test.tsx tests/unit/temas-piezas.test.tsx tests/unit/calificar-interes.test.tsx && pnpm type && pnpm lint`
Expected: pass.

- [ ] **Step 5: Commit**

```bash
git add "app/(app)/biblioteca/temas" tests/unit/pagina-temas.test.tsx tests/unit/temas-piezas.test.tsx
git commit -m "Show guesses, new territory and the month's hits in Temas (3b)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

(Stage only the files you changed under `app/(app)/biblioteca/temas`; check with `git status` first.)

---

### Task 11: Weekly questions: domain and data

**Files:**
- Create: `lib/dominio/biblioteca/preguntas-de-interes.ts`, `lib/datos/preguntas-de-interes.ts`
- Test: `tests/unit/preguntas-de-interes.test.ts`, `tests/integration/preguntas-de-interes-datos.test.ts`

- [ ] **Step 1: Write the failing tests**

Unit:

```ts
import { describe, expect, it } from "vitest"
import {
  lineaDePreguntas,
  pendientes,
  preguntaDe,
  progreso,
  RUTA_DE_PREGUNTAS,
  TEXTOS_DE_PREGUNTAS,
} from "@/lib/dominio/biblioteca/preguntas-de-interes"

const item = (estado: string, posicion = 1) => ({ posicion, temaId: "t", red: "linkedin" as const, estado, nombre: "Duelo" })

describe("preguntas de interés", () => {
  it("asks per topic and network", () => {
    expect(preguntaDe({ nombre: "Duelo", red: "linkedin" })).toBe("¿Te interesa Duelo en LinkedIn?")
  })
  it("counts pending and progress", () => {
    const items = [item("pendiente", 1), item("respondida", 2), item("no_esta", 3)].map((i) => ({ ...i, estado: i.estado as "pendiente" }))
    expect(pendientes(items)).toBe(1)
    expect(progreso(items)).toBe("2 de 3")
  })
  it("words Inicio and the page", () => {
    expect(RUTA_DE_PREGUNTAS).toBe("/biblioteca/temas/preguntas")
    expect(lineaDePreguntas(1)).toBe("Tengo 1 tema para preguntarte")
    expect(lineaDePreguntas(3)).toBe("Tengo 3 temas para preguntarte")
    expect(TEXTOS_DE_PREGUNTAS.listo).toBe("Listo por esta semana. Las próximas llegan el lunes.")
  })
})
```

Integration (reuse the Coni client helper from Task 5):

```ts
it("reads the batch with names and guesses, and counts pending for Inicio", async () => {
  // 10 rated near axis 0 and one unrated near them, as in preguntas-de-interes.test.ts
  const db = await clienteDeConi()
  const items = await leerPreguntasDeLaSemana(db)
  expect(items[0]).toMatchObject({ nombre: "Cerca", red: "linkedin", estado: "pendiente" })
  expect(items[0]?.adivinanza?.nivel).toBe("alto")
  expect(await contarPreguntasEnInicio(db)).toBe(1)
})
```

- [ ] **Step 2: Run red**

Run: `pnpm test tests/unit/preguntas-de-interes.test.ts && pnpm test:db tests/integration/preguntas-de-interes-datos.test.ts`
Expected: FAIL, modules missing.

- [ ] **Step 3: Implement**

`lib/dominio/biblioteca/preguntas-de-interes.ts`:

```ts
import type { Adivinanza } from "@/lib/dominio/interes-adivinado"
import { NOMBRE_DE_RED, type Red } from "@/lib/dominio/pilares"

export const RUTA_DE_PREGUNTAS = "/biblioteca/temas/preguntas"
export const ESTADOS_DE_PREGUNTA = ["pendiente", "respondida", "calificada", "no_esta"] as const
export type EstadoDePregunta = (typeof ESTADOS_DE_PREGUNTA)[number]

export interface PreguntaDeInteres {
  posicion: number
  temaId: string
  red: Red
  estado: EstadoDePregunta
  nombre: string
  adivinanza?: Adivinanza | null
}

export const TEXTOS_DE_PREGUNTAS = {
  titulo: "Preguntas de la semana",
  respondida: "Respondida",
  calificada: "Ya la calificaste",
  noEsta: "Ya no está",
  listo: "Listo por esta semana. Las próximas llegan el lunes.",
  vacio: "Esta semana no tengo nada que preguntarte.",
  error: "No pude cargar las preguntas. Vuelve a intentarlo en un rato.",
} as const

export const preguntaDe = (p: { nombre: string; red: Red }) => `¿Te interesa ${p.nombre} en ${NOMBRE_DE_RED[p.red]}?`
export const pendientes = (items: readonly PreguntaDeInteres[]) => items.filter((i) => i.estado === "pendiente").length
export const progreso = (items: readonly PreguntaDeInteres[]) =>
  `${items.length - pendientes(items)} de ${items.length}`
export const lineaDePreguntas = (n: number) =>
  n === 1 ? "Tengo 1 tema para preguntarte" : `Tengo ${n} temas para preguntarte`
```

`lib/datos/preguntas-de-interes.ts`:

```ts
import type { SupabaseClient } from "@supabase/supabase-js"
import { z } from "zod"
import { ESTADOS_DE_PREGUNTA, pendientes, type PreguntaDeInteres } from "@/lib/dominio/biblioteca/preguntas-de-interes"
import { REDES } from "@/lib/dominio/pilares"
import type { Database } from "@/lib/supabase/database.types"
import { leerAdivinanzas } from "./interes-adivinado"

type Db = SupabaseClient<Database>

const Fila = z.object({
  posicion: z.number().int(),
  tema_id: z.string(),
  red: z.enum(REDES),
  estado: z.enum(ESTADOS_DE_PREGUNTA),
})

/** Change 3b: the week's questions, in order. Coni's first read of the week builds the batch. */
export async function leerPreguntasDeLaSemana(db: Db): Promise<PreguntaDeInteres[]> {
  const { data, error } = await db.rpc("preguntas_de_la_semana")
  if (error) throw new Error(`No pude leer las preguntas de la semana: ${error.message}`, { cause: error })
  const filas = z.array(Fila).parse(data)
  if (filas.length === 0) return []
  const ids = [...new Set(filas.map((f) => f.tema_id))]
  const [{ data: temas, error: errorTemas }, adivinanzas] = await Promise.all([
    db.from("temas").select("id, nombre").in("id", ids),
    leerAdivinanzas(db),
  ])
  if (errorTemas) throw new Error(`No pude leer los temas de las preguntas: ${errorTemas.message}`, { cause: errorTemas })
  const nombres = new Map((temas ?? []).map((t) => [t.id, t.nombre]))
  return filas.map((f) => ({
    posicion: f.posicion,
    temaId: f.tema_id,
    red: f.red,
    estado: f.estado,
    nombre: nombres.get(f.tema_id) ?? "",
    adivinanza: adivinanzas.get(f.tema_id)?.[f.red] ?? null,
  }))
}

/** Inicio opens even when this read fails: logged, counts 0 (same as the label batch). */
export async function contarPreguntasEnInicio(db: Db): Promise<number> {
  try {
    return pendientes(await leerPreguntasDeLaSemana(db))
  } catch (error) {
    console.error("No pude contar las preguntas de interés para Inicio", error)
    return 0
  }
}
```

Check `REDES` in `lib/dominio/pilares.ts` is the `["instagram","linkedin"]` tuple; if `REDES` has more, use `z.enum(["instagram", "linkedin"])`.

- [ ] **Step 4: Run green**

Run: `pnpm test tests/unit/preguntas-de-interes.test.ts && pnpm test:db tests/integration/preguntas-de-interes-datos.test.ts && pnpm type`
Expected: pass.

- [ ] **Step 5: Commit**

```bash
git add lib/dominio/biblioteca/preguntas-de-interes.ts lib/datos/preguntas-de-interes.ts tests/unit/preguntas-de-interes.test.ts tests/integration/preguntas-de-interes-datos.test.ts
git commit -m "Read the week's interest questions (3b)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 12: Inicio reminder

**Files:**
- Modify: `lib/inicio/modelo.ts:355-412`, `app/(app)/page.tsx:56-72`
- Test: `tests/unit/inicio-modelo.test.ts` (or the file that tests `construirInicio`: `rg -l construirInicio tests/unit`)

- [ ] **Step 1: Write the failing test**

```ts
it("reminds the week's interest questions with a link to answer them (3b)", () => {
  const inicio = construirInicio({ ...entradaBase, preguntasDeInteres: 3 })
  expect(inicio.recordatorios).toContainEqual({
    titulo: "Tengo 3 temas para preguntarte",
    detalle: "Dime cuánto te interesan y aprendo a adivinar mejor.",
    accion: { etiqueta: "Responder", href: "/biblioteca/temas/preguntas" },
  })
})
```

- [ ] **Step 2: Run red** with `pnpm test <file>`. Expected: FAIL.

- [ ] **Step 3: Implement**

In `construirInicio`'s input add `/** Pending questions of the week's interest batch (spec 3b). */ preguntasDeInteres?: number`, default 0, and after the labels reminder:

```ts
...(preguntasDeInteres > 0
  ? [
      {
        titulo: lineaDePreguntas(preguntasDeInteres),
        detalle: "Dime cuánto te interesan y aprendo a adivinar mejor.",
        accion: { etiqueta: "Responder", href: RUTA_DE_PREGUNTAS },
      },
    ]
  : []),
```

In `app/(app)/page.tsx`, add `contarPreguntasEnInicio(db)` to the `Promise.all` (after `contarParaRevisarEnInicio`) and pass `preguntasDeInteres` to `construirInicio`.

- [ ] **Step 4: Run green**: `pnpm test <file> && pnpm type`.

- [ ] **Step 5: Commit**

```bash
git add lib/inicio/modelo.ts "app/(app)/page.tsx" <test file>
git commit -m "Remind the week's interest questions in Inicio (3b)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 13: The questions page

**Files:**
- Create: `app/(app)/biblioteca/temas/preguntas/page.tsx`, `app/(app)/biblioteca/temas/preguntas/tarjeta-de-pregunta.tsx`
- Test: `tests/unit/tarjeta-de-pregunta.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { TarjetaDePregunta } from "@/app/(app)/biblioteca/temas/preguntas/tarjeta-de-pregunta"
import { calificarTemaAccion } from "@/app/(app)/biblioteca/acciones"

vi.mock("@/app/(app)/biblioteca/acciones", () => ({ calificarTemaAccion: vi.fn().mockResolvedValue({ ok: true }) }))

const pregunta = {
  posicion: 1,
  temaId: "00000000-0000-4000-8000-000000000001",
  red: "linkedin" as const,
  estado: "pendiente" as const,
  nombre: "Duelo",
  adivinanza: { nivel: "alto" as const, territorioNuevo: false, seguridad: 0.7, vecinos: ["Pareja"], motivo: "adivinado" as const },
}

describe("TarjetaDePregunta", () => {
  it("asks, shows the guess and answers with origen preguntas", async () => {
    render(<TarjetaDePregunta pregunta={pregunta} />)
    expect(screen.getByRole("heading", { name: "¿Te interesa Duelo en LinkedIn?" })).toBeInTheDocument()
    expect(screen.getByText("Probablemente alto · se parece a Pareja")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Medio" }))
    expect(calificarTemaAccion).toHaveBeenCalledWith({ temaId: pregunta.temaId, red: "linkedin", nivel: "medio", origen: "preguntas" })
  })

  it("shows a done card's state without buttons", () => {
    render(<TarjetaDePregunta pregunta={{ ...pregunta, estado: "calificada" }} />)
    expect(screen.getByText("Ya la calificaste")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Alto" })).not.toBeInTheDocument()
  })
})
```

Check what `calificarTemaAccion` returns on success in `app/(app)/biblioteca/acciones.ts` (`Resultado`) and mock that shape.

- [ ] **Step 2: Run red**: `pnpm test tests/unit/tarjeta-de-pregunta.test.tsx`. Expected: FAIL.

- [ ] **Step 3: Implement**

`tarjeta-de-pregunta.tsx`:

```tsx
"use client"

import { useState, useTransition } from "react"
import { calificarTemaAccion } from "@/app/(app)/biblioteca/acciones"
import { Boton } from "@/components/ui/boton"
import {
  type PreguntaDeInteres,
  preguntaDe,
  TEXTOS_DE_PREGUNTAS,
} from "@/lib/dominio/biblioteca/preguntas-de-interes"
import { NIVELES_DE_INTERES, NO_PUDE_GUARDAR_LA_CALIFICACION, NOMBRE_DE_NIVEL } from "@/lib/dominio/interes"
import { LineaDeAdivinanza } from "../linea-de-adivinanza"

const HECHA = { respondida: TEXTOS_DE_PREGUNTAS.respondida, calificada: TEXTOS_DE_PREGUNTAS.calificada, no_esta: TEXTOS_DE_PREGUNTAS.noEsta }

/** Change 3b: one weekly question. Answering writes a normal rating with origen «preguntas». */
export function TarjetaDePregunta({ pregunta }: { pregunta: PreguntaDeInteres }) {
  const [respondida, setRespondida] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pendiente, empezar] = useTransition()
  const estado = respondida ? "respondida" : pregunta.estado
  const id = `pregunta-${pregunta.posicion}`

  const responder = (nivel: (typeof NIVELES_DE_INTERES)[number]) =>
    empezar(async () => {
      setError(null)
      try {
        const r = await calificarTemaAccion({ temaId: pregunta.temaId, red: pregunta.red, nivel, origen: "preguntas" })
        if (r.ok) setRespondida(true)
        else setError(r.error ?? NO_PUDE_GUARDAR_LA_CALIFICACION)
      } catch (e) {
        console.error("No pude responder la pregunta de interés", e)
        setError(NO_PUDE_GUARDAR_LA_CALIFICACION)
      }
    })

  return (
    <article aria-labelledby={id} className="grid gap-3 rounded-2xl bg-superficie p-4">
      <h2 id={id} className="text-cuerpo font-semibold">
        {preguntaDe(pregunta)}
      </h2>
      {estado === "pendiente" ? (
        <>
          {pregunta.adivinanza ? <LineaDeAdivinanza adivinanza={pregunta.adivinanza} red={pregunta.red} completa /> : null}
          <fieldset aria-labelledby={id} className="flex flex-wrap gap-2" disabled={pendiente}>
            {NIVELES_DE_INTERES.map((nivel) => (
              <Boton key={nivel} variante="secundario" tamano="chico" onClick={() => responder(nivel)}>
                {NOMBRE_DE_NIVEL[nivel]}
              </Boton>
            ))}
          </fieldset>
          {error ? (
            <p role="alert" className="text-meta text-error">
              {error}
            </p>
          ) : null}
        </>
      ) : (
        <p className="text-meta text-apagado">{HECHA[estado]}</p>
      )}
    </article>
  )
}
```

Use the project's real button component and its props (`rg -n "export function Boton|clasesDeBoton" components/ui`); the 3a `CalificarInteres` buttons are the reference for markup and tokens. Use the real `Resultado` shape (`ok`, error field) from `lib/acciones/resultado.ts`.

`page.tsx`:

```tsx
import { Volver } from "@/components/ui/volver"
import { leerAciertos } from "@/lib/datos/interes-adivinado"
import { leerPreguntasDeLaSemana } from "@/lib/datos/preguntas-de-interes"
import { pendientes, progreso, type PreguntaDeInteres, TEXTOS_DE_PREGUNTAS } from "@/lib/dominio/biblioteca/preguntas-de-interes"
import { lineaDeAciertos, SIN_ACIERTOS_AUN } from "@/lib/dominio/interes-adivinado"
import { REDES_DEL_INTERES } from "@/lib/dominio/interes"
import { exigirConi } from "@/lib/sesion/coni"
import { TarjetaDePregunta } from "./tarjeta-de-pregunta"

/** Spec 3b: up to 5 questions a week about her interest. Two columns from 1024 px, like the label batch. */
export default async function PreguntasDeInteres() {
  const { db } = await exigirConi()
  const ahora = Date.now()
  let items: PreguntaDeInteres[] | null = null
  try {
    items = await leerPreguntasDeLaSemana(db)
  } catch (error) {
    console.error("No pude cargar las preguntas de interés", error)
  }
  const aciertos = await Promise.all(
    REDES_DEL_INTERES.map((red) =>
      leerAciertos(db, red, ahora)
        .then((a) => lineaDeAciertos(red, a))
        .catch((error: unknown) => {
          console.error("No pude leer los aciertos del mes", error)
          return null
        }),
    ),
  )
  const lineas = aciertos.filter((x): x is string => x !== null)
  const aviso =
    items === null
      ? TEXTOS_DE_PREGUNTAS.error
      : items.length === 0
        ? TEXTOS_DE_PREGUNTAS.vacio
        : pendientes(items) === 0
          ? TEXTOS_DE_PREGUNTAS.listo
          : null
  return (
    <div className="grid gap-6">
      <Volver href="/">Inicio</Volver>
      <header className="grid gap-1.5">
        <h1 className="text-pantalla">{TEXTOS_DE_PREGUNTAS.titulo}</h1>
        {items && items.length > 0 ? <p className="text-meta text-apagado">{progreso(items)}</p> : null}
        {(lineas.length > 0 ? lineas : [SIN_ACIERTOS_AUN]).map((linea) => (
          <p key={linea} className="text-meta text-apagado">
            {linea}
          </p>
        ))}
      </header>
      {aviso ? <p className="text-cuerpo text-apagado">{aviso}</p> : null}
      {items && items.length > 0 ? (
        <ol className="grid gap-3 lg:grid-cols-2">
          {items.map((pregunta) => (
            <li key={`${pregunta.posicion}-${pregunta.estado}`}>
              <TarjetaDePregunta pregunta={pregunta} />
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  )
}
```

The `refrescar` inside `calificarTemaAccion` revalidates `/biblioteca` (layout), so the page redraws with the new states.

- [ ] **Step 4: Run green**

Run: `pnpm test tests/unit/tarjeta-de-pregunta.test.tsx && pnpm type && pnpm lint && head -1 "app/(app)/biblioteca/temas/preguntas/tarjeta-de-pregunta.tsx"`
Expected: pass; line 1 `"use client"`.

- [ ] **Step 5: Commit**

```bash
git add "app/(app)/biblioteca/temas/preguntas" tests/unit/tarjeta-de-pregunta.test.tsx
git commit -m "Add the weekly interest questions page (3b)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 14: End to end

**Files:**
- Create: `tests/e2e/biblioteca-preguntas.spec.ts`, `tests/e2e/biblioteca-adivinanza.escritorio.ts`
- Read first: `tests/e2e/biblioteca-interes.spec.ts` and `biblioteca-interes.escritorio.ts` (3a) for seeding, login and cleanup.

- [ ] **Step 1: Write the tests**

Phone (`--project=app`): seed 10 topics rated «alto» in LinkedIn near one axis plus one unrated near them («Cerca») and one far («Lejos»), all through the same SQL seeding the 3a spec uses; open `/`; expect «Tengo 2 temas para preguntarte»; click «Responder»; expect heading «¿Te interesa Cerca en LinkedIn?» and «Probablemente alto · se parece a …»; click «Alto»; expect «Respondida» on that card; answer the other; expect «Listo por esta semana. Las próximas llegan el lunes.». Clean the batch (`delete from public.lotes_de_preguntas`) and the topics after.

Desktop (`--project=escritorio`, 1280): same seed without the batch; open `/biblioteca/temas?red=linkedin&t=<Cerca id>`; in the side panel expect «Probablemente alto · se parece a …»; click «Alto»; expect the line gone and «Interés en LinkedIn: alto» announced; open `?interes=nuevo` and expect only «Lejos».

- [ ] **Step 2: Run them**

Run: `pnpm exec playwright test tests/e2e/biblioteca-preguntas.spec.ts --project=app && pnpm exec playwright test tests/e2e/biblioteca-adivinanza.escritorio.ts --project=escritorio`
Expected: pass. Also run 3a's: `pnpm exec playwright test tests/e2e/biblioteca-interes.spec.ts --project=app` and `tests/e2e/biblioteca-interes.escritorio.ts --project=escritorio`, and the visual biblioteca spec; update baselines only for Temas screens that now show the «llevas N» line, and list them in the PR.

- [ ] **Step 3: Commit**

```bash
git add tests/e2e/biblioteca-preguntas.spec.ts tests/e2e/biblioteca-adivinanza.escritorio.ts <updated baselines>
git commit -m "Cover the weekly questions and guesses end to end (3b)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 15: Final verification and rollout

- [ ] **Step 1: Whole suite**

Run, in order: `pnpm type`, `pnpm lint`, the `"use client"` check (`for f in $(rg -l '^"use client"' app components); do head -1 "$f" | grep -q '"use client"' || echo "$f"; done` prints nothing), `pnpm test`, and one at a time `pnpm test:db` on: `adivinar-interes`, `preguntas-de-interes`, `preguntas-de-interes-datos`, `interes-adivinado-datos`, `tema-calificaciones`, `interes`, `fusiones`, `taller-sugerencias-datos`, `taller-panel`, `taller-sugerencias`. Render `/biblioteca/temas?red=linkedin`, `/biblioteca/temas?interes=nuevo`, a topic page, `/biblioteca/temas/preguntas`, `/biblioteca/taller` and `/` with the local server and Coni's cookie: all 200. `rg -n '[–—]'` over every changed file prints nothing.

- [ ] **Step 2: Docs**

Amend the spec with anything that changed while building (for example `volatile` instead of `stable`). Add the 3b section to `docs/TRASPASO.md` in a docs PR after the merge (migrations up to `20261218000200`).

- [ ] **Step 3: Rollout** (pre-authorized only if: issue #25 on the board, CI green and re-checked right before merge, review done, dry-run shows only the three migrations)

1. `supabase db push --linked --dry-run`: only `20261218000100`, `20261218000150` and `20261218000200`.
2. `supabase db push --linked --yes`.
3. Read-only check on prod: `select count(*) from public.tema_interes_adivinado;` runs; `select territorio_nuevo from public.calibraciones_de_parecido where vigente;` is 0.75; `calificar_tema` has 4 args.
4. Merge with `--squash --match-head-commit`.
5. Confirm Vercel has a production deployment for the merge commit (`gh api "repos/WAV-WaAreVision/estudio-coni/commits/<sha>/statuses"`). If none, ask Federico before deploying by hand.
6. No Trigger deploy.
