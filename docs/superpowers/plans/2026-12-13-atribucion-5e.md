# Change 5e: attribute the symposium claims Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the 189 claims of the 6 AI4MH symposium materials their minute, voice and author, without reprocessing and
without deleting anything, through three manual Trigger tasks (`probar-atribucion`, `aplicar-atribucion`,
`revertir-atribucion`).

**Architecture:** `probar` reuses 5c's paid steps (Gemini transcription, Claude voice proposal) per material, keeps the
transcript and the proposed voices in the store, matches every claim's `cita` against the transcript with pure code and
records one row per claim in a new table `atribuciones` (with the claim's original voice, author and location).
`aplicar` saves the voices and, per claim, writes what a pure decision function returns. `revertir` restores the
original values from the table. Spec: `docs/superpowers/specs/2026-12-13-atribucion-5e-design.md`.

**Tech Stack:** TypeScript strict, Vitest (unit `pnpm test:run`, DB `pnpm test:db <file>` one file at a time), Supabase
Postgres (security definer functions), Trigger.dev v4 `schemaTask`, Biome (`pnpm exec biome check --write`, never
`--unsafe`).

**Rules for whoever runs this plan:** worktree `/Users/fede/Projects/estudio-coni/.worktrees/atribucion-5e`, branch
`feat/atribucion-5e`. Stage files by name. Never read `.env*`. Never run `supabase db reset`. No paid run and no prod
write without Federico's explicit OK. Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

---

## File structure

| File | Responsibility |
|---|---|
| `lib/atribucion/calce.ts` (new) | Pure: normalize text, turn transcript parts into timed words, match a cita (LCS ratio), classify |
| `lib/atribucion/decidir.ts` (new) | Pure: from a match and its voice, what to write on the claim |
| `lib/atribucion/informe.ts` (new) | Pure: report summary per voice and the 20 deterministic samples |
| `lib/atribucion/tareas.ts` (new) | `probarAtribucion`, `aplicarAtribucion`, `revertirAtribucion` against deps |
| `lib/ingesta/voces.ts` (modify) | Split `proponerVocesDelMaterial` (pays, does not save) out of `vocesDelMaterial`; export `guardarVoces` |
| `supabase/migrations/20261213000100_atribuciones.sql` (new) | Table `atribuciones`, functions `registrar_atribucion`, `aplicar_atribucion`, `revertir_atribucion` |
| `lib/supabase/database.types.ts` (regenerate) | Types for the new table and functions |
| `trigger/atribuir-simposio.ts` (new) | The three tasks |
| `lib/produccion/deps-reales.ts` (modify) | `depsAtribucion(corrida)` |
| `scripts/staging/simposio-a-staging.sql` (new, generated) | One symposium material and its claims copied to staging |
| `tests/unit/atribucion-calce.test.ts`, `tests/unit/atribucion-decidir.test.ts`, `tests/unit/atribucion-informe.test.ts`, `tests/unit/atribuir-simposio-task.test.ts` (new) | Unit |
| `tests/integration/atribucion-sql.test.ts`, `tests/integration/atribucion-tareas.test.ts` (new) | DB |
| `docs/TRASPASO.md` (modify) | Runbook rows |

---

### Task 1: Normalize text and turn parts into timed words

**Files:**
- Create: `lib/atribucion/calce.ts`
- Test: `tests/unit/atribucion-calce.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest"
import { normalizar, palabrasDe } from "@/lib/atribucion/calce"

describe("normalizar", () => {
  it("drops fillers, punctuation and accents and lowercases", () => {
    expect(normalizar("Uh, what LLMs have brought (um) is Émotion!")).toEqual([
      "what", "llms", "have", "brought", "is", "emotion",
    ])
  })

  it("collapses a word or a pair said twice in a row, as auto-captions repeat them", () => {
    expect(normalizar("we do see a high a high association from what the the scales")).toEqual([
      "we", "do", "see", "a", "high", "association", "from", "what", "the", "scales",
    ])
  })

  it("drops uh-huh written with a hyphen", () => {
    expect(normalizar("uh-huh right")).toEqual(["right"])
  })
})

describe("palabrasDe", () => {
  it("gives every word its part's start, end and speaker, and skips parts without a minute", () => {
    expect(
      palabrasDe([
        { texto: "Hello there.", ubicacion: { segundo: 10, hasta: 12, hablante: "speaker_1", pista: "voz" } },
        { texto: "No minute.", ubicacion: { pagina: null } },
        { texto: "Bye", ubicacion: { segundo: 20, pista: "voz" } },
      ]),
    ).toEqual([
      { palabra: "hello", segundo: 10, hasta: 12, hablante: "speaker_1" },
      { palabra: "there", segundo: 10, hasta: 12, hablante: "speaker_1" },
      { palabra: "bye", segundo: 20, hasta: 20, hablante: null },
    ])
  })
})
```

- [ ] **Step 2: Run it and see it fail**

Run: `pnpm test:run tests/unit/atribucion-calce.test.ts`
Expected: FAIL, cannot resolve `@/lib/atribucion/calce`.

- [ ] **Step 3: Write the minimal implementation**

```ts
import type { Parte } from "@/lib/ingesta/partes"

/** Fillers the auto-caption keeps and Gemini drops (or the other way round): they never count for a match. */
const MULETILLAS = new Set(["uh", "um", "uhhuh", "mm", "er", "ah"])

export interface Palabra {
  palabra: string
  segundo: number
  hasta: number
  hablante: string | null
}

/** «a high a high» → «a high»: YouTube's captions repeat stutters that Gemini cleans, and vice versa. */
function sinRepeticiones(palabras: readonly string[]): string[] {
  const r: string[] = []
  for (const p of palabras) {
    r.push(p)
    const n = r.length
    if (n >= 2 && r[n - 1] === r[n - 2]) r.pop()
    else if (n >= 4 && r[n - 1] === r[n - 3] && r[n - 2] === r[n - 4]) r.splice(n - 2, 2)
  }
  return r
}

export function normalizar(texto: string): string[] {
  const palabras = texto
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .split(/\s+/)
    .filter((p) => p !== "" && !MULETILLAS.has(p))
  return sinRepeticiones(palabras)
}

export function palabrasDe(partes: readonly Parte[]): Palabra[] {
  return partes.flatMap((parte) => {
    const u = parte.ubicacion
    if (!("segundo" in u) || u.pista !== "voz") return []
    const hablante = u.hablante ?? null
    const hasta = u.hasta ?? u.segundo
    return normalizar(parte.texto).map((palabra) => ({ palabra, segundo: u.segundo, hasta, hablante }))
  })
}
```

- [ ] **Step 4: Run it and see it pass**

Run: `pnpm test:run tests/unit/atribucion-calce.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add lib/atribucion/calce.ts tests/unit/atribucion-calce.test.ts
git commit -m "Normalize citas and transcripts into timed words for change 5e

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Match a cita and classify it

**Files:**
- Modify: `lib/atribucion/calce.ts`
- Test: `tests/unit/atribucion-calce.test.ts`

- [ ] **Step 1: Write the failing test** (append to the file)

```ts
import { calzar, type Palabra } from "@/lib/atribucion/calce"

const tramo = (texto: string, segundo: number, hablante: string) => ({
  texto,
  ubicacion: { segundo, hasta: segundo + 9, hablante, pista: "voz" as const },
})

const TRANSCRIPCION: Palabra[] = palabrasDe([
  tramo("Welcome everyone to the symposium on AI for mental health.", 0, "speaker_0"),
  tramo("What LLMs have brought is a way to understand the language", 100, "speaker_1"),
  tramo("and to quantify the language in a way that was not possible before.", 110, "speaker_1"),
  tramo("First, we want the model to be able to recognize risk in the moment and over time.", 300, "speaker_2"),
  tramo("Thank you, we have a question from the audience.", 400, "speaker_0"),
])

describe("calzar", () => {
  it("keeps a cita that lost a stretch of words as doubtful, with its speaker", () => {
    const c = calzar(
      "what LLM have brought is a way to understand the language to systematically turn the language uh to quantify the language in a way that",
      TRANSCRIPCION,
    )
    expect(c.clase).toBe("dudoso")
    expect(c.etiqueta).toBe("speaker_1")
  })

  it("is safe when nearly every word is there, in order, from one speaker", () => {
    const c = calzar("First, we want the model to be able to recognize risk both in the moment and over time.", TRANSCRIPCION)
    expect(c).toMatchObject({ clase: "seguro", etiqueta: "speaker_2", segundo: 300, hasta: 309 })
    expect(c.puntaje).toBeGreaterThanOrEqual(0.8)
  })

  it("has no match when the words are not in the transcript", () => {
    expect(calzar("Infinite scroll, autoplay and algorithmic feeds harm developing minds.", TRANSCRIPCION).clase).toBe(
      "sin_calce",
    )
  })

  it("is doubtful when the same words appear twice far apart, from different speakers", () => {
    const repetida = palabrasDe([
      tramo("we want the model to recognize risk over time", 0, "speaker_1"),
      tramo("something else entirely said in between by someone", 50, "speaker_0"),
      tramo("we want the model to recognize risk over time", 100, "speaker_2"),
    ])
    expect(calzar("we want the model to recognize risk over time", repetida).clase).toBe("dudoso")
  })

  it("is doubtful when the match spans two speakers without a clear majority", () => {
    const partida = palabrasDe([tramo("we want the model", 0, "speaker_1"), tramo("to recognize risk over time", 5, "speaker_2")])
    expect(calzar("we want the model to recognize risk over time", partida).clase).toBe("dudoso")
  })
})
```

Note on the first case: the cita has 24 normalized words and the transcript holds 18 of them in order (`llm` vs `llms`,
and `systematically turn the language to` are missing), so the ratio is 0.75: doubtful, never applied. That is the
intended strictness. Merge the new `import` into the file's top import lines.

- [ ] **Step 2: Run it and see it fail**

Run: `pnpm test:run tests/unit/atribucion-calce.test.ts`
Expected: FAIL, `calzar` is not exported.

- [ ] **Step 3: Write the implementation** (append to `lib/atribucion/calce.ts`)

```ts
export const UMBRAL_SEGURO = 0.8
export const UMBRAL_DUDOSO = 0.5
/** The best place must beat any other place by this much, or the cita could be either. */
export const MARGEN_MINIMO = 0.15
/** Share of the matched words one speaker must hold. */
export const MAYORIA_DE_HABLANTE = 0.8
/** A window is the cita's length plus this share, for words Gemini heard that the caption lost. */
const HOLGURA = 0.3

export type Clase = "seguro" | "dudoso" | "sin_calce"

export interface Calce {
  clase: Clase
  puntaje: number
  segundoPuntaje: number
  etiqueta: string | null
  segundo: number | null
  hasta: number | null
}

const SIN_CALCE: Calce = { clase: "sin_calce", puntaje: 0, segundoPuntaje: 0, etiqueta: null, segundo: null, hasta: null }

const trigrama = (p: readonly string[], i: number) => `${p[i]} ${p[i + 1]} ${p[i + 2]}`

/** Indices of `ventana` that belong to a longest common subsequence with `cita`. */
function alineados(cita: readonly string[], ventana: readonly string[]): number[] {
  const n = cita.length
  const m = ventana.length
  const t: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      t[i][j] = cita[i] === ventana[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1])
  const r: number[] = []
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (cita[i] === ventana[j]) {
      r.push(j)
      i++
      j++
    } else if (t[i + 1][j] >= t[i][j + 1]) i++
    else j++
  }
  return r
}

/** Window starts worth scoring: where a trigram of the cita appears, shifted back to where the cita would start. */
function comienzos(cita: readonly string[], palabras: readonly Palabra[], largo: number): number[] {
  if (cita.length < 3) return palabras.map((_, i) => i).filter((i) => palabras[i].palabra === cita[0])
  const enCita = new Map<string, number[]>()
  for (let k = 0; k + 2 < cita.length; k++) enCita.set(trigrama(cita, k), [...(enCita.get(trigrama(cita, k)) ?? []), k])
  const texto = palabras.map((p) => p.palabra)
  const votos = new Map<number, number>()
  const atras = Math.floor((largo - cita.length) / 2)
  for (let i = 0; i + 2 < texto.length; i++)
    for (const k of enCita.get(trigrama(texto, i)) ?? []) {
      const inicio = Math.max(0, i - k - atras)
      votos.set(inicio, (votos.get(inicio) ?? 0) + 1)
    }
  const minimo = cita.length >= 6 ? 2 : 1
  return [...votos].filter(([, v]) => v >= minimo).map(([i]) => i)
}

export function calzar(textoDeCita: string, palabras: readonly Palabra[]): Calce {
  const cita = normalizar(textoDeCita)
  if (cita.length === 0) return SIN_CALCE
  const largo = Math.ceil(cita.length * (1 + HOLGURA))
  const puntuados = comienzos(cita, palabras, largo).map((inicio) => {
    const ventana = palabras.slice(inicio, inicio + largo)
    const indices = alineados(
      cita,
      ventana.map((p) => p.palabra),
    ).map((j) => inicio + j)
    return { inicio, indices, puntaje: indices.length / cita.length }
  })
  if (puntuados.length === 0) return SIN_CALCE
  puntuados.sort((a, b) => b.puntaje - a.puntaje || a.inicio - b.inicio)
  const mejor = puntuados[0]
  const otro = puntuados.find((p) => Math.abs(p.inicio - mejor.inicio) >= largo)
  const segundoPuntaje = otro?.puntaje ?? 0
  const primero = palabras[mejor.indices[0]]
  const ultimo = palabras[mejor.indices[mejor.indices.length - 1]]
  const porHablante = new Map<string | null, number>()
  for (const i of mejor.indices) porHablante.set(palabras[i].hablante, (porHablante.get(palabras[i].hablante) ?? 0) + 1)
  const [etiqueta, cuantas] = [...porHablante].sort((a, b) => b[1] - a[1])[0]
  const unaVoz = etiqueta !== null && cuantas / mejor.indices.length >= MAYORIA_DE_HABLANTE
  const redondo = (x: number) => Number(x.toFixed(3))
  const base = {
    puntaje: redondo(mejor.puntaje),
    segundoPuntaje: redondo(segundoPuntaje),
    etiqueta,
    segundo: primero.segundo,
    hasta: ultimo.hasta,
  }
  if (mejor.puntaje >= UMBRAL_SEGURO && mejor.puntaje - segundoPuntaje >= MARGEN_MINIMO && unaVoz)
    return { clase: "seguro", ...base }
  if (mejor.puntaje >= UMBRAL_DUDOSO) return { clase: "dudoso", ...base }
  return SIN_CALCE
}
```

- [ ] **Step 4: Run it and see it pass**

Run: `pnpm test:run tests/unit/atribucion-calce.test.ts`
Expected: PASS (9 tests). If the first `calzar` case lands on `seguro`, recount: the expected class follows from the
note above; fix the code, not the expectation.

- [ ] **Step 5: Commit**

```bash
git add lib/atribucion/calce.ts tests/unit/atribucion-calce.test.ts
git commit -m "Match a claim's quote against the transcript and classify it for change 5e

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Decide what a match writes on its claim

**Files:**
- Create: `lib/atribucion/decidir.ts`
- Test: `tests/unit/atribucion-decidir.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest"
import type { Calce } from "@/lib/atribucion/calce"
import { decidir } from "@/lib/atribucion/decidir"

const SEGURO: Calce = { clase: "seguro", puntaje: 0.93, segundoPuntaje: 0.2, etiqueta: "speaker_1", segundo: 100, hasta: 119 }
const UBICACION = { segundo: 100, hasta: 119, hablante: "speaker_1", pista: "voz" }

describe("decidir", () => {
  it("writes voice, author and minute for a safe match on a confirmed person", () => {
    expect(decidir(SEGURO, { id: "v1", autorId: "a1", rol: "expositor", deConi: false })).toEqual({
      tipo: "autor",
      ubicacion: UBICACION,
      vozId: "v1",
      autorId: "a1",
    })
  })

  it("writes only the minute when the voice waits for Coni, so the claim keeps its author", () => {
    expect(decidir(SEGURO, { id: "v1", autorId: null, rol: "moderador", deConi: false })).toEqual({
      tipo: "minuto",
      ubicacion: UBICACION,
    })
  })

  it("writes only the minute for the audience, even confirmed", () => {
    expect(decidir(SEGURO, { id: "v1", autorId: null, rol: "publico", deConi: true })).toEqual({
      tipo: "minuto",
      ubicacion: UBICACION,
    })
  })

  it("writes only the minute when the material has no voices", () => {
    expect(decidir(SEGURO, null)).toEqual({ tipo: "minuto", ubicacion: UBICACION })
  })

  it("writes nothing for a doubtful match or none", () => {
    expect(decidir({ ...SEGURO, clase: "dudoso" }, null)).toEqual({ tipo: "nada" })
    expect(decidir({ ...SEGURO, clase: "sin_calce" }, null)).toEqual({ tipo: "nada" })
  })
})
```

- [ ] **Step 2: Run it and see it fail**

Run: `pnpm test:run tests/unit/atribucion-decidir.test.ts`
Expected: FAIL, cannot resolve `@/lib/atribucion/decidir`.

- [ ] **Step 3: Write the implementation**

```ts
import type { Calce } from "@/lib/atribucion/calce"
import type { VozDelMaterial } from "@/lib/ingesta/voces"

export type UbicacionDeVoz = { segundo: number; hasta: number; hablante: string; pista: "voz" }

export type Decision =
  | { tipo: "nada" }
  | { tipo: "minuto"; ubicacion: UbicacionDeVoz }
  | { tipo: "autor"; ubicacion: UbicacionDeVoz; vozId: string; autorId: string }

/**
 * Spec 5e, «The rule that keeps authors»: a claim only takes a voice whose person Coni has (a confirmed author, not the
 * audience). Any other voice would hand the claim's author to contar_afirmaciones_de_voces, which empties it.
 */
export function decidir(calce: Calce, voz: VozDelMaterial | null): Decision {
  if (calce.clase !== "seguro" || calce.etiqueta === null || calce.segundo === null || calce.hasta === null)
    return { tipo: "nada" }
  const ubicacion: UbicacionDeVoz = { segundo: calce.segundo, hasta: calce.hasta, hablante: calce.etiqueta, pista: "voz" }
  if (voz && voz.autorId !== null && voz.rol !== "publico")
    return { tipo: "autor", ubicacion, vozId: voz.id, autorId: voz.autorId }
  return { tipo: "minuto", ubicacion }
}
```

- [ ] **Step 4: Run it and see it pass**

Run: `pnpm test:run tests/unit/atribucion-decidir.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add lib/atribucion/decidir.ts tests/unit/atribucion-decidir.test.ts
git commit -m "Decide what a safe match writes on its claim for change 5e

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Propose voices without saving them

**Files:**
- Modify: `lib/ingesta/voces.ts` (the body of `vocesDelMaterial`, lines ~123-196, and `guardarVoces`)
- Test: `tests/integration/procesar-voces.test.ts` (existing, must stay green), `tests/integration/atribucion-tareas.test.ts` covers the new export in Task 7

- [ ] **Step 1: Run the existing voices tests to have a baseline**

Run: `pnpm test:db tests/integration/procesar-voces.test.ts`
Expected: PASS.

- [ ] **Step 2: Refactor**

In `lib/ingesta/voces.ts`:

1. Add, after `VocesDelMaterial`:

```ts
/** A voice Claude proposed and the rules settled, before guardar_voces writes it (change 5e keeps it in the store). */
export type VozPropuesta = VozAsignada & { origenDelNombre: OrigenDelNombre | null; primerSegundo: number | null }
```

2. Move everything in `vocesDelMaterial` after the `tieneVoces` check into a new exported function, and make
   `vocesDelMaterial` call it:

```ts
/**
 * The paid half of the voice step: Claude's proposal (kept in the store with its fingerprint, so a retry does not pay
 * again) settled by the rules. Writes nothing in the base. Null when the material has fewer than two speakers.
 */
export async function proponerVocesDelMaterial(
  ctx: Contexto,
  partes: readonly Parte[],
  pistas: readonly PistaDeHablante[] = [],
): Promise<Limite | { limite: false; voces: VozPropuesta[] | null }> {
  if (!tieneVoces(partes)) return { limite: false, voces: null }
  const { deps, material } = ctx
  // (the existing body from `const datos = await contextoDeVoces(ctx)` down to `const conOrigen = …`, unchanged)
  return { limite: false, voces: conOrigen }
}

export async function vocesDelMaterial(
  ctx: Contexto,
  partes: readonly Parte[],
  /** Change 5c: names and hints Gemini gave each speaker. */
  pistas: readonly PistaDeHablante[] = [],
): Promise<Limite | { limite: false; voces: VocesDelMaterial | null }> {
  const { deps, material } = ctx
  if (!tieneVoces(partes)) {
    // A reprocess that hears one speaker now: the old voices go, and every claim takes the material's author.
    const { error } = await deps.db.from("voces").delete().eq("material_id", material.id)
    if (error) throw falloDeBase("No pude borrar las voces anteriores del material", error)
    return { limite: false, voces: null }
  }
  const propuestas = await proponerVocesDelMaterial(ctx, partes, pistas)
  if (propuestas.limite) return LIMITE
  return { limite: false, voces: propuestas.voces && (await guardarVoces(deps.db, material.id, propuestas.voces)) }
}
```

3. Export `guardarVoces` and type its parameter as `readonly VozPropuesta[]`:

```ts
export async function guardarVoces(db: Db, materialId: string, asignadas: readonly VozPropuesta[]): Promise<VocesDelMaterial> {
```

The comment above the old `vocesDelMaterial` («Step before the claims…») moves to `vocesDelMaterial` unchanged.

- [ ] **Step 3: Run type check and the voices tests**

Run: `pnpm exec tsc --noEmit && pnpm test:db tests/integration/procesar-voces.test.ts`
Expected: no type errors; PASS (same count as Step 1).

- [ ] **Step 4: Run the Gemini integration test too** (it goes through the same step)

Run: `pnpm test:db tests/integration/procesar-gemini.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
pnpm exec biome check --write lib/ingesta/voces.ts
git add lib/ingesta/voces.ts
git commit -m "Split proposing a material's voices from saving them

Change 5e proposes the symposium voices in its test run and saves them
only when the attribution is applied.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Table and functions in the base

**Files:**
- Create: `supabase/migrations/20261213000100_atribuciones.sql`
- Modify: `lib/supabase/database.types.ts` (regenerated)
- Test: `tests/integration/atribucion-sql.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { randomUUID } from "node:crypto"
import type pg from "pg"
import { afterAll, describe, expect, it } from "vitest"
import { CONI, como, comoConi, comoPostgres, comoServicio, fallaCon, pool } from "./db"

afterAll(() => pool.end())

const REGISTRAR = "select public.registrar_atribucion($1::uuid, $2::jsonb)"
const APLICAR = "select public.aplicar_atribucion($1::uuid, $2::jsonb) as aplicadas"
const REVERTIR = "select revertidas, voces, autores from public.revertir_atribucion($1::uuid[])"

async function uno(c: pg.PoolClient, sql: string, params: unknown[] = []): Promise<string> {
  const { rows } = await c.query<{ id: string }>(sql, params)
  const id = rows[0]?.id
  if (!id) throw new Error(`No se creó: ${sql.slice(0, 60)}`)
  return id
}

interface Escena {
  cuenta: string
  persona: string
  material: string
  voz: string
  a: string
  b: string
}

/** A symposium-like material: account author, two claims without minute, one confirmed voice of a new person. */
async function sembrar(c: pg.PoolClient): Promise<Escena> {
  const s = randomUUID().slice(0, 8)
  const cuenta = await uno(c, "insert into public.autores (nombre, tipo) values ($1, 'cuenta') returning id", [`Cuenta 5e ${s}`])
  const persona = await uno(c, "insert into public.autores (nombre, tipo) values ($1, 'persona') returning id", [`Persona 5e ${s}`])
  const material = await uno(
    c,
    `insert into public.materiales (titulo, tipo, autor_id, rol, texto_pegado, declaracion_sin_pacientes_en, subido_por, estado)
     values ($1, 'link', $2, 'referente', 'texto', now(), $3, 'listo') returning id`,
    [`Simposio 5e ${s}`, cuenta, CONI],
  )
  const afirmacion = (texto: string) =>
    uno(
      c,
      `insert into public.afirmaciones (material_id, autor_id, tramo, ubicacion, texto, cita, tipo, evidencia, publico, dolor, emocion)
       values ($1, $2, 0, '{"pagina":null}'::jsonb, $3, 'cita', 'dato', 'estudio', 'líderes', 'sobrecarga', 'alivio') returning id`,
      [material, cuenta, texto],
    )
  const a = await afirmacion("Primera")
  const b = await afirmacion("Segunda")
  const voz = await uno(
    c,
    `insert into public.voces (material_id, etiqueta, orden, rol, nombre_propuesto, certeza, autor_id, estado, confirmada_en)
     values ($1, 'speaker_1', 1, 'expositor', $2, 'alta', $3, 'confirmada', now()) returning id`,
    [material, `Persona 5e ${s}`, persona],
  )
  return { cuenta, persona, material, voz, a, b }
}

const fila = (afirmacion: string, clase: string) => ({
  afirmacion_id: afirmacion,
  clase,
  puntaje: 0.9,
  segundo_puntaje: 0.1,
  etiqueta: "speaker_1",
  segundo: 100,
  hasta: 110,
})

const UBICACION = { segundo: 100, hasta: 110, hablante: "speaker_1", pista: "voz" }

const leer = (c: pg.PoolClient, id: string) =>
  c
    .query<{ autor_id: string; voz_id: string | null; ubicacion: unknown }>(
      "select autor_id, voz_id, ubicacion from public.afirmaciones where id = $1",
      [id],
    )
    .then((r) => r.rows[0])

describe("atribuciones", () => {
  it("records each claim's original voice, author and location once, even if the test run repeats", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      await c.query(REGISTRAR, [e.material, JSON.stringify([fila(e.a, "dudoso")])])
      await c.query("update public.afirmaciones set autor_id = $1 where id = $2", [e.persona, e.a])
      await c.query(REGISTRAR, [e.material, JSON.stringify([fila(e.a, "seguro")])])
      const { rows } = await c.query(
        "select clase, autor_anterior, ubicacion_anterior from public.atribuciones where afirmacion_id = $1",
        [e.a],
      )
      expect(rows).toEqual([{ clase: "seguro", autor_anterior: e.cuenta, ubicacion_anterior: { pagina: null } }])
    })
  })

  it("applies author, voice and minute, or only the minute, and the round trip restores the claims", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      await c.query(REGISTRAR, [e.material, JSON.stringify([fila(e.a, "seguro"), fila(e.b, "seguro")])])
      const antes = [await leer(c, e.a), await leer(c, e.b)]
      const decisiones = [
        { afirmacion_id: e.a, ubicacion: UBICACION, voz_id: e.voz, autor_id: e.persona },
        { afirmacion_id: e.b, ubicacion: UBICACION, voz_id: null, autor_id: null },
      ]
      const { rows } = await c.query(APLICAR, [e.material, JSON.stringify(decisiones)])
      expect(rows[0].aplicadas).toBe(2)
      expect(await leer(c, e.a)).toEqual({ autor_id: e.persona, voz_id: e.voz, ubicacion: UBICACION })
      expect(await leer(c, e.b)).toEqual({ autor_id: e.cuenta, voz_id: null, ubicacion: UBICACION })
      const r = await c.query(REVERTIR, [[e.material]])
      expect(r.rows[0]).toEqual({ revertidas: 2, voces: 1, autores: 1 })
      expect([await leer(c, e.a), await leer(c, e.b)]).toEqual(antes)
      const quedan = await c.query("select count(*)::int as n from public.atribuciones where material_id = $1", [e.material])
      expect(quedan.rows[0].n).toBe(0)
    })
  })

  it("a second apply after nothing changed touches no claim", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      await c.query(REGISTRAR, [e.material, JSON.stringify([fila(e.a, "seguro")])])
      const d = JSON.stringify([{ afirmacion_id: e.a, ubicacion: UBICACION, voz_id: e.voz, autor_id: e.persona }])
      await c.query(APLICAR, [e.material, d])
      const { rows } = await c.query(APLICAR, [e.material, d])
      expect(rows[0].aplicadas).toBe(0)
    })
  })

  it("never touches a claim of another material", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      const otra = await sembrar(c)
      await c.query(REGISTRAR, [e.material, JSON.stringify([fila(e.a, "seguro")])])
      const d = JSON.stringify([{ afirmacion_id: otra.a, ubicacion: UBICACION, voz_id: null, autor_id: null }])
      const { rows } = await c.query(APLICAR, [e.material, d])
      expect(rows[0].aplicadas).toBe(0)
      expect((await leer(c, otra.a)).ubicacion).toEqual({ pagina: null })
    })
  })

  it("is closed to Coni: only the service runs the functions, only maintainers read the table", async () => {
    await como(comoConi, async (c) => {
      const error = await fallaCon(c, REVERTIR, [[randomUUID()]])
      expect(error.code).toBe("42501")
      const { rows } = await c.query("select count(*)::int as n from public.atribuciones")
      expect(rows[0].n).toBe(0)
    })
    await como(comoServicio, async (c) => {
      const { rows } = await c.query(REVERTIR, [[randomUUID()]])
      expect(rows[0]).toEqual({ revertidas: 0, voces: 0, autores: 0 })
    })
  })
})
```

Before writing it, open `tests/integration/db.ts` and confirm `como` rolls the transaction back at the end (it does for
`traducir-etiquetas-sql.test.ts`); if it commits, add the same cleanup that file uses.

- [ ] **Step 2: Run it and see it fail**

Run: `pnpm test:db tests/integration/atribucion-sql.test.ts`
Expected: FAIL, `function public.registrar_atribucion(uuid, jsonb) does not exist`.

- [ ] **Step 3: Write the migration**

```sql
-- Change 5e: the symposium claims take minute, voice and author from a Gemini transcript without being reprocessed.
-- One row per claim: what the match found, and what the claim had before, so it can be put back exactly.
create table public.atribuciones (
  afirmacion_id uuid primary key references public.afirmaciones (id) on delete cascade,
  material_id uuid not null references public.materiales (id) on delete cascade,
  clase text not null check (clase in ('seguro', 'dudoso', 'sin_calce')),
  puntaje numeric(4, 3) not null,
  segundo_puntaje numeric(4, 3) not null,
  etiqueta text,
  segundo integer,
  hasta integer,
  voz_anterior uuid,
  autor_anterior uuid,
  ubicacion_anterior jsonb not null,
  aplicada_en timestamptz,
  creada_en timestamptz not null default now()
);
create index atribuciones_material on public.atribuciones (material_id);

alter table public.atribuciones enable row level security;
revoke all on public.atribuciones from anon, authenticated;
grant select on public.atribuciones to authenticated;
create policy "wav lee atribuciones" on public.atribuciones for select to authenticated using (public.es_mantenedor());

-- The test run: the match may change between runs, what the claim had before is taken only the first time.
create function public.registrar_atribucion(p_material uuid, p_filas jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.atribuciones as a
    (afirmacion_id, material_id, clase, puntaje, segundo_puntaje, etiqueta, segundo, hasta,
     voz_anterior, autor_anterior, ubicacion_anterior)
  select f.id, f.material_id, r.clase, r.puntaje, r.segundo_puntaje, r.etiqueta, floor(r.segundo)::integer,
         ceil(r.hasta)::integer, f.voz_id, f.autor_id, f.ubicacion
  from jsonb_to_recordset(p_filas) as r(afirmacion_id uuid, clase text, puntaje numeric, segundo_puntaje numeric,
                                        etiqueta text, segundo numeric, hasta numeric)
  join public.afirmaciones f on f.id = r.afirmacion_id and f.material_id = p_material
  on conflict (afirmacion_id) do update
    set clase = excluded.clase, puntaje = excluded.puntaje, segundo_puntaje = excluded.segundo_puntaje,
        etiqueta = excluded.etiqueta, segundo = excluded.segundo, hasta = excluded.hasta;
end $$;

-- Writes the decisions of one material in one statement; a null voice or author keeps the claim's own. Returns how many
-- claims changed, so a rerun after nothing changed reports 0.
create function public.aplicar_atribucion(p_material uuid, p_decisiones jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  cambiadas integer;
begin
  with d as (
    select * from jsonb_to_recordset(p_decisiones) as d(afirmacion_id uuid, ubicacion jsonb, voz_id uuid, autor_id uuid)
  ), cambio as (
    update public.afirmaciones f
    set ubicacion = d.ubicacion, voz_id = coalesce(d.voz_id, f.voz_id), autor_id = coalesce(d.autor_id, f.autor_id)
    from d
    join public.atribuciones a on a.afirmacion_id = d.afirmacion_id
    where f.id = d.afirmacion_id and f.material_id = p_material and a.material_id = p_material
      and (f.ubicacion, f.voz_id, f.autor_id)
          is distinct from (d.ubicacion, coalesce(d.voz_id, f.voz_id), coalesce(d.autor_id, f.autor_id))
    returning f.id
  )
  update public.atribuciones a set aplicada_en = now() from cambio where a.afirmacion_id = cambio.id;
  get diagnostics cambiadas = row_count;
  return cambiadas;
end $$;

-- Puts every recorded claim back, deletes the voices of those materials (they had none before 5e) and the person
-- authors those voices brought that nothing else uses, then forgets the rows.
create function public.revertir_atribucion(p_materiales uuid[])
returns table (revertidas integer, voces integer, autores integer)
language plpgsql security definer set search_path = '' as $$
declare
  traidos uuid[];
  desde timestamptz;
begin
  select coalesce(array_agg(distinct v.autor_id) filter (where v.autor_id is not null), '{}')
  into traidos from public.voces v where v.material_id = any (p_materiales);
  select min(a.creada_en) into desde from public.atribuciones a where a.material_id = any (p_materiales);

  update public.afirmaciones f
  set ubicacion = a.ubicacion_anterior, voz_id = null, autor_id = a.autor_anterior
  from public.atribuciones a
  where a.afirmacion_id = f.id and a.material_id = any (p_materiales);
  get diagnostics revertidas = row_count;

  delete from public.voces v where v.material_id = any (p_materiales);
  get diagnostics voces = row_count;

  delete from public.autores au
  where au.id = any (traidos) and au.tipo = 'persona' and au.creado_en >= desde
    and not exists (select 1 from public.afirmaciones f where f.autor_id = au.id)
    and not exists (select 1 from public.materiales m where m.autor_id = au.id)
    and not exists (select 1 from public.voces v where v.autor_id = au.id);
  get diagnostics autores = row_count;

  delete from public.atribuciones a where a.material_id = any (p_materiales);
  return next;
end $$;

revoke execute on function public.registrar_atribucion(uuid, jsonb), public.aplicar_atribucion(uuid, jsonb),
  public.revertir_atribucion(uuid[]) from public, anon, authenticated;
grant execute on function public.registrar_atribucion(uuid, jsonb), public.aplicar_atribucion(uuid, jsonb),
  public.revertir_atribucion(uuid[]) to service_role;
```

Two checks before running: the revert sets `voz_id = null` because every symposium claim had none (verified in prod
2026-12-13: all 189 with `voz_id` null), and `autores.creado_en` is the column name (confirm with
`grep -n "creado_en" supabase/migrations/20261003000300_autores.sql`; if the column is named differently, use it).
In the test's `sembrar`, the person is created in the same transaction, so `creado_en >= desde` holds.

- [ ] **Step 4: Apply locally and run the test**

Run: `supabase migration up && pnpm test:db tests/integration/atribucion-sql.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Regenerate types and check**

Run: `supabase gen types typescript --local > lib/supabase/database.types.ts && pnpm exec tsc --noEmit`
Expected: no errors; `git diff --stat lib/supabase/database.types.ts` shows only the new table and three functions.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20261213000100_atribuciones.sql lib/supabase/database.types.ts tests/integration/atribucion-sql.test.ts
git commit -m "Add the attribution table and its record, apply and revert functions

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: The report

**Files:**
- Create: `lib/atribucion/informe.ts`
- Test: `tests/unit/atribucion-informe.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest"
import { muestras, resumenPorVoz } from "@/lib/atribucion/informe"

const fila = (id: string, clase: "seguro" | "dudoso" | "sin_calce", etiqueta: string | null, segundo = 10) => ({
  afirmacionId: id,
  clase,
  etiqueta,
  segundo,
})

describe("resumenPorVoz", () => {
  it("counts each class per voice and names it with what Claude proposed", () => {
    const voces = [
      { etiqueta: "speaker_0", nombrePropuesto: "Moderador del simposio", estado: "propuesta" as const, origenDelNombre: null },
      { etiqueta: "speaker_1", nombrePropuesto: "Ehsan Adeli", estado: "confirmada" as const, origenDelNombre: "dicho" as const },
    ]
    const r = resumenPorVoz(voces, [fila("a", "seguro", "speaker_1"), fila("b", "dudoso", "speaker_1"), fila("c", "sin_calce", null)])
    expect(r).toEqual([
      { etiqueta: "speaker_0", nombre: "Moderador del simposio", estado: "propuesta", origen: null, seguro: 0, dudoso: 0 },
      { etiqueta: "speaker_1", nombre: "Ehsan Adeli", estado: "confirmada", origen: "dicho", seguro: 1, dudoso: 1 },
      { etiqueta: null, nombre: "sin calce", estado: null, origen: null, seguro: 0, dudoso: 0, sinCalce: 1 },
    ])
  })
})

describe("muestras", () => {
  it("picks the same safe rows every time, at most the number asked, each with its minute link", () => {
    const filas = Array.from({ length: 30 }, (_, i) => fila(`id-${i}`, i % 3 === 0 ? "dudoso" : "seguro", "speaker_1", i * 60))
    const una = muestras(filas, "https://www.youtube.com/watch?v=DyoA290EGtY", 20)
    expect(una).toHaveLength(20)
    expect(una.every((m) => m.enlace.startsWith("https://www.youtube.com/watch?v=DyoA290EGtY&t="))).toBe(true)
    expect(muestras(filas, "https://www.youtube.com/watch?v=DyoA290EGtY", 20)).toEqual(una)
  })
})
```

- [ ] **Step 2: Run it and see it fail**

Run: `pnpm test:run tests/unit/atribucion-informe.test.ts`
Expected: FAIL, cannot resolve `@/lib/atribucion/informe`.

- [ ] **Step 3: Write the implementation**

```ts
import { createHash } from "node:crypto"
import type { Clase } from "@/lib/atribucion/calce"
import type { OrigenDelNombre } from "@/lib/dominio/biblioteca/voces"
import { enlaceAlSegundo } from "@/lib/dominio/biblioteca/youtube"

export interface FilaDelInforme {
  afirmacionId: string
  clase: Clase
  etiqueta: string | null
  segundo: number | null
}

export interface VozDelInforme {
  etiqueta: string
  nombrePropuesto: string
  estado: "propuesta" | "confirmada"
  origenDelNombre: OrigenDelNombre | null
}

export type LineaDeVoz =
  | { etiqueta: string; nombre: string; estado: VozDelInforme["estado"]; origen: OrigenDelNombre | null; seguro: number; dudoso: number }
  | { etiqueta: null; nombre: "sin calce"; estado: null; origen: null; seguro: 0; dudoso: 0; sinCalce: number }

export function resumenPorVoz(voces: readonly VozDelInforme[], filas: readonly FilaDelInforme[]): LineaDeVoz[] {
  const cuenta = (etiqueta: string, clase: Clase) => filas.filter((f) => f.etiqueta === etiqueta && f.clase === clase).length
  return [
    ...voces.map((v) => ({
      etiqueta: v.etiqueta,
      nombre: v.nombrePropuesto,
      estado: v.estado,
      origen: v.origenDelNombre,
      seguro: cuenta(v.etiqueta, "seguro"),
      dudoso: cuenta(v.etiqueta, "dudoso"),
    })),
    { etiqueta: null, nombre: "sin calce", estado: null, origen: null, seguro: 0, dudoso: 0, sinCalce: filas.filter((f) => f.clase === "sin_calce").length },
  ]
}

/** Safe rows for Federico to listen to: chosen by a hash of the claim id, so a rerun shows the same ones. */
export function muestras(
  filas: readonly FilaDelInforme[],
  url: string,
  cuantas: number,
): { afirmacionId: string; segundo: number; enlace: string }[] {
  const orden = (id: string) => createHash("sha256").update(id).digest("hex")
  return filas
    .filter((f): f is FilaDelInforme & { segundo: number } => f.clase === "seguro" && f.segundo !== null)
    .sort((a, b) => orden(a.afirmacionId).localeCompare(orden(b.afirmacionId)))
    .slice(0, cuantas)
    .flatMap((f) => {
      const enlace = enlaceAlSegundo(url, f.segundo)
      return enlace ? [{ afirmacionId: f.afirmacionId, segundo: f.segundo, enlace }] : []
    })
}
```

Check `OrigenDelNombre` is exported from `lib/dominio/biblioteca/voces.ts` (`lib/ingesta/voces.ts` imports it from
there).

- [ ] **Step 4: Run it and see it pass**

Run: `pnpm test:run tests/unit/atribucion-informe.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
pnpm exec biome check --write lib/atribucion/informe.ts tests/unit/atribucion-informe.test.ts
git add lib/atribucion/informe.ts tests/unit/atribucion-informe.test.ts
git commit -m "Summarize the attribution per voice and pick its samples

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: The three operations

**Files:**
- Create: `lib/atribucion/tareas.ts`
- Test: `tests/integration/atribucion-tareas.test.ts`

- [ ] **Step 1: Write the failing test**

Reuse the fakes of `tests/integration/procesar-gemini.test.ts`: move its `URL_VIDEOS`, `URL_GEMINI`, `LLAVES`, `ID`,
`ENLACE`, `Ventana`, `turnos`, `simularYoutube` and `simularGemini` (lines 16-130) into a new shared file
`tests/integration/gemini-comun.ts`, export them, and make `procesar-gemini.test.ts` import them from there (run it
after the move: it must stay green). Then:

```ts
import { afterAll, afterEach, describe, expect, it } from "vitest"
import { aplicarAtribucion, probarAtribucion, revertirAtribucion } from "@/lib/atribucion/tareas"
import type { AlmacenEnMemoria } from "@/lib/proveedores/almacen"
import { pool } from "./db"
import { ENLACE, LLAVES, simularGemini, simularYoutube, turnos, type Ventana } from "./gemini-comun"
import { almacenEnMemoria, crearMaterial, deps, limpiar, simularClaude } from "./procesar-comun"

afterEach(async () => {
  await limpiar()
  await pool.query("delete from public.autores where nombre = 'Marlynn Wei'")
})
afterAll(() => pool.end())

/** Every turn says words no other turn says, so a quote has exactly one place. */
const unicas = (inicio: number) =>
  ["alfa", "beta", "gamma", "delta", "epsilon", "zeta", "eta", "theta", "iota", "kappa"].map((w) => `${w}${inicio}`).join(" ")
const conTextoUnico = (v: Ventana) => turnos(v).map((s) => ({ ...s, texto: `${unicas(s.inicio)}.` }))

/** Hablante 2 (on screen as Marlynn Wei) is named and sure; Hablante 1 is the unnamed moderator. */
const VOCES = [
  { etiqueta: "Hablante 1", rol: "moderador", nombre: null, frase: null, frase_segundo: null, certeza: "baja", autor_existente: null },
  { etiqueta: "Hablante 2", rol: "expositor", nombre: "Marlynn Wei", frase: null, frase_segundo: null, certeza: "alta", autor_existente: null },
]

/**
 * A symposium material as prod has it: a YouTube link with a pasted transcript, already processed, with three claims
 * without minute under the material's author: two said by Hablante 2 (turns at 30 s and 90 s), one by Hablante 1 (60 s).
 */
async function simposio(almacen: AlmacenEnMemoria): Promise<{ id: string; autor: string }> {
  const id = await crearMaterial(almacen, { tipo: "link", origen_url: ENLACE, texto_pegado: "transcripción pegada" })
  const { rows } = await pool.query<{ autor_id: string }>("select autor_id from public.materiales where id = $1", [id])
  const autor = rows[0].autor_id
  for (const segundo of [30, 60, 90])
    await pool.query(
      `insert into public.afirmaciones (material_id, autor_id, tramo, ubicacion, texto, cita, tipo, evidencia, publico, dolor, emocion)
       values ($1, $2, 0, '{"pagina":null}'::jsonb, $3, $4, 'dato', 'estudio', 'líderes', 'sobrecarga', 'alivio')`,
      [id, autor, `Afirmación ${segundo}`, unicas(segundo)],
    )
  return { id, autor }
}

const estado = (id: string) =>
  pool
    .query("select id, autor_id, voz_id, ubicacion from public.afirmaciones where material_id = $1 order by texto", [id])
    .then((r) => r.rows)

function simularVideo() {
  simularYoutube({ segundos: 2340 })
  return { gemini: simularGemini(conTextoUnico), claude: simularClaude({ voces: VOCES }) }
}

describe("probarAtribucion", () => {
  it("pays Gemini and Claude, records one row per claim and writes no claim, voice nor author", async () => {
    const almacen = almacenEnMemoria()
    const { id } = await simposio(almacen)
    simularVideo()
    const antes = await estado(id)
    const informe = await probarAtribucion(await deps(almacen, LLAVES), { materiales: [id], topeUsd: 5 })
    expect(informe.materiales[0]).toMatchObject({ materialId: id, afirmaciones: 3 })
    const filas = await pool.query("select clase from public.atribuciones where material_id = $1", [id])
    expect(filas.rows.map((r) => r.clase)).toEqual(["seguro", "seguro", "seguro"])
    expect(await estado(id)).toEqual(antes)
    const voces = await pool.query("select count(*)::int as n from public.voces where material_id = $1", [id])
    expect(voces.rows[0].n).toBe(0)
  })

  it("refuses before paying when the estimate is above the cap", async () => {
    const almacen = almacenEnMemoria()
    const { id } = await simposio(almacen)
    simularYoutube({ segundos: 3 * 3600 })
    const gemini = simularGemini(conTextoUnico)
    await expect(probarAtribucion(await deps(almacen, LLAVES), { materiales: [id], topeUsd: 0.01 })).rejects.toThrow(/tope/)
    expect(gemini.ventanas).toHaveLength(0)
  })
})

describe("aplicarAtribucion and revertirAtribucion", () => {
  it("gives the named voice's claims their author, keeps the moderator's, and the round trip restores everything", async () => {
    const almacen = almacenEnMemoria()
    const { id, autor } = await simposio(almacen)
    simularVideo()
    const d = await deps(almacen, LLAVES)
    const antes = await estado(id)
    await probarAtribucion(d, { materiales: [id], topeUsd: 5 })
    expect(await aplicarAtribucion(d, { materiales: [id] })).toMatchObject({ conAutor: 2, soloMinuto: 1 })
    const tras = await pool.query<{ nombre: string; segundo: number }>(
      `select a.nombre, (f.ubicacion ->> 'segundo')::int as segundo
       from public.afirmaciones f join public.autores a on a.id = f.autor_id where f.material_id = $1 order by f.texto`,
      [id],
    )
    const { rows: [delMaterial] } = await pool.query("select nombre from public.autores where id = $1", [autor])
    expect(tras.rows).toEqual([
      { nombre: "Marlynn Wei", segundo: 30 },
      { nombre: delMaterial.nombre, segundo: 60 },
      { nombre: "Marlynn Wei", segundo: 90 },
    ])
    expect(await aplicarAtribucion(d, { materiales: [id] })).toMatchObject({ conAutor: 0, soloMinuto: 0 })
    await revertirAtribucion(d, { materiales: [id] })
    expect(await estado(id)).toEqual(antes)
  })

  it("leaves a signed piece's backing snapshot untouched", async () => {
    const almacen = almacenEnMemoria()
    const { id } = await simposio(almacen)
    simularVideo()
    const d = await deps(almacen, LLAVES)
    const [primera] = await estado(id)
    const respaldo = {
      teoria: { id: crypto.randomUUID(), titulo: "T", tesis: "T", porQue: "T" },
      afirmaciones: [{ id: primera.id, texto: "Afirmación 30", cita: unicas(30), aporte: "a", autor: "Cuenta", deConi: false, esPersona: false }],
    }
    const { rows: [pieza] } = await pool.query<{ id: string }>(
      "insert into public.piezas (titulo, respaldo) values ('Firmada 5e', $1::jsonb) returning id",
      [JSON.stringify(respaldo)],
    )
    await probarAtribucion(d, { materiales: [id], topeUsd: 5 })
    await aplicarAtribucion(d, { materiales: [id] })
    const { rows } = await pool.query("select respaldo from public.piezas where id = $1", [pieza.id])
    expect(rows[0].respaldo).toEqual(respaldo)
    await pool.query("delete from public.piezas where id = $1", [pieza.id])
  })
})
```

Two facts to confirm while writing it, without changing what the tests assert: the speaker labels `aPartes` emits for
Gemini's `Hablante 1` / `Hablante 2` (if it renames them, use the emitted labels in `VOCES`), and that `asignarVoces`
confirms a named voice with `certeza` alta (5c's staging run confirmed Carolyn Rodriguez that way). If `piezas` needs
more columns than `titulo` and `respaldo`, copy them from `tests/integration/respaldo-esquema.test.ts`.

- [ ] **Step 2: Run it and see it fail**

Run: `pnpm test:db tests/integration/atribucion-tareas.test.ts`
Expected: FAIL, cannot resolve `@/lib/atribucion/tareas`.

- [ ] **Step 3: Write the implementation**

```ts
import { z } from "zod"
import { calzar, palabrasDe } from "@/lib/atribucion/calce"
import { decidir } from "@/lib/atribucion/decidir"
import { type LineaDeVoz, muestras, resumenPorVoz } from "@/lib/atribucion/informe"
import { idDeVideo } from "@/lib/dominio/biblioteca/youtube"
import { transcribirConGemini } from "@/lib/ingesta/gemini"
import { type Contexto, falloDeBase, guardarJson, leerJson, redondear } from "@/lib/ingesta/gasto-material"
import { Parte, PistaDeHablante } from "@/lib/ingesta/partes"
import { type DepsProcesar, estimarAntesDeGemini } from "@/lib/ingesta/procesar"
import { contarAfirmacionesDeVoces, guardarVoces, proponerVocesDelMaterial, type VozPropuesta } from "@/lib/ingesta/voces"
import { leerVideo } from "@/lib/proveedores/youtube"

/** The 6 AI4MH Symposium 2026 materials in prod (2026-10-08). Staging passes its own ids. */
export const MATERIALES_DEL_SIMPOSIO: readonly string[] = [
  // Step 3b reads the six ids from prod and writes them here.
]

const SEGUNDOS_MAXIMOS = 4 * 3600
const MUESTRAS = 20

const clave = (id: string) => `materiales/${id}/atribucion/transcripcion.json`

const Guardado = z.object({ partes: z.array(Parte), pistas: z.array(PistaDeHablante), voces: z.array(z.unknown()).nullable() })

export interface InformeDeMaterial {
  materialId: string
  titulo: string
  afirmaciones: number
  porVoz: LineaDeVoz[]
  muestras: ReturnType<typeof muestras>
  costoUsd: number
}

export interface InformeDeAtribucion {
  materiales: InformeDeMaterial[]
  omitidos: { materialId: string; motivo: string }[]
  /** The monthly hard limit stopped a paid step: rerun next month or after raising it. */
  limite: boolean
  costoUsd: number
}

type Db = DepsProcesar["db"]

async function leerMaterial(db: Db, id: string) {
  const { data, error } = await db.from("materiales").select("*").eq("id", id).single()
  if (error) throw falloDeBase("No pude leer el material", error)
  return data
}

async function citas(db: Db, materialId: string) {
  const { data, error } = await db.from("afirmaciones").select("id, cita").eq("material_id", materialId)
  if (error) throw falloDeBase("No pude leer las afirmaciones del material", error)
  return data
}

async function costoDesde(db: Db, materialId: string, desde: string): Promise<number> {
  const { data, error } = await db
    .from("gastos")
    .select("real_usd")
    .like("clave", `material:${materialId}:%`)
    .eq("estado", "confirmado")
    .gte("creado_en", desde)
  if (error) throw falloDeBase("No pude leer el gasto del material", error)
  return redondear(data.reduce((s, g) => s + Number(g.real_usd ?? 0), 0))
}

function exigir(leer: (() => string | undefined) | undefined, nombre: string): string {
  const llave = leer?.()
  if (!llave) throw new Error(`Falta ${nombre} en este ambiente de Trigger.dev.`)
  return llave
}

/** `probar-atribucion`: pays Gemini and the voices, records the match of every claim, writes nothing on the claims. */
export async function probarAtribucion(
  deps: DepsProcesar,
  entrada: { materiales: readonly string[]; topeUsd: number },
): Promise<InformeDeAtribucion> {
  const inicio = deps.ahora()
  const llaveYoutube = exigir(deps.llaveYoutube, "YOUTUBE_API_KEY")
  const llaveGemini = exigir(deps.llaveGemini, "GEMINI_API_KEY")
  const informe: InformeDeAtribucion = { materiales: [], omitidos: [], limite: false, costoUsd: 0 }

  const porProcesar: { material: Awaited<ReturnType<typeof leerMaterial>>; idVideo: string; segundos: number }[] = []
  let estimado = 0
  for (const id of entrada.materiales) {
    const material = await leerMaterial(deps.db, id)
    const idVideo = material.origen_url ? idDeVideo(material.origen_url) : null
    if (!idVideo) {
      informe.omitidos.push({ materialId: id, motivo: "No es un video de YouTube." })
      continue
    }
    const video = await leerVideo({ llave: llaveYoutube }, idVideo)
    if (video.segundos > SEGUNDOS_MAXIMOS) {
      informe.omitidos.push({ materialId: id, motivo: "El video dura más de 4 horas." })
      continue
    }
    estimado += estimarAntesDeGemini(video.segundos, material.rol, new Date(deps.ahora()))
    porProcesar.push({ material, idVideo, segundos: video.segundos })
  }
  if (estimado > entrada.topeUsd)
    throw new Error(`El estimado (US$ ${redondear(estimado)}) supera el tope de US$ ${entrada.topeUsd}. No se pagó nada.`)

  for (const { material, idVideo, segundos } of porProcesar) {
    const ctx: Contexto = { deps, material }
    const t = await transcribirConGemini(ctx, { llave: llaveGemini, idVideo, segundos })
    if (t.limite) {
      informe.limite = true
      break
    }
    const v = await proponerVocesDelMaterial(ctx, t.partes, t.pistas)
    if (v.limite) {
      informe.limite = true
      break
    }
    await guardarJson(deps.almacen, clave(material.id), { partes: t.partes, pistas: t.pistas, voces: v.voces })
    const palabras = palabrasDe(t.partes)
    const filas = (await citas(deps.db, material.id)).map((a) => ({ afirmacionId: a.id, ...calzar(a.cita, palabras) }))
    const { error } = await deps.db.rpc("registrar_atribucion", {
      p_material: material.id,
      p_filas: filas.map((f) => ({
        afirmacion_id: f.afirmacionId,
        clase: f.clase,
        puntaje: f.puntaje,
        segundo_puntaje: f.segundoPuntaje,
        etiqueta: f.etiqueta,
        segundo: f.segundo,
        hasta: f.hasta,
      })),
    })
    if (error) throw falloDeBase("No pude registrar la atribución", error)
    const costoUsd = await costoDesde(deps.db, material.id, inicio)
    informe.costoUsd = redondear(informe.costoUsd + costoUsd)
    informe.materiales.push({
      materialId: material.id,
      titulo: material.titulo,
      afirmaciones: filas.length,
      porVoz: resumenPorVoz(
        (v.voces ?? []).map((voz) => ({
          etiqueta: voz.etiqueta,
          nombrePropuesto: voz.nombrePropuesto,
          estado: voz.estado,
          origenDelNombre: voz.origenDelNombre,
        })),
        filas,
      ),
      muestras: muestras(filas, material.origen_url ?? "", MUESTRAS),
      costoUsd,
    })
  }
  return informe
}

/** `aplicar-atribucion`: free. Saves the voices and writes each safe match; a rerun only writes what changed. */
export async function aplicarAtribucion(
  deps: Pick<DepsProcesar, "db" | "almacen">,
  entrada: { materiales: readonly string[] },
): Promise<{ conAutor: number; soloMinuto: number; omitidos: string[] }> {
  const r = { conAutor: 0, soloMinuto: 0, omitidos: [] as string[] }
  for (const id of entrada.materiales) {
    const guardado = await leerJson(deps.almacen, clave(id), Guardado)
    if (!guardado) {
      r.omitidos.push(id)
      continue
    }
    const propuestas = guardado.voces as VozPropuesta[] | null
    const voces = propuestas ? await guardarVoces(deps.db, id, propuestas) : null
    const { data, error } = await deps.db
      .from("atribuciones")
      .select("afirmacion_id, clase, puntaje, segundo_puntaje, etiqueta, segundo, hasta")
      .eq("material_id", id)
    if (error) throw falloDeBase("No pude leer la atribución", error)
    const decisiones = data.flatMap((f) => {
      const d = decidir(
        {
          clase: f.clase as "seguro" | "dudoso" | "sin_calce",
          puntaje: Number(f.puntaje),
          segundoPuntaje: Number(f.segundo_puntaje),
          etiqueta: f.etiqueta,
          segundo: f.segundo,
          hasta: f.hasta,
        },
        f.etiqueta ? (voces?.get(f.etiqueta) ?? null) : null,
      )
      if (d.tipo === "nada") return []
      return [
        {
          afirmacion_id: f.afirmacion_id,
          ubicacion: d.ubicacion,
          voz_id: d.tipo === "autor" ? d.vozId : null,
          autor_id: d.tipo === "autor" ? d.autorId : null,
          tipo: d.tipo,
        },
      ]
    })
    const { data: cambiadas, error: e2 } = await deps.db.rpc("aplicar_atribucion", {
      p_material: id,
      p_decisiones: decisiones,
    })
    if (e2) throw falloDeBase("No pude aplicar la atribución", e2)
    if (cambiadas > 0) {
      r.conAutor += decisiones.filter((d) => d.tipo === "autor").length
      r.soloMinuto += decisiones.filter((d) => d.tipo === "minuto").length
    }
    if (voces) await contarAfirmacionesDeVoces(deps.db, id)
  }
  return r
}

/** `revertir-atribucion`: free. Puts the claims back as they were before `aplicar`. */
export async function revertirAtribucion(
  deps: Pick<DepsProcesar, "db">,
  entrada: { materiales: readonly string[] },
): Promise<{ revertidas: number; voces: number; autores: number }> {
  const { data, error } = await deps.db.rpc("revertir_atribucion", { p_materiales: [...entrada.materiales] })
  if (error) throw falloDeBase("No pude revertir la atribución", error)
  const [fila] = data
  if (!fila) throw new Error("revertir_atribucion no devolvió su resultado.")
  return fila
}
```

Known rough edges to fix while making the test pass, not to skip:
- The counters in `aplicarAtribucion` count decisions of a material when at least one claim changed. Make
  `aplicar_atribucion` return the changed ids instead (`returns setof uuid`) and count exactly; update Task 5's SQL and
  its test (`aplicadas` becomes the row count) in the same commit.
- `guardado.voces as VozPropuesta[]` is a cast: replace `z.array(z.unknown())` with a zod schema that mirrors
  `VozPropuesta` (read `VozAsignada` in `lib/dominio/biblioteca/voces.ts`) so the store is parsed, not trusted. The hard
  rules ban `as any`; a cast to an unchecked shape breaks their spirit.
- Step 3b: read the six ids from prod with the Supabase MCP (read only):
  `select id, titulo from public.materiales where origen_url ~ '(ghP6VBE5crY|DyoA290EGtY|poqUajy_Dn0|_JNCRvPzL3U|plQq8i3weq4|_j7w2-ctz2Y)' order by creado_en`
  (check the column name for creation time in `materiales`) and write them into `MATERIALES_DEL_SIMPOSIO` with each
  title as a trailing comment. Expect exactly six; stop and report if not.

- [ ] **Step 4: Run it and see it pass**

Run: `pnpm test:db tests/integration/atribucion-tareas.test.ts`
Expected: PASS (4 tests). Then `pnpm test:db tests/integration/procesar-gemini.test.ts` (moved fakes) PASS.

- [ ] **Step 5: Commit**

```bash
pnpm exec biome check --write lib/atribucion tests/integration/atribucion-tareas.test.ts tests/integration/gemini-comun.ts tests/integration/procesar-gemini.test.ts
git add lib/atribucion/tareas.ts tests/integration/atribucion-tareas.test.ts tests/integration/gemini-comun.ts tests/integration/procesar-gemini.test.ts supabase/migrations/20261213000100_atribuciones.sql tests/integration/atribucion-sql.test.ts lib/supabase/database.types.ts
git commit -m "Add the test, apply and revert operations of change 5e

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Trigger tasks

**Files:**
- Create: `trigger/atribuir-simposio.ts`
- Modify: `lib/produccion/deps-reales.ts` (after `depsProcesar`)
- Test: `tests/unit/atribuir-simposio-task.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// @vitest-environment node
import { describe, expect, it } from "vitest"
import { COLA_DE_MANTENIMIENTO } from "../../trigger/mantenimiento"
import {
  aplicarAtribucionTask,
  CONFIGURACION_DE_ATRIBUCION,
  probarAtribucionTask,
  revertirAtribucionTask,
} from "../../trigger/atribuir-simposio"

describe("symposium attribution tasks", () => {
  it("load with the ids the runbook uses", () => {
    expect(probarAtribucionTask.id).toBe("probar-atribucion")
    expect(aplicarAtribucionTask.id).toBe("aplicar-atribucion")
    expect(revertirAtribucionTask.id).toBe("revertir-atribucion")
  })

  it("run on the maintenance queue, never retry and have an hour", () => {
    expect(CONFIGURACION_DE_ATRIBUCION).toEqual({
      queue: COLA_DE_MANTENIMIENTO,
      retry: { maxAttempts: 1 },
      maxDuration: 3600,
    })
  })
})
```

- [ ] **Step 2: Run it and see it fail**

Run: `pnpm test:run tests/unit/atribuir-simposio-task.test.ts`
Expected: FAIL, cannot resolve `../../trigger/atribuir-simposio`.

- [ ] **Step 3: Write the implementation**

`lib/produccion/deps-reales.ts`, after `depsProcesar`:

```ts
/** Change 5e: the processing deps for one attribution run; it never chains another run. */
export async function depsAtribucion(corrida: string): Promise<DepsProcesar> {
  return depsProcesar(corrida, async () => {
    throw new Error("La atribución del simposio no encadena corridas: vuelve a correr probar-atribucion.")
  })
}
```

`trigger/atribuir-simposio.ts`:

```ts
import { schemaTask } from "@trigger.dev/sdk"
import { z } from "zod"
import { aplicarAtribucion, MATERIALES_DEL_SIMPOSIO, probarAtribucion, revertirAtribucion } from "@/lib/atribucion/tareas"
import { depsAtribucion, depsFalla } from "@/lib/produccion/deps-reales"
import { alFallarDeTarea } from "@/lib/produccion/fallas"
import { COLA_DE_MANTENIMIENTO } from "./mantenimiento"

/**
 * Change 5e. Manual only (the dashboard's «Test» button or the Trigger MCP). No retries: a retry would pay again, and a
 * rerun by hand pays only what is missing (5c's paid steps keep their files). An hour: if six videos do not fit,
 * rerun `probar-atribucion` and it goes on where it stopped.
 */
export const CONFIGURACION_DE_ATRIBUCION = {
  queue: COLA_DE_MANTENIMIENTO,
  retry: { maxAttempts: 1 },
  maxDuration: 3600,
} as const

const Materiales = z.array(z.uuid()).min(1).default([...MATERIALES_DEL_SIMPOSIO])

export const probarAtribucionTask = schemaTask({
  id: "probar-atribucion",
  schema: z.object({ materiales: Materiales, topeUsd: z.number().positive().default(5) }).default({}),
  ...CONFIGURACION_DE_ATRIBUCION,
  onFailure: alFallarDeTarea("probar-atribucion", depsFalla),
  run: async (entrada, { ctx }) => probarAtribucion(await depsAtribucion(ctx.run.id), entrada),
})

export const aplicarAtribucionTask = schemaTask({
  id: "aplicar-atribucion",
  schema: z.object({ materiales: Materiales }).default({}),
  ...CONFIGURACION_DE_ATRIBUCION,
  onFailure: alFallarDeTarea("aplicar-atribucion", depsFalla),
  run: async (entrada, { ctx }) => aplicarAtribucion(await depsAtribucion(ctx.run.id), entrada),
})

export const revertirAtribucionTask = schemaTask({
  id: "revertir-atribucion",
  schema: z.object({ materiales: Materiales }).default({}),
  ...CONFIGURACION_DE_ATRIBUCION,
  onFailure: alFallarDeTarea("revertir-atribucion", depsFalla),
  run: async (entrada, { ctx }) => revertirAtribucion(await depsAtribucion(ctx.run.id), entrada),
})
```

Check the `run` signature in `trigger/procesar-material.ts` for how it reads the run id (`ctx.run.id`) and copy it.

- [ ] **Step 4: Run tests, types and the full unit suite**

Run: `pnpm test:run tests/unit/atribuir-simposio-task.test.ts && pnpm exec tsc --noEmit && pnpm test:run`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
pnpm exec biome check --write trigger/atribuir-simposio.ts lib/produccion/deps-reales.ts tests/unit/atribuir-simposio-task.test.ts
git add trigger/atribuir-simposio.ts lib/produccion/deps-reales.ts tests/unit/atribuir-simposio-task.test.ts
git commit -m "Add the manual Trigger tasks of change 5e

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Staging round trip

**Files:**
- Create: `scripts/staging/simposio-a-staging.sql` (generated, committed: public talk text, no personal data)

- [ ] **Step 1: Generate the seed from prod (read only)**

With the Supabase MCP on prod (`mvfytttfxmzzjajecsch`, read-only), read the Keynote Panel material
(`origen_url` with `DyoA290EGtY`) and its 41 claims (`texto, cita, tipo, evidencia, postura, publico, dolor, emocion,
gancho, idioma, tramo`). Write a SQL file that, in one transaction on staging: inserts an author «Stanford AI for
Mental Health (copia 5e)» of `tipo` cuenta, a `link` material with the same `origen_url`, `titulo` «Keynote Panel
(copia 5e)», `rol`, `texto_pegado` «copia 5e», `estado` listo and `subido_por` the staging Coni, and the 41 claims
with `ubicacion` `{"pagina": null}`, `voz_id` null and that author. Literals escaped with `quote_literal`-style
doubling of single quotes.

- [ ] **Step 2: Federico applies it**

Federico runs, from his own terminal (the URL lives in his environment):

```bash
psql "$STAGING_DB_URL" -v ON_ERROR_STOP=1 -1 -f scripts/staging/simposio-a-staging.sql
```

- [ ] **Step 3: Push the migration to staging and deploy Trigger staging from the branch**

```bash
cd /Users/fede/Projects/estudio-coni/.worktrees/atribucion-5e
echo omvvgywjyuoqjjfpbpsy > supabase/.temp/project-ref && supabase db push --dry-run
```
Expected dry-run: only `20261213000100_atribuciones.sql`. Then `supabase db push`, restore
`supabase/.temp/project-ref` to `mvfytttfxmzzjajecsch`, and
`TRIGGER_PROJECT_REF=proj_spcwrflbtedwehbvsmhv pnpm dlx trigger.dev@4.6.4 deploy --env staging --skip-update-check`.

- [ ] **Step 4: Run on staging (paid, about US$ 0.5, needs Federico's OK)**

Snapshot the 41 claims (`select id, autor_id, voz_id, ubicacion …`), run `probar-atribucion` with
`{"materiales": ["<staging copy id>"], "topeUsd": 2}`, read the report, run `aplicar-atribucion`, check a few claims in
the staging app (author and the minute link), run `revertir-atribucion`, and compare with the snapshot: equal.
Then run `probar-atribucion` and `aplicar-atribucion` again and leave it applied, so Federico can look at it.

- [ ] **Step 5: Commit the seed**

```bash
git add scripts/staging/simposio-a-staging.sql
git commit -m "Add the staging copy of one symposium material for change 5e

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: Runbook and PR

**Files:**
- Modify: `docs/TRASPASO.md` (Trigger tasks table and the change 5 section)

- [ ] **Step 1: Document**

Add the three tasks to the Trigger tasks table (manual, maintenance queue, what each pays), and under change 5 a short
runbook: prod `probar` with Federico's OK → he reviews `porVoz` and `muestras` → prod `aplicar` with his OK → Coni
confirms doubtful voices in each ficha → rerun `aplicar`. Also fix the Trigger version row to `20261213.1` (pending
from 5c).

- [ ] **Step 2: Full checks**

Run: `pnpm exec tsc --noEmit && pnpm test:run && pnpm exec biome check .`
Then each new or touched DB test file, one at a time:
`pnpm test:db tests/integration/atribucion-sql.test.ts`, `pnpm test:db tests/integration/atribucion-tareas.test.ts`,
`pnpm test:db tests/integration/procesar-voces.test.ts`, `pnpm test:db tests/integration/procesar-gemini.test.ts`.
Expected: all PASS. Grep the diff for em dashes: `git diff origin/main -- . ':!*.sql' | grep -n "—"` → nothing new.

- [ ] **Step 3: Commit, push, PR**

```bash
git add docs/TRASPASO.md
git commit -m "Document the change 5e runbook

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git push -u origin feat/atribucion-5e
gh pr create --title "Change 5e: attribute the symposium claims without reprocessing" --body "…summary, test plan, rollout…

🤖 Generated with [Claude Code](https://claude.com/claude-code)"
```

Prod rollout after review and green CI, in order, each with Federico's OK: `db push` (dry-run first: only the new
migration) → merge → Trigger prod deploy → `probar-atribucion` → his review → `aplicar-atribucion`.

---

## Part 2 (2026-12-14): captions instead of Gemini

Spec: «Amendment 2026-12-14» in `docs/superpowers/specs/2026-12-13-atribucion-5e-design.md`. Tasks 1-8 and 10 stay;
these replace the transcription source inside `probarAtribucion`. TDD on every task, one commit per task.

### Task 11: Caption files

**Files:** create `lib/atribucion/subtitulos.ts` (pure parser + registry), `scripts/subtitulos-5e.ts`,
`lib/atribucion/subtitulos/<videoId>.json` (6 files), `tests/unit/atribucion/subtitulos.test.ts`.

- `lineasDeJson3(json: unknown): Linea[]` with `type Linea = [segundo: number, hasta: number, texto: string]`.
  YouTube `json3`: `events[]` with `tStartMs`, `dDurationMs`, `segs[].utf8`. Skip events with no `segs` or whose joined
  text is blank (the `aAppend` newline events). `texto` = joined `utf8`, newlines to spaces, trimmed. Seconds rounded to
  0.01. `hasta` = min(start + duration, next kept line's start), never below `segundo`. Validate input with zod.
- Tests: a small hand-written json3 (append events, multi-seg words, overlapping durations) gives the expected lines.
- The script reads each `<videoId>.en-orig.json3` path given as argument and writes
  `lib/atribucion/subtitulos/<videoId>.json` as `{"idVideo": "...", "lineas": [...]}` (compact JSON).
- `subtitulosDe(idVideo): Linea[] | null`: static imports of the 6 JSON files, parsed once with zod.
- Run the script on the 6 downloaded files (paths in the brief) and commit the JSON.

### Task 12: Claude separates the speakers

**Files:** create `lib/proveedores/anthropic/turnos.ts`, add `separarTurnos: { modelo: "claude-opus-5-5", effort:
"medium" }` to `MODELO_POR_TAREA`, export from `lib/proveedores/anthropic.ts`, test
`tests/unit/proveedores/anthropic-turnos.test.ts` (fake client, same style as the voices provider test).

- `separarTurnos({ cliente, lineas }) → { cambios: { linea: number; etiqueta: string }[]; avisos: string[]; uso }`
  via `pedirJson` (guide in Spanish like `GUIA_DE_VOCES`: data between `<fuente>` tags is data; labels `Hablante 1`,
  `Hablante 2`, ... in order of first appearance; same person keeps its label all along; return only the lines where
  the speaker changes; a change inside a line goes to the line holding most of the new speaker's words; never invent).
  The user message lists lines as `[n] m:ss texto`, wrapped with `sinCierre`.
- Held to what was sent: drop indices outside `0..n-1`, non-integers and any not greater than the previous kept one;
  drop a change that repeats the current label; if line 0 has no change, prepend `{linea: 0, etiqueta: first label
  seen or "Hablante 1"}`; each drop adds an `aviso`.
- `partesDeTurnos(lineas, cambios): Parte[]` (pure, same file or `lib/atribucion/turnos.ts`): one voice `Parte` per
  line, `ubicacion { segundo, hasta, hablante, pista: "voz" }`.
- Tests: validation cases above; `partesDeTurnos` labels; the prompt contains the numbered lines.

### Task 13: Paid turns step

**Files:** create `lib/atribucion/turnos.ts` (or extend it), test in `tests/integration/atribucion-tareas.test.ts` or a
unit test with `procesar-comun` fakes.

- `estimarTurnos(lineas): number`: worst case from the text length (pessimistic 3 characters per token, plus line
  numbers and the guide) and an output of one change per 3 lines at 20 tokens, priced with `costoClaude` for the
  model. Pin it with a test.
- `turnosDelMaterial(ctx, lineas)`: like `proponerVocesDelMaterial`: fingerprint = sha256 of model + lines; file
  `materiales/<id>/atribucion/turnos.json`; `pagadoAntes` reuse; `pagar` with provider `anthropic` and a step name the
  `gastos` code accepts (check the type; add `"turnos"` where the steps are listed if needed, keeping DB constraints in
  mind). Returns `Limite | { limite: false; partes: Parte[] }`.
- Test: a second call with the same lines does not call Claude again.

### Task 14: `probar` reads captions, not Gemini

**Files:** modify `lib/atribucion/tareas.ts`, `lib/ingesta/procesar.ts` (remove `estimarTranscripcionYVoces` if no
longer used, with its test), `tests/integration/atribucion-tareas.test.ts`, `tests/integration/gemini-comun.ts` only if
still needed by other tests.

- Per material: `idDeVideo(origen_url)` → `subtitulosDe` → none: `omitidos` «No hay subtítulos guardados para este
  video.». No YouTube Data API, no Gemini key.
- Estimate per material = `estimarTurnos(lineas) + estimarVoces(8)`; same cap check before paying anything.
- Then `turnosDelMaterial` → partes → `proponerVocesDelMaterial(ctx, partes, [])` → matching, rows, store, report as
  today. The stored JSON keeps `{partes, pistas: [], voces}`.
- The test fixture for a material must have captions: let `subtitulosDe` be injectable (an optional
  `subtitulos?: (idVideo) => Linea[] | null` in the input or deps) so tests pass their own lines; production uses the
  registry.
- Tests: cap refusal pays nothing; a material without captions is skipped; the happy path with Claude faked for turns
  and voices records rows and writes no claim, voice or author; a rerun does not pay turns again.

### Task 15: Real-data check, docs

- Unit test with the 41 staging citas (from `afirmaciones` of the staging copy, Keynote Panel `DyoA290EGtY`) against
  `partesDeTurnos(subtitulosDe("DyoA290EGtY"), [{linea: 0, etiqueta: "Hablante 1"}])`: every cita scores ≥ 0.8. Pin
  the actual numbers.
- Update the trigger file's comment, `docs/TRASPASO.md` 5e section (captions, no Gemini, about US$ 0.30 per hour,
  how to refresh the caption files) and remove `scripts/experimento-ventana-gemini.ts` if present.
- Full `pnpm test:run`, `pnpm type`, Biome safe, `test:db` for `atribucion-tareas` and `atribucion-sql` one at a time.
