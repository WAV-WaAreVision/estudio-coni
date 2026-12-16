# Change 5d Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** At gate 1 Coni hears, before signing, the exact moment each claim of the backing is said (5d-1); the
«Fuente:» line names the event and its speakers instead of one material per source (5d-2); and one weekly batch of at
most five items carries the proposed voices first and the doubtful tags after them, with one line in Inicio (5d-3).

**Architecture:** 5d-1 adds a pure domain module (`lib/dominio/escuchar.ts`) that turns a claim's stored location and
material into a `Momento`, a reader over Coni's session, a signed-URL action for uploaded audio or video, and one client
component used on both gate-1 screens. 5d-2 widens `Fuente` with an optional `evento`, groups the line by event, keeps
the gate-1 hash byte for byte when there is no event, and replaces `respaldo_de_idea` with a left join on `fuentes`.
5d-3 adds `lote_de_voces_items`, turns `llenar_lote_de_etiquetas` into plpgsql that inserts voices first and tags after
them, adds `voces_de_la_semana()`, and shows the voices on the existing review page and in Inicio's count. Spec:
`docs/superpowers/specs/2026-12-16-escuchar-fuente-lote-5d-design.md`.

**Tech Stack:** Next.js 16 App Router, TypeScript strict, Zod, Supabase Postgres (RLS, security definer functions),
Vitest (unit `pnpm exec vitest run <file>`, all unit `pnpm test:run`, DB `pnpm test:db <file>` one file at a time),
Playwright + axe (`pnpm exec playwright test <file>`, one suite at a time), Biome (`pnpm exec biome check --write`,
never `--unsafe`).

**Rules for whoever runs this plan:** three PRs, each from `origin/main`, in order: Part 1 on `feat/escuchar-5d1`,
Part 2 on `feat/fuente-evento-5d2`, Part 3 on `feat/lote-unico-5d3` (branch it only after Part 1 is merged: it reuses
Part 1's component). Test first and watch it fail, then the minimum code, then green, then one commit per task. Stage
files by name, never `git add -A`. Never read `.env*`. Never run `supabase db reset`: apply migrations with
`supabase migration up`. No production write without Federico's explicit OK in the conversation. No em dashes, no hex
colours, no `any`, no `@ts-expect-error`, no silent `catch`. After editing a client component, check line 1 is still
`"use client"`. Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

---

## File structure

| File | Part | Responsibility |
|---|---|---|
| `lib/dominio/escuchar.ts` (new) | 1 | Pure: `Momento`, `origenDe`, `momentosDe`, `finDelFragmento`, `etiquetaDelMomento`, the block's title |
| `lib/datos/momentos.ts` (new) | 1 | `momentosDelRespaldo(db, afirmaciones)`, `leerMomentosParaLaPuerta(db, respaldo)` |
| `lib/acciones/biblioteca.ts` (modify) | 1 | `urlDelFragmento`, `FRAGMENTO_NO_DISPONIBLE` |
| `app/(app)/biblioteca/acciones.ts` (modify) | 1 | `urlDelFragmentoAccion` |
| `components/escuchar.tsx` (new) | 1 | `EscucharAntesDeFirmar` block and the reusable `FilaParaEscuchar` row |
| `app/(app)/guion/[id]/pantalla-guion.tsx`, `page.tsx` (modify) | 1 | Reel gate 1: `momentos` in its data, the block under the «Fuente:» line |
| `app/(app)/guion/[id]/pantalla-carrusel.tsx`, `carrusel.tsx` (modify) | 1 | Carousel gate 1: `momentos`, the block after the slides |
| `lib/dominio/fuente.ts` (modify) | 2 | `Evento`, `EventoCitado`, `FuenteCitada`, grouping by event, `describirFuente` for both |
| `lib/dominio/respaldo.ts` (modify) | 2 | Hash appends the event only when present; `ajenoDelRespaldo` knows event groups |
| `lib/datos/respaldo.ts` (modify) | 2 | Zod and JSON keep `evento` |
| `lib/proveedores/anthropic/secciones.ts`, `guion.ts`, `carrusel.ts` (modify) | 2 | Writer types take `FuenteCitada` |
| `supabase/migrations/20261216000100_respaldo_con_evento.sql` (new) | 2 | `respaldo_de_idea` with `left join public.fuentes` |
| `lib/datos/banco.ts` (modify) | 2 | The idea card reads the event and `esPersona` |
| `tests/integration/siembra.ts` (modify) | 2 | `sembrarEventoDeIdea` |
| `supabase/migrations/20261216000200_lote_unico.sql` (new) | 3 | `lote_de_voces_items`, new `llenar_lote_de_etiquetas`, `voces_de_la_semana()` |
| `lib/supabase/database.types.ts` (regenerate) | 3 | The new table and function |
| `lib/dominio/biblioteca/lote-de-etiquetas.ts` (modify) | 3 | `VozDeLaSemana`, `vozDeLaSemana`, counts and progress with voices, `lineaDeCosasPorRevisar`, page title |
| `lib/dominio/biblioteca/etiquetas-de-afirmacion.ts` (modify) | 3 | «Volver» label of the batch |
| `lib/inicio/modelo.ts`, `app/(app)/page.tsx` (modify) | 3 | `cosasPorRevisar`, the line and its action |
| `lib/datos/biblioteca.ts` (modify) | 3 | `vozDesdeFila`, `leerVocesConMaterial` |
| `lib/datos/lote-de-etiquetas.ts` (modify) | 3 | `leerVocesDeLaSemana`, `contarParaRevisarEnInicio`, voices in `leerRevisionDeEtiquetas` |
| `app/(app)/biblioteca/materiales/[id]/voces-del-material.tsx` (modify) | 3 | Export `FilaDeVoz`, optional material title and «Escuchar» row |
| `app/(app)/biblioteca/etiquetas/revisar/voces-de-la-semana.tsx` (new), `page.tsx` (modify) | 3 | «Quién habla» first, progress and «Listo» over both |
| `tests/integration/lote-de-etiquetas-comun.ts` (modify) | 3 | `aislar` neutralizes proposed voices; `voz`, `voces`, `VOCES` |
| `tests/e2e/biblioteca-escena.ts` (modify) | 3 | `sinVocesPorConfirmar` |
| Tests (new or modified) | all | Listed per task |

---

# Part 1: 5d-1 «Escuchar» at gate 1 (branch `feat/escuchar-5d1`)

Set up once:

```bash
cd /Users/fede/Projects/estudio-coni
git fetch origin
git worktree add .worktrees/escuchar-5d1 -b feat/escuchar-5d1 origin/main
cd .worktrees/escuchar-5d1
pnpm install --frozen-lockfile
```

### Task 1: The moment of a claim (pure)

**Files:**
- Create: `lib/dominio/escuchar.ts`
- Test: `tests/unit/escuchar-dominio.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// @vitest-environment node
import { describe, expect, it } from "vitest"
import {
  etiquetaDelMomento,
  finDelFragmento,
  momentosDe,
  origenDe,
  SEGUNDOS_SIN_FIN,
  TITULO_DE_ESCUCHAR,
} from "@/lib/dominio/escuchar"

const VIDEO = "https://youtu.be/z2TSHNK8fY8"
const youtube = { id: "m1", tipo: "link", origen_url: VIDEO, archivo_clave: null }
const audio = { id: "m2", tipo: "audio", origen_url: null, archivo_clave: "materiales/m2/original.mp3" }
const video = { id: "m3", tipo: "video", origen_url: null, archivo_clave: "materiales/m3/original.mp4" }
const pdf = { id: "m4", tipo: "documento", origen_url: null, archivo_clave: "materiales/m4/original.pdf" }
const pagina = { id: "m5", tipo: "link", origen_url: "https://example.com/nota", archivo_clave: null }

describe("origenDe", () => {
  it("opens a YouTube video at its second, and plays an uploaded audio or video in the app", () => {
    expect(origenDe(youtube)).toEqual({ tipo: "youtube", enlace: VIDEO })
    expect(origenDe(audio)).toEqual({ tipo: "archivo", materialId: "m2" })
    expect(origenDe(video)).toEqual({ tipo: "archivo", materialId: "m3" })
  })

  it("has nothing to play for a document, a web page or an audio without its file", () => {
    expect(origenDe(pdf)).toBeNull()
    expect(origenDe(pagina)).toBeNull()
    expect(origenDe({ ...audio, archivo_clave: null })).toBeNull()
  })
})

describe("momentosDe", () => {
  it("gives one moment per claim with a second, in the backing's order, with the author the backing froze", () => {
    const respaldo = [
      { id: "a3", autor: "Jane P. Kim" },
      { id: "a1", autor: "Kilian M. Pohl" },
      { id: "a2", autor: "OMS" },
      { id: "a4", autor: "Nadie" },
      { id: "a5", autor: "Ana" },
      { id: "a6", autor: "Luis" },
    ]
    const filas = [
      { id: "a1", ubicacion: { segundo: 621, hablante: "speaker_0", pista: "voz" }, material: youtube },
      { id: "a2", ubicacion: { pagina: 3 }, material: pdf },
      { id: "a3", ubicacion: { segundo: 30, hasta: 44.5, pista: "voz" }, material: audio },
      { id: "a5", ubicacion: { imagen: 2 }, material: audio },
      { id: "a6", ubicacion: { segundo: 12, pista: "voz" }, material: null },
    ]
    expect(momentosDe(respaldo, filas)).toEqual([
      { afirmacionId: "a3", autor: "Jane P. Kim", desde: 30, hasta: 44.5, origen: { tipo: "archivo", materialId: "m2" } },
      { afirmacionId: "a1", autor: "Kilian M. Pohl", desde: 621, hasta: null, origen: { tipo: "youtube", enlace: VIDEO } },
    ])
  })

  it("has no moment for a document's claim even with a second, nor for a location that does not read", () => {
    const una = [{ id: "a1", autor: "X" }]
    expect(momentosDe(una, [{ id: "a1", ubicacion: { segundo: 5, pista: "voz" }, material: pdf }])).toEqual([])
    expect(momentosDe(una, [{ id: "a1", ubicacion: { segundo: "5" }, material: audio }])).toEqual([])
    expect(momentosDe(una, [{ id: "a1", ubicacion: null, material: audio }])).toEqual([])
  })
})

describe("finDelFragmento", () => {
  it("ends at the claim's end, or 30 seconds after its start when it has none", () => {
    expect(SEGUNDOS_SIN_FIN).toBe(30)
    expect(finDelFragmento({ desde: 30, hasta: 44.5 })).toBe(44.5)
    expect(finDelFragmento({ desde: 30, hasta: null })).toBe(60)
  })
})

describe("etiquetaDelMomento", () => {
  it("names the speaker and the minute, with hours past an hour", () => {
    expect(etiquetaDelMomento({ autor: "Kilian M. Pohl", desde: 621 })).toBe("▶ Kilian M. Pohl · 10:21")
    expect(etiquetaDelMomento({ autor: "Jane P. Kim", desde: 3725 })).toBe("▶ Jane P. Kim · 1:02:05")
    expect(etiquetaDelMomento({ autor: "Ana", desde: 5 })).toBe("▶ Ana · 0:05")
  })

  it("titles the block as the spec says", () => {
    expect(TITULO_DE_ESCUCHAR).toBe("Escuchar antes de firmar")
  })
})
```

- [ ] **Step 2: Run it and watch it fail**

Run: `pnpm exec vitest run tests/unit/escuchar-dominio.test.ts`
Expected: FAIL, `Failed to resolve import "@/lib/dominio/escuchar"`.

- [ ] **Step 3: Write the module**

```ts
import { z } from "zod"
import { reloj } from "@/lib/dominio/biblioteca/minutos-faltantes"
import { idDeVideo } from "@/lib/dominio/biblioteca/youtube"

export const TITULO_DE_ESCUCHAR = "Escuchar antes de firmar"
/** A claim with no end plays this long: a segment's maximum length (5a). */
export const SEGUNDOS_SIN_FIN = 30

export type OrigenDelMomento = { tipo: "youtube"; enlace: string } | { tipo: "archivo"; materialId: string }

/** Change 5d-1: where one claim of the frozen backing is said, to hear it before signing. */
export interface Momento {
  afirmacionId: string
  /** The backing's author, the one she signs; never a fresh read. */
  autor: string
  desde: number
  hasta: number | null
  origen: OrigenDelMomento
}

/** What a row needs to play: a voice card (5d-3) builds one without a claim. */
export type MomentoParaEscuchar = Pick<Momento, "autor" | "desde" | "hasta" | "origen">

export interface MaterialParaEscuchar {
  id: string
  tipo: string
  origen_url: string | null
  archivo_clave: string | null
}

export interface FilaDeMomento {
  id: string
  ubicacion: unknown
  material: MaterialParaEscuchar | null
}

// Loose on purpose: any stored location with a second plays, whatever else it carries.
const ConSegundo = z.object({ segundo: z.number().nonnegative(), hasta: z.number().optional() })

/** A YouTube video opens at the second; an uploaded audio or video plays in the app; anything else has nothing to hear. */
export function origenDe(material: MaterialParaEscuchar): OrigenDelMomento | null {
  if (material.origen_url !== null && idDeVideo(material.origen_url) !== null) {
    return { tipo: "youtube", enlace: material.origen_url }
  }
  if ((material.tipo === "audio" || material.tipo === "video") && material.archivo_clave !== null) {
    return { tipo: "archivo", materialId: material.id }
  }
  return null
}

/** One moment per claim that has a second and something to play, in the backing's order. */
export function momentosDe(
  afirmaciones: readonly { id: string; autor: string }[],
  filas: readonly FilaDeMomento[],
): Momento[] {
  const porId = new Map(filas.map((fila) => [fila.id, fila]))
  return afirmaciones.flatMap((afirmacion) => {
    const fila = porId.get(afirmacion.id)
    if (!fila?.material) return []
    const ubicacion = ConSegundo.safeParse(fila.ubicacion)
    if (!ubicacion.success) return []
    const origen = origenDe(fila.material)
    if (origen === null) return []
    return [
      {
        afirmacionId: afirmacion.id,
        autor: afirmacion.autor,
        desde: ubicacion.data.segundo,
        hasta: ubicacion.data.hasta ?? null,
        origen,
      },
    ]
  })
}

export const finDelFragmento = ({ desde, hasta }: Pick<Momento, "desde" | "hasta">): number =>
  hasta ?? desde + SEGUNDOS_SIN_FIN

/** «▶ Kilian M. Pohl · 10:21»; past an hour, h:mm:ss. */
export const etiquetaDelMomento = ({ autor, desde }: Pick<Momento, "autor" | "desde">): string =>
  `▶ ${autor} · ${reloj(desde)}`
```

- [ ] **Step 4: Run it and watch it pass**

Run: `pnpm exec vitest run tests/unit/escuchar-dominio.test.ts`
Expected: PASS, 7 tests.

- [ ] **Step 5: Commit**

```bash
pnpm exec biome check --write lib/dominio/escuchar.ts tests/unit/escuchar-dominio.test.ts
git add lib/dominio/escuchar.ts tests/unit/escuchar-dominio.test.ts
git commit -m "Turn a claim's location into a moment to hear (5d-1)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 2: Read the moments of a frozen backing

**Files:**
- Create: `lib/datos/momentos.ts`
- Test: `tests/integration/momentos.test.ts`, `tests/unit/momentos-lecturas.test.ts`

- [ ] **Step 1: Write the failing integration test**

`tests/integration/momentos.test.ts`:

```ts
import { randomUUID } from "node:crypto"
import type { SupabaseClient } from "@supabase/supabase-js"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { momentosDelRespaldo } from "@/lib/datos/momentos"
import type { Database } from "@/lib/supabase/database.types"
import { pool } from "./db"
import { clienteDeConi } from "./sesion-coni"
import { borrarSembrado, sembrarAutor, sembrarMaterial } from "./siembra-biblioteca"

const SUFIJO = randomUUID().slice(0, 8)
const VIDEO = "https://www.youtube.com/watch?v=z2TSHNK8fY8"

let coni: SupabaseClient<Database>
let autor = ""
const materiales: string[] = []

async function sembrar(tipo: "link" | "audio" | "documento"): Promise<string> {
  const id = await sembrarMaterial({ titulo: `Momentos ${SUFIJO}`, autorId: autor, tipo })
  materiales.push(id)
  if (tipo === "link") await pool.query("update public.materiales set origen_url = $2 where id = $1", [id, VIDEO])
  if (tipo === "audio") {
    await pool.query("update public.materiales set archivo_clave = $2 where id = $1", [id, `materiales/${id}/original.mp3`])
  }
  return id
}

async function afirmacion(materialId: string, ubicacion: object): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `insert into public.afirmaciones (material_id, autor_id, tramo, ubicacion, texto, cita, tipo, evidencia)
     values ($1, $2, 0, $3::jsonb, 'texto', 'cita', 'consejo', 'opinion') returning id`,
    [materialId, autor, JSON.stringify(ubicacion)],
  )
  const id = rows[0]?.id
  if (!id) throw new Error("No se creó la afirmación")
  return id
}

beforeAll(async () => {
  coni = await clienteDeConi()
  autor = await sembrarAutor(`Autora momentos ${SUFIJO}`)
})

afterAll(async () => {
  await borrarSembrado(materiales, [], [autor])
  await pool.end()
})

describe("momentosDelRespaldo", () => {
  it("reads each claim's second and material through Coni's session, keeping the backing's authors and order", async () => {
    const enVideo = await afirmacion(await sembrar("link"), { segundo: 621, hablante: "speaker_0", pista: "voz" })
    const audio = await sembrar("audio")
    const enAudio = await afirmacion(audio, { segundo: 30, hasta: 44.5, pista: "voz" })
    const enPagina = await afirmacion(await sembrar("documento"), { pagina: 3 })

    expect(
      await momentosDelRespaldo(coni, [
        { id: enAudio, autor: "Jane P. Kim" },
        { id: enVideo, autor: "Kilian M. Pohl" },
        { id: enPagina, autor: "OMS" },
        { id: randomUUID(), autor: "Una afirmación borrada" },
      ]),
    ).toEqual([
      { afirmacionId: enAudio, autor: "Jane P. Kim", desde: 30, hasta: 44.5, origen: { tipo: "archivo", materialId: audio } },
      { afirmacionId: enVideo, autor: "Kilian M. Pohl", desde: 621, hasta: null, origen: { tipo: "youtube", enlace: VIDEO } },
    ])
  })

  it("reads nothing for a backing without claims", async () => {
    expect(await momentosDelRespaldo(coni, [])).toEqual([])
  })
})
```

- [ ] **Step 2: Write the failing unit test**

`tests/unit/momentos-lecturas.test.ts`:

```ts
// @vitest-environment node
import { createClient } from "@supabase/supabase-js"
import { HttpResponse, http } from "msw"
import { afterEach, describe, expect, it, vi } from "vitest"
import { leerMomentosParaLaPuerta } from "@/lib/datos/momentos"
import type { Respaldo } from "@/lib/dominio/respaldo"
import type { Database } from "@/lib/supabase/database.types"
import { servidor } from "../msw"

const BASE = "http://127.0.0.1:9"
afterEach(() => vi.restoreAllMocks())

const RESPALDO: Respaldo = {
  teoria: { id: "t1", titulo: "T", tesis: "Te", porQue: "P" },
  afirmaciones: [
    { id: "a1", texto: "x", cita: "c", aporte: "ap", autor: "Kilian M. Pohl", deConi: false, esPersona: true },
  ],
}

describe("leerMomentosParaLaPuerta", () => {
  it("reads nothing for a piece without a backing", async () => {
    expect(await leerMomentosParaLaPuerta(createClient<Database>(BASE, "clave-de-prueba"), null)).toEqual([])
  })

  it("shows no block and logs why when the read fails, so gate 1 still opens", async () => {
    servidor.use(http.all(`${BASE}/*`, () => HttpResponse.json({ message: "caída" }, { status: 500 })))
    const registro = vi.spyOn(console, "error").mockImplementation(() => {})
    expect(await leerMomentosParaLaPuerta(createClient<Database>(BASE, "clave-de-prueba"), RESPALDO)).toEqual([])
    expect(registro).toHaveBeenCalledWith("No pude leer los momentos del respaldo para la puerta 1", expect.any(Error))
  })
})
```

- [ ] **Step 3: Run both and watch them fail**

Run: `pnpm test:db tests/integration/momentos.test.ts`
Expected: FAIL, `Failed to resolve import "@/lib/datos/momentos"`.
Run: `pnpm exec vitest run tests/unit/momentos-lecturas.test.ts`
Expected: FAIL, same import error.

- [ ] **Step 4: Write the reader**

`lib/datos/momentos.ts`:

```ts
import type { SupabaseClient } from "@supabase/supabase-js"
import { type Momento, momentosDe } from "@/lib/dominio/escuchar"
import type { AfirmacionDeRespaldo, Respaldo } from "@/lib/dominio/respaldo"
import type { Database } from "@/lib/supabase/database.types"

type Db = SupabaseClient<Database>

/**
 * Change 5d-1: where each claim of a frozen backing is said, through Coni's session. Only the location and the
 * material are read now; the author stays the backing's, the one she signs. A claim deleted since has no row.
 */
export async function momentosDelRespaldo(
  db: Db,
  afirmaciones: readonly Pick<AfirmacionDeRespaldo, "id" | "autor">[],
): Promise<Momento[]> {
  if (afirmaciones.length === 0) return []
  const { data, error } = await db
    .from("afirmaciones")
    .select("id, ubicacion, materiales ( id, tipo, origen_url, archivo_clave )")
    .in(
      "id",
      afirmaciones.map((afirmacion) => afirmacion.id),
    )
  if (error) {
    throw new Error(`No pude leer dónde se dice cada afirmación del respaldo: ${error.message}`, { cause: error })
  }
  return momentosDe(
    afirmaciones,
    data.map((fila) => ({ id: fila.id, ubicacion: fila.ubicacion, material: fila.materiales })),
  )
}

/** Gate 1 opens even when this read fails: the failure is logged and the block is not shown. */
export async function leerMomentosParaLaPuerta(db: Db, respaldo: Respaldo | null): Promise<Momento[]> {
  if (respaldo === null) return []
  try {
    return await momentosDelRespaldo(db, respaldo.afirmaciones)
  } catch (error) {
    console.error("No pude leer los momentos del respaldo para la puerta 1", error)
    return []
  }
}
```

- [ ] **Step 5: Run both and watch them pass**

Run: `pnpm test:db tests/integration/momentos.test.ts`
Expected: PASS, 2 tests.
Run: `pnpm exec vitest run tests/unit/momentos-lecturas.test.ts`
Expected: PASS, 2 tests.

- [ ] **Step 6: Commit**

```bash
pnpm exec biome check --write lib/datos/momentos.ts tests/integration/momentos.test.ts tests/unit/momentos-lecturas.test.ts
git add lib/datos/momentos.ts tests/integration/momentos.test.ts tests/unit/momentos-lecturas.test.ts
git commit -m "Read where each claim of a frozen backing is said (5d-1)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 3: Sign the file of a fragment

**Files:**
- Modify: `lib/acciones/biblioteca.ts`, `app/(app)/biblioteca/acciones.ts`
- Test: `tests/integration/acciones-biblioteca.test.ts`, `tests/unit/biblioteca-acciones-servidor.test.ts`

- [ ] **Step 1: Write the failing integration tests**

In `tests/integration/acciones-biblioteca.test.ts`, add `vi` to the `vitest` import and `urlDelFragmento` to the
`@/lib/acciones/biblioteca` import (alphabetical, after `reprocesarMaterial`). Then add, after the `pedirTextoOriginal`
describe:

```ts
describe("urlDelFragmento", () => {
  const NO_DISPONIBLE = { ok: false, error: "Este fragmento ya no está disponible" }

  async function conArchivo(tipo: "audio" | "video", extension: string): Promise<{ id: string; clave: string }> {
    const id = await material({ tipo })
    const clave = `materiales/${id}/original.${extension}`
    await pool.query("update public.materiales set archivo_clave = $2 where id = $1", [id, clave])
    return { id, clave }
  }

  it("signs the file of an audio or a video for ten minutes", async () => {
    for (const [tipo, extension, mime] of [
      ["audio", "mp3", "audio/mpeg"],
      ["video", "mp4", "video/mp4"],
    ] as const) {
      const { id, clave } = await conArchivo(tipo, extension)
      await almacen.subir(clave, new Uint8Array([1]), mime)
      expect(await urlDelFragmento({ db: coni, almacen }, id)).toEqual({
        ok: true,
        url: `https://almacen.test/${clave}?expira=600`,
      })
    }
  })

  it("says the fragment is gone: missing object, deleted material, material without a file, no material", async () => {
    const sinObjeto = await conArchivo("audio", "mp3")
    const borrado = await conArchivo("audio", "mp3")
    await almacen.subir(borrado.clave, new Uint8Array([1]), "audio/mpeg")
    await pool.query("update public.materiales set borrar_desde = now() where id = $1", [borrado.id])
    const documento = await material()
    const registro = vi.spyOn(console, "error").mockImplementation(() => {})

    for (const id of [sinObjeto.id, borrado.id, documento, randomUUID()]) {
      expect(await urlDelFragmento({ db: coni, almacen }, id)).toEqual(NO_DISPONIBLE)
    }
    expect(registro).toHaveBeenCalledWith(`No pude firmar el fragmento del material ${sinObjeto.id}`, expect.any(Error))
    registro.mockRestore()
  })

  it("signs nothing for WAV", async () => {
    const { id, clave } = await conArchivo("audio", "mp3")
    await almacen.subir(clave, new Uint8Array([1]), "audio/mpeg")
    expect(await urlDelFragmento({ db: wav, almacen }, id)).toEqual({ ok: false, error: SOLO_CONI })
  })
})
```

- [ ] **Step 2: Write the failing server-action test**

In `tests/unit/biblioteca-acciones-servidor.test.ts`, add `urlDelFragmentoAccion` to the
`@/app/(app)/biblioteca/acciones` import (alphabetical, after `unirAutoresAccion`), then add inside
`describe("the Biblioteca's server actions", ...)`:

```ts
  it("urlDelFragmento checks Coni with the material's id and refreshes nothing: it changes nothing", async () => {
    expect(await urlDelFragmentoAccion(ID)).toEqual({ ok: true })
    expect(conSesionDeConi).toHaveBeenCalledWith("urlDelFragmento", SobreMaterial, { materialId: ID }, expect.any(Function))
    expect(revalidatePath).not.toHaveBeenCalled()
  })
```

- [ ] **Step 3: Run both and watch them fail**

Run: `pnpm test:db tests/integration/acciones-biblioteca.test.ts`
Expected: FAIL, `urlDelFragmento is not a function` (or a TS import error).
Run: `pnpm exec vitest run tests/unit/biblioteca-acciones-servidor.test.ts`
Expected: FAIL, `urlDelFragmentoAccion is not a function`.

- [ ] **Step 4: Write the action**

In `lib/acciones/biblioteca.ts`, after `pedirTextoOriginal`:

```ts
export const FRAGMENTO_NO_DISPONIBLE = "Este fragmento ya no está disponible"
/** Long enough to listen to a fragment and tap it again; the row asks again after that. */
const SEGUNDOS_DE_FRAGMENTO = 600

/**
 * Change 5d-1: a ten-minute link to the file of an uploaded audio or video, to hear one claim before signing. Its own
 * read rather than `exigirMaterialVisible`, so every way of not having the file (deleted, no file, R2 missing it or
 * down) answers the one sentence the row shows.
 */
export function urlDelFragmento(
  deps: { db: DepsBiblioteca["db"]; almacen: Pick<Almacen, "urlFirmada"> },
  materialId: string,
): Promise<Resultado<{ url: string }>> {
  return aResultado("urlDelFragmento", async () => {
    await exigirConi(deps.db)
    const { data, error } = await deps.db
      .from("materiales")
      .select("tipo, archivo_clave")
      .eq("id", materialId)
      .is("borrar_desde", null)
      .maybeSingle()
    if (error) throw new Error(`No pude leer el material ${materialId}: ${error.message}`, { cause: error })
    if (!data || (data.tipo !== "audio" && data.tipo !== "video") || data.archivo_clave === null) {
      throw new Falla(FRAGMENTO_NO_DISPONIBLE)
    }
    try {
      return { url: await deps.almacen.urlFirmada(data.archivo_clave, SEGUNDOS_DE_FRAGMENTO) }
    } catch (fallo) {
      console.error(`No pude firmar el fragmento del material ${materialId}`, fallo)
      throw new Falla(FRAGMENTO_NO_DISPONIBLE)
    }
  })
}
```

In `app/(app)/biblioteca/acciones.ts`, add `urlDelFragmento` to the `@/lib/acciones/biblioteca` import (alphabetical,
after `unirAutores`), and add after `confirmarVozAccion`:

```ts
/** A ten-minute link to a fragment's file (5d-1). It changes nothing, so nothing is refreshed. */
export async function urlDelFragmentoAccion(materialId: string) {
  return conSesionDeConi("urlDelFragmento", SobreMaterial, { materialId }, (db, d) =>
    urlDelFragmento(
      { db, almacen: { urlFirmada: (clave, segundos) => almacenReal().urlFirmada(clave, segundos) } },
      d.materialId,
    ),
  )
}
```

- [ ] **Step 5: Run both and watch them pass**

Run: `pnpm test:db tests/integration/acciones-biblioteca.test.ts`
Expected: PASS (the file's existing tests too).
Run: `pnpm exec vitest run tests/unit/biblioteca-acciones-servidor.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
pnpm exec biome check --write lib/acciones/biblioteca.ts "app/(app)/biblioteca/acciones.ts" tests/integration/acciones-biblioteca.test.ts tests/unit/biblioteca-acciones-servidor.test.ts
git add lib/acciones/biblioteca.ts "app/(app)/biblioteca/acciones.ts" tests/integration/acciones-biblioteca.test.ts tests/unit/biblioteca-acciones-servidor.test.ts
git commit -m "Sign the file of a claim's fragment for ten minutes (5d-1)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 4: The «Escuchar antes de firmar» block

**Files:**
- Create: `components/escuchar.tsx`
- Test: `tests/unit/escuchar.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { Momento } from "@/lib/dominio/escuchar"

const { urlDelFragmentoAccion } = vi.hoisted(() => ({
  urlDelFragmentoAccion: vi.fn(
    async (_materialId: string): Promise<{ ok: true; url: string } | { ok: false; error: string }> => ({
      ok: true,
      url: "https://almacen.test/materiales/m2/original.mp3?expira=600",
    }),
  ),
}))
vi.mock("@/app/(app)/biblioteca/acciones", () => ({ urlDelFragmentoAccion }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }))

import { EscucharAntesDeFirmar } from "@/components/escuchar"

const URL_M2 = "https://almacen.test/materiales/m2/original.mp3?expira=600"
const URL_M3 = "https://almacen.test/materiales/m3/original.mp4?expira=600"
const enYoutube: Momento = {
  afirmacionId: "a1",
  autor: "Kilian M. Pohl",
  desde: 621,
  hasta: null,
  origen: { tipo: "youtube", enlace: "https://youtu.be/z2TSHNK8fY8" },
}
const enArchivo: Momento = {
  afirmacionId: "a2",
  autor: "Jane P. Kim",
  desde: 30,
  hasta: null,
  origen: { tipo: "archivo", materialId: "m2" },
}
const conFin: Momento = {
  afirmacionId: "a3",
  autor: "Nils Hagen",
  desde: 90,
  hasta: 104,
  origen: { tipo: "archivo", materialId: "m3" },
}

let sonando: string[]
let pausadas: string[]

beforeEach(() => {
  vi.clearAllMocks()
  sonando = []
  pausadas = []
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (this: HTMLMediaElement) {
    sonando.push(this.src)
    return Promise.resolve()
  })
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(function (this: HTMLMediaElement) {
    pausadas.push(this.src)
  })
})

afterEach(() => vi.restoreAllMocks())

describe("EscucharAntesDeFirmar", () => {
  it("shows nothing without moments", () => {
    const { container } = render(<EscucharAntesDeFirmar momentos={[]} />)
    expect(container.innerHTML).toBe("")
  })

  it("opens a YouTube moment at its second in a new tab", () => {
    render(<EscucharAntesDeFirmar momentos={[enYoutube]} />)
    const bloque = screen.getByRole("region", { name: "Escuchar antes de firmar" })
    const enlace = within(bloque).getByRole("link", { name: "▶ Kilian M. Pohl · 10:21" })
    expect(enlace).toHaveAttribute("href", "https://www.youtube.com/watch?v=z2TSHNK8fY8&t=621s")
    expect(enlace).toHaveAttribute("target", "_blank")
  })

  it("plays a file from the claim's second for 30 seconds when it has no end", async () => {
    render(<EscucharAntesDeFirmar momentos={[enArchivo]} />)
    fireEvent.click(screen.getByRole("button", { name: "▶ Jane P. Kim · 0:30" }))
    await waitFor(() => expect(sonando).toEqual([`${URL_M2}#t=30,60`]))
    expect(urlDelFragmentoAccion).toHaveBeenCalledWith("m2")
  })

  it("plays a file up to the claim's end, and pauses there", async () => {
    urlDelFragmentoAccion.mockResolvedValueOnce({ ok: true, url: URL_M3 })
    const { container } = render(<EscucharAntesDeFirmar momentos={[conFin]} />)
    fireEvent.click(screen.getByRole("button", { name: "▶ Nils Hagen · 1:30" }))
    await waitFor(() => expect(sonando).toEqual([`${URL_M3}#t=90,104`]))
    const audio = container.querySelector("audio")
    if (!audio) throw new Error("Falta el audio")
    Object.defineProperty(audio, "currentTime", { value: 103, configurable: true })
    fireEvent.timeUpdate(audio)
    expect(pausadas).toEqual([])
    Object.defineProperty(audio, "currentTime", { value: 104, configurable: true })
    fireEvent.timeUpdate(audio)
    expect(pausadas).toEqual([`${URL_M3}#t=90,104`])
  })

  it("plays one row at a time", async () => {
    urlDelFragmentoAccion.mockResolvedValueOnce({ ok: true, url: URL_M2 }).mockResolvedValueOnce({ ok: true, url: URL_M3 })
    render(<EscucharAntesDeFirmar momentos={[enArchivo, conFin]} />)
    fireEvent.click(screen.getByRole("button", { name: "▶ Jane P. Kim · 0:30" }))
    await waitFor(() => expect(sonando).toHaveLength(1))
    fireEvent.click(screen.getByRole("button", { name: "▶ Nils Hagen · 1:30" }))
    await waitFor(() => expect(sonando).toHaveLength(2))
    expect(pausadas).toEqual([`${URL_M2}#t=30,60`])
  })

  it("says the fragment is gone when it cannot be signed", async () => {
    urlDelFragmentoAccion.mockResolvedValueOnce({ ok: false, error: "Este fragmento ya no está disponible" })
    render(<EscucharAntesDeFirmar momentos={[enArchivo]} />)
    fireEvent.click(screen.getByRole("button", { name: "▶ Jane P. Kim · 0:30" }))
    expect(await screen.findByText("Este fragmento ya no está disponible")).toBeVisible()
    expect(sonando).toEqual([])
  })

  it("shows the player's own controls when the browser refuses to start it", async () => {
    vi.mocked(HTMLMediaElement.prototype.play).mockImplementationOnce(() => Promise.reject(new Error("NotAllowedError")))
    const { container } = render(<EscucharAntesDeFirmar momentos={[enArchivo]} />)
    fireEvent.click(screen.getByRole("button", { name: "▶ Jane P. Kim · 0:30" }))
    await waitFor(() => expect(container.querySelector("audio")?.controls).toBe(true))
  })
})
```

- [ ] **Step 2: Run it and watch it fail**

Run: `pnpm exec vitest run tests/unit/escuchar.test.tsx`
Expected: FAIL, `Failed to resolve import "@/components/escuchar"`.

- [ ] **Step 3: Write the component**

`components/escuchar.tsx`:

```tsx
"use client"

import { useEffect, useId, useRef, useState } from "react"
import { urlDelFragmentoAccion } from "@/app/(app)/biblioteca/acciones"
import { Boton } from "@/components/ui/boton"
import { LineaDeError } from "@/components/ui/linea-de-error"
import { useAccion } from "@/components/use-accion"
import { enlaceAlSegundo } from "@/lib/dominio/biblioteca/youtube"
import {
  etiquetaDelMomento,
  finDelFragmento,
  type Momento,
  type MomentoParaEscuchar,
  TITULO_DE_ESCUCHAR,
} from "@/lib/dominio/escuchar"
import { cn } from "@/lib/utils"

// A row that starts tells the others, so one row plays at a time across the page.
const EMPIEZA = "conidolly:escuchar"

/** Change 5d-1: under the source line, one row per claim of the backing that can be heard. */
export function EscucharAntesDeFirmar({ momentos, className }: { momentos: readonly Momento[]; className?: string }) {
  const id = useId()
  if (momentos.length === 0) return null
  return (
    <section aria-labelledby={id} className={cn("grid gap-2", className)}>
      <h3 id={id} className="text-meta font-semibold text-tinta">
        {TITULO_DE_ESCUCHAR}
      </h3>
      <ul className="grid gap-1.5">
        {momentos.map((momento) => (
          <li key={momento.afirmacionId}>
            <FilaParaEscuchar clave={momento.afirmacionId} momento={momento} />
          </li>
        ))}
      </ul>
    </section>
  )
}

/** One moment: YouTube opens at the second in a new tab; a file plays inside the app, sound only. */
export function FilaParaEscuchar({ clave, momento }: { clave: string; momento: MomentoParaEscuchar }) {
  const etiqueta = etiquetaDelMomento(momento)
  if (momento.origen.tipo === "youtube") {
    const enlace = enlaceAlSegundo(momento.origen.enlace, momento.desde)
    if (enlace === null) return null
    return (
      <a
        href={enlace}
        target="_blank"
        rel="noopener noreferrer"
        className="text-meta text-tinta underline underline-offset-2"
      >
        {etiqueta}
      </a>
    )
  }
  return (
    <FragmentoDeArchivo
      clave={clave}
      materialId={momento.origen.materialId}
      desde={momento.desde}
      fin={finDelFragmento(momento)}
      etiqueta={etiqueta}
    />
  )
}

function FragmentoDeArchivo({
  clave,
  materialId,
  desde,
  fin,
  etiqueta,
}: {
  clave: string
  materialId: string
  desde: number
  fin: number
  etiqueta: string
}) {
  const audio = useRef<HTMLAudioElement>(null)
  const [controles, setControles] = useState(false)
  const pedido = useAccion()

  useEffect(() => {
    function alEmpezarOtra(evento: Event) {
      if (evento instanceof CustomEvent && evento.detail !== clave) audio.current?.pause()
    }
    window.addEventListener(EMPIEZA, alEmpezarOtra)
    return () => window.removeEventListener(EMPIEZA, alEmpezarOtra)
  }, [clave])

  function sonar(url: string) {
    const elemento = audio.current
    if (!elemento) return
    window.dispatchEvent(new CustomEvent(EMPIEZA, { detail: clave }))
    // The media fragment starts and stops the file at the claim; the time check below stops it where it is ignored.
    elemento.src = `${url}#t=${desde},${fin}`
    // A browser that refuses to start sound after the link arrives (iOS, outside the tap) gets its own controls.
    elemento.play().catch(() => setControles(true))
  }

  function escuchar() {
    pedido.ejecutar(
      () => urlDelFragmentoAccion(materialId),
      ({ url }) => sonar(url),
    )
  }

  function alAvanzar() {
    const elemento = audio.current
    if (elemento && elemento.currentTime >= fin) elemento.pause()
  }

  return (
    <div className="grid gap-1">
      <Boton variante="callado" tamano="chico" cargando={pedido.pendiente} onClick={escuchar} className="justify-self-start">
        {etiqueta}
      </Boton>
      <audio
        ref={audio}
        preload="none"
        controls={controles}
        onTimeUpdate={alAvanzar}
        className={controles ? "w-full" : "hidden"}
      >
        <track kind="captions" />
      </audio>
      {pedido.error ? <LineaDeError>{pedido.error}</LineaDeError> : null}
    </div>
  )
}
```

- [ ] **Step 4: Run it and watch it pass**

Run: `pnpm exec vitest run tests/unit/escuchar.test.tsx`
Expected: PASS, 7 tests. If `Boton` adds text to the accessible name while `cargando`, the tests still find it once
the request ends; do not change the label.

- [ ] **Step 5: Commit**

```bash
pnpm exec biome check --write components/escuchar.tsx tests/unit/escuchar.test.tsx
head -1 components/escuchar.tsx   # must print "use client"
git add components/escuchar.tsx tests/unit/escuchar.test.tsx
git commit -m "Add the «Escuchar antes de firmar» block, one row at a time (5d-1)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 5: Show the block at both gate-1 screens

**Files:**
- Modify: `app/(app)/guion/[id]/pantalla-guion.tsx`, `app/(app)/guion/[id]/page.tsx`,
  `app/(app)/guion/[id]/pantalla-carrusel.tsx`, `app/(app)/guion/[id]/carrusel.tsx`
- Test: `tests/unit/pantalla-guion.test.tsx`, `tests/unit/pantalla-carrusel.test.tsx`

- [ ] **Step 1: Write the failing tests**

In both `tests/unit/pantalla-guion.test.tsx` and `tests/unit/pantalla-carrusel.test.tsx`, next to the other
`vi.mock` calls, add:

```ts
vi.mock("@/app/(app)/biblioteca/acciones", () => ({ urlDelFragmentoAccion: vi.fn() }))
```

In `tests/unit/pantalla-guion.test.tsx`, add `momentos: [],` to the object `datos()` returns (after `fuente: null,`),
and add next to the existing source-line test:

```tsx
  it("offers «Escuchar antes de firmar» under the source line, one row per moment", () => {
    const momento = {
      afirmacionId: "a1",
      autor: "Kilian M. Pohl",
      desde: 621,
      hasta: null,
      origen: { tipo: "youtube" as const, enlace: "https://youtu.be/z2TSHNK8fY8" },
    }
    render(<PantallaGuion datos={datos({ fuente: "Fuente: OMS · Informe (2025)", momentos: [momento] })} />)
    const lectura = screen.getByRole("region", { name: "2. Revisa el guion" })
    const fuente = within(lectura).getByText("Fuente: OMS · Informe (2025)")
    const bloque = within(lectura).getByRole("region", { name: "Escuchar antes de firmar" })
    expect(within(bloque).getByRole("link", { name: "▶ Kilian M. Pohl · 10:21" })).toHaveAttribute(
      "href",
      "https://www.youtube.com/watch?v=z2TSHNK8fY8&t=621s",
    )
    expect(fuente.compareDocumentPosition(bloque) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it("shows no «Escuchar» block without moments", () => {
    render(<PantallaGuion datos={datos({ fuente: "Fuente: OMS · Informe (2025)" })} />)
    expect(screen.queryByRole("region", { name: "Escuchar antes de firmar" })).toBeNull()
  })
```

In `tests/unit/pantalla-carrusel.test.tsx`, add `momentos: [],` to `DATOS` (after `explicacion: null,`), and add a test
in its main describe:

```tsx
  it("offers «Escuchar antes de firmar» after the slides when the backing has moments", () => {
    const momento = {
      afirmacionId: "a1",
      autor: "Kilian M. Pohl",
      desde: 621,
      hasta: null,
      origen: { tipo: "youtube" as const, enlace: "https://youtu.be/z2TSHNK8fY8" },
    }
    render(<PantallaCarrusel datos={{ ...DATOS, momentos: [momento] }} />)
    const laminas = screen.getByRole("region", { name: "1. Revisa las láminas" })
    const bloque = screen.getByRole("region", { name: "Escuchar antes de firmar" })
    expect(within(bloque).getByRole("link", { name: "▶ Kilian M. Pohl · 10:21" })).toBeVisible()
    expect(laminas.compareDocumentPosition(bloque) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
```

If `within` is not already imported in that file, add it to its `@testing-library/react` import. The slides
section is named by `TEXTO_REVISA_LAMINAS` («1. Revisa las láminas», `app/(app)/guion/[id]/textos.ts:57`).

- [ ] **Step 2: Run them and watch them fail**

Run: `pnpm exec vitest run tests/unit/pantalla-guion.test.tsx tests/unit/pantalla-carrusel.test.tsx`
Expected: FAIL, the «Escuchar antes de firmar» region is not found (and `tsc` would reject `momentos` on the data
types).

- [ ] **Step 3: Wire the reel's gate 1**

`app/(app)/guion/[id]/pantalla-guion.tsx`:
- Add imports: `import { EscucharAntesDeFirmar } from "@/components/escuchar"` and
  `import type { Momento } from "@/lib/dominio/escuchar"`.
- In `DatosDeGuion`, after `fuente: string | null`:

```ts
  /** Where each claim of the backing is said (5d-1); empty without a backing. */
  momentos: Momento[]
```

- Replace:

```tsx
            {datos.fuente ? <LineaDeFuente texto={datos.fuente} className="mt-4 border-t border-hilo pt-4" /> : null}
```

with:

```tsx
            {datos.fuente ? <LineaDeFuente texto={datos.fuente} className="mt-4 border-t border-hilo pt-4" /> : null}
            <EscucharAntesDeFirmar momentos={datos.momentos} className="mt-4 border-t border-hilo pt-4" />
```

`app/(app)/guion/[id]/page.tsx`:
- Add import: `import { leerMomentosParaLaPuerta } from "@/lib/datos/momentos"`.
- Replace:

```ts
  const [avatares, conVersionDeClaude, grabacion, aviso] = await Promise.all([
    avataresParaElegir(db),
    tieneVersionDeClaude({ db }, fila.id),
    leerDatosDeGrabacion(db, { fila, estado: fila.estado, guion: fila.guion, zona: contexto.horario.zona }),
    avisoDeLaPieza(db, fila),
  ])
```

with:

```ts
  const respaldo = leerRespaldo(fila.respaldo)
  const [avatares, conVersionDeClaude, grabacion, aviso, momentos] = await Promise.all([
    avataresParaElegir(db),
    tieneVersionDeClaude({ db }, fila.id),
    leerDatosDeGrabacion(db, { fila, estado: fila.estado, guion: fila.guion, zona: contexto.horario.zona }),
    avisoDeLaPieza(db, fila),
    leerMomentosParaLaPuerta(db, respaldo),
  ])
```

- Replace `fuente: lineaDeFuente(leerRespaldo(fila.respaldo)?.afirmaciones ?? []),` with:

```ts
          fuente: lineaDeFuente(respaldo?.afirmaciones ?? []),
          momentos,
```

- [ ] **Step 4: Wire the carousel's gate 1**

`app/(app)/guion/[id]/pantalla-carrusel.tsx`:
- Add imports: `import { EscucharAntesDeFirmar } from "@/components/escuchar"` and
  `import type { Momento } from "@/lib/dominio/escuchar"`.
- In `DatosDeCarrusel`, after `explicacion: string | null`:

```ts
  /** Where each claim of the backing is said (5d-1); empty without a backing. */
  momentos: Momento[]
```

- Replace:

```tsx
          <Seccion titulo={TEXTO_REVISA_LAMINAS} id="laminas" cifra={`${datos.laminas.length} láminas`}>
            <LaminasEnLectura laminas={datos.laminas} />
          </Seccion>
```

with:

```tsx
          <Seccion titulo={TEXTO_REVISA_LAMINAS} id="laminas" cifra={`${datos.laminas.length} láminas`}>
            <LaminasEnLectura laminas={datos.laminas} />
          </Seccion>
          {/* A carousel bakes its source into the slides: the block follows them (spec 5d-1, plan note). */}
          <EscucharAntesDeFirmar momentos={datos.momentos} className="mt-8" />
```

`app/(app)/guion/[id]/carrusel.tsx`:
- Add imports: `import { leerMomentosParaLaPuerta } from "@/lib/datos/momentos"` and
  `import { leerRespaldo } from "@/lib/datos/respaldo"`.
- In `case "guion_por_aprobar"`, replace:

```ts
      const [carrusel, cambios] = await Promise.all([
        leerCarruselVigente(db, fila.id),
        contarCambiosDeTexto(db, fila.id),
      ])
```

with:

```ts
      const [carrusel, cambios, momentos] = await Promise.all([
        leerCarruselVigente(db, fila.id),
        contarCambiosDeTexto(db, fila.id),
        leerMomentosParaLaPuerta(db, leerRespaldo(fila.respaldo)),
      ])
```

- In the `datos={{ ... }}` of `PantallaCarrusel`, after `explicacion: fila.explicacion,` add `momentos,`.

- [ ] **Step 5: Run them and watch them pass, then type-check**

Run: `pnpm exec vitest run tests/unit/pantalla-guion.test.tsx tests/unit/pantalla-carrusel.test.tsx`
Expected: PASS.
Run: `pnpm type`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
pnpm exec biome check --write "app/(app)/guion/[id]/pantalla-guion.tsx" "app/(app)/guion/[id]/page.tsx" "app/(app)/guion/[id]/pantalla-carrusel.tsx" "app/(app)/guion/[id]/carrusel.tsx" tests/unit/pantalla-guion.test.tsx tests/unit/pantalla-carrusel.test.tsx
head -1 "app/(app)/guion/[id]/pantalla-guion.tsx" "app/(app)/guion/[id]/pantalla-carrusel.tsx"   # both "use client"
git add "app/(app)/guion/[id]/pantalla-guion.tsx" "app/(app)/guion/[id]/page.tsx" "app/(app)/guion/[id]/pantalla-carrusel.tsx" "app/(app)/guion/[id]/carrusel.tsx" tests/unit/pantalla-guion.test.tsx tests/unit/pantalla-carrusel.test.tsx
git commit -m "Show «Escuchar antes de firmar» at both gate-1 screens (5d-1)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 6: E2E, a reel's gate 1 opens YouTube at the second

**Files:**
- Test: `tests/e2e/guion.spec.ts`

- [ ] **Step 1: Write the failing E2E**

Add `respaldoDe` to the `./escena` import. Add after the test «gate 1 shows the source of its backing after the
script»:

```ts
test("gate 1 offers «Escuchar» with the YouTube link at the claim's second", async ({ page }) => {
  const sufijo = Date.now().toString(36)
  const { rows: autores } = await pool.query<{ id: string }>(
    "insert into public.autores (nombre, tipo) values ($1, 'persona') returning id",
    [`Kilian M. Pohl ${sufijo}`],
  )
  const autor = autores[0]?.id
  const { rows: materiales } = await pool.query<{ id: string }>(
    `insert into public.materiales (titulo, tipo, autor_id, rol, origen_url, texto_pegado, declaracion_sin_pacientes_en, subido_por, estado)
     values ($1, 'link', $2, 'referente', 'https://youtu.be/z2TSHNK8fY8', 'transcripción', now(), $3, 'listo') returning id`,
    [`Panel ${sufijo} - AI4MH Symposium 2026`, autor, CONI],
  )
  const material = materiales[0]?.id
  const { rows: afirmaciones } = await pool.query<{ id: string }>(
    `insert into public.afirmaciones (material_id, autor_id, tramo, ubicacion, texto, cita, tipo, evidencia)
     values ($1, $2, 0, '{"segundo":621,"hablante":"speaker_0","pista":"voz"}'::jsonb, 'Lo que afirma.', 'What he says.', 'dato', 'estudio')
     returning id`,
    [material, autor],
  )
  const afirmacion = afirmaciones[0]?.id
  if (!autor || !material || !afirmacion) throw new Error("No se sembró la afirmación del simposio")
  const base = respaldoDe(PIEZAS.guion)
  const idea = await sembrarIdea({ pilar: "practica-clinica", gancho: PIEZAS.guion.titulo })
  const id = await sembrarPieza("guion_por_aprobar", {
    titulo: PIEZAS.guion.titulo,
    idea_id: idea,
    guion: GUION_VALIDO,
    texto: TEXTO_VALIDO,
    respaldo: {
      ...base,
      afirmaciones: [
        {
          id: afirmacion,
          texto: "Lo que afirma.",
          cita: "What he says.",
          aporte: "aporta",
          autor: `Kilian M. Pohl ${sufijo}`,
          deConi: false,
          esPersona: true,
        },
      ],
    },
  })

  try {
    await page.goto(`/guion/${id}`)
    const bloque = page.getByRole("region", { name: "Escuchar antes de firmar" })
    const enlace = bloque.getByRole("link", { name: `▶ Kilian M. Pohl ${sufijo} · 10:21` })
    await expect(enlace).toHaveAttribute("href", "https://www.youtube.com/watch?v=z2TSHNK8fY8&t=621s")
    await expect(enlace).toHaveAttribute("target", "_blank")
  } finally {
    await pool.query("delete from public.materiales where id = $1", [material])
    await pool.query("delete from public.autores where id = $1", [autor])
  }
})
```

- [ ] **Step 2: Watch it fail, then pass**

Task 5 is already committed, so see the red step by hiding the block for one run: comment out the
`<EscucharAntesDeFirmar ... />` line in `app/(app)/guion/[id]/pantalla-guion.tsx` (do not commit that).

Run: `pnpm exec playwright test tests/e2e/guion.spec.ts -g "Escuchar"`
Expected: FAIL, the region «Escuchar antes de firmar» is not found.

Restore the line (`git checkout -- "app/(app)/guion/[id]/pantalla-guion.tsx"`), then:

Run: `pnpm exec playwright test tests/e2e/guion.spec.ts`
Expected: PASS, the whole file.

- [ ] **Step 3: Commit**

```bash
pnpm exec biome check --write tests/e2e/guion.spec.ts
git add tests/e2e/guion.spec.ts
git commit -m "E2E: gate 1 opens a claim's YouTube moment at its second (5d-1)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 7: Verify Part 1

- [ ] `pnpm type` : no errors.
- [ ] `pnpm lint` : no errors.
- [ ] `pnpm test:run` : all unit tests green.
- [ ] One at a time: `pnpm test:db tests/integration/momentos.test.ts`, then
  `pnpm test:db tests/integration/acciones-biblioteca.test.ts`. Both green.
- [ ] `pnpm exec playwright test tests/e2e/guion.spec.ts`, then the visual and accessibility suites that render gate 1
  (`pnpm exec playwright test tests/e2e/escena.spec.ts` or the files that import `sembrarEscena`; find them with
  `grep -l sembrarEscena tests/e2e/*.ts`), one at a time. Green. Their frozen backings point to claim ids that do not
  exist, so they show no block and their captures do not change.
- [ ] Render the real route once: `pnpm dev`, then in the browser signed in as Coni (local) open a gate-1 reel and a
  gate-1 carousel (`/guion/<id>`) that the E2E seeded; check the page answers 200 and the dev log has no `Error`.
  Carousel gate 1: seed one with `sembrarPieza("guion_por_aprobar", { tipo: "carrusel", ... })` as the carousel E2E does
  if none is at hand.
- [ ] `grep -n "—" components/escuchar.tsx lib/dominio/escuchar.ts lib/datos/momentos.ts` prints nothing.
- [ ] `head -1` of every client file touched prints `"use client"`.

### Task 8: Roll out Part 1

- [ ] Push and open the PR: `git push -u origin feat/escuchar-5d1`, then
  `gh pr create --title "5d-1: «Escuchar antes de firmar» at gate 1" --body "<summary, refs #20>"` with the PR body
  ending in `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
- [ ] Wait for CI in the background; fix anything red with a new commit.
- [ ] Merge when CI is green and the review is done (no migration, no Trigger deploy).
- [ ] Confirm production serves it: the Vercel production deployment for the merge SHA is READY.
- [ ] Move the board card of #20 for 5d-1 to its done column.

---

# Part 2: 5d-2 the «Fuente:» line with the event (branch `feat/fuente-evento-5d2`)

Set up once:

```bash
cd /Users/fede/Projects/estudio-coni
git fetch origin
git worktree add .worktrees/fuente-evento-5d2 -b feat/fuente-evento-5d2 origin/main
cd .worktrees/fuente-evento-5d2
pnpm install --frozen-lockfile
```

### Task 9: Group the line by event

**Files:**
- Modify: `lib/dominio/fuente.ts`, `lib/dominio/respaldo.ts` (only `ajenoDelRespaldo`),
  `lib/proveedores/anthropic/secciones.ts`, `lib/proveedores/anthropic/guion.ts`, `lib/proveedores/anthropic/carrusel.ts`
- Test: `tests/unit/fuente.test.ts`, `tests/unit/anthropic.test.ts`

- [ ] **Step 1: Write the failing tests**

In `tests/unit/fuente.test.ts`, change the import to:

```ts
import { conLineaDeFuente, DE_CONI, describirFuente, fuentesCitadas, lineaDeFuente } from "@/lib/dominio/fuente"
```

Add after the `de` and `deConi` helpers:

```ts
const SIMPOSIO = { nombre: "AI for Mental Health Symposium", anio: 2026 }
const enEvento = (
  autor: string,
  esPersona: boolean,
  evento: { nombre: string; anio: number | null } = SIMPOSIO,
  anio: number | null = 2026,
) => ({ deConi: false, esPersona, fuente: { autor, titulo: `${autor} - AI4MH Symposium 2026`, anio, evento } })
```

Add a new describe after `describe("lineaDeFuente", ...)`:

```ts
describe("lineaDeFuente with an event (change 5d-2)", () => {
  it.each([
    [
      "one speaker",
      [enEvento("Kilian M. Pohl", true)],
      "Fuente: Kilian M. Pohl, en el AI for Mental Health Symposium (2026)",
    ],
    [
      "the same speaker twice counts once",
      [enEvento("Kilian M. Pohl", true), enEvento("Kilian M. Pohl", true)],
      "Fuente: Kilian M. Pohl, en el AI for Mental Health Symposium (2026)",
    ],
    [
      "two speakers",
      [enEvento("Kilian M. Pohl", true), enEvento("Jane P. Kim", true)],
      "Fuente: Kilian M. Pohl y Jane P. Kim, en el AI for Mental Health Symposium (2026)",
    ],
    [
      "three speakers",
      [enEvento("Kilian M. Pohl", true), enEvento("Jane P. Kim", true), enEvento("Nils Hagen", true)],
      "Fuente: Kilian M. Pohl, Jane P. Kim y 1 más, en el AI for Mental Health Symposium (2026)",
    ],
    [
      "only the institution",
      [enEvento("Stanford AI for Mental Health", false)],
      "Fuente: AI for Mental Health Symposium (2026)",
    ],
    [
      "a person and the institution name the person only",
      [enEvento("Stanford AI for Mental Health", false), enEvento("Kilian M. Pohl", true)],
      "Fuente: Kilian M. Pohl, en el AI for Mental Health Symposium (2026)",
    ],
    [
      "the material's year when the event has none",
      [enEvento("Ana Pérez", true, { nombre: "Simposio X", anio: null }, 2025)],
      "Fuente: Ana Pérez, en el Simposio X (2025)",
    ],
    [
      "no year at all, no parentheses",
      [enEvento("Ana Pérez", true, { nombre: "Simposio X", anio: null }, null)],
      "Fuente: Ana Pérez, en el Simposio X",
    ],
    [
      "an event and a work",
      [enEvento("Kilian M. Pohl", true), de("OMS", "Informe", 2025)],
      "Fuentes: Kilian M. Pohl, en el AI for Mental Health Symposium (2026); OMS · Informe (2025)",
    ],
    [
      "three groups",
      [enEvento("Kilian M. Pohl", true), de("OMS", "Informe", 2025), de("APA", "Guía")],
      "Fuentes: Kilian M. Pohl, en el AI for Mental Health Symposium (2026); OMS · Informe (2025) y 1 más",
    ],
  ])("%s", (_caso, apoyos, esperada) => {
    expect(lineaDeFuente(apoyos)).toBe(esperada)
  })
})
```

Replace the body of `describe("fuentesCitadas", ...)` test line

```ts
    expect(fuentesCitadas([deConi, de("A", "1"), de("B", "2"), de("C", "3")]).map((f) => f.autor)).toEqual(["A", "B"])
```

with:

```ts
    expect(fuentesCitadas([deConi, de("A", "1"), de("B", "2"), de("C", "3")]).map(describirFuente)).toEqual([
      "A · 1",
      "B · 2",
    ])
```

and add in the same describe:

```ts
  it("gives the writer an event's speakers as one source, as the line names them", () => {
    expect(
      fuentesCitadas([enEvento("Kilian M. Pohl", true), enEvento("Jane P. Kim", true)]).map(describirFuente),
    ).toEqual(["Kilian M. Pohl y Jane P. Kim, en el AI for Mental Health Symposium (2026)"])
  })
```

In `tests/unit/anthropic.test.ts`, after the test «gives LinkedIn the sources to cite and keeps them out of the script
and the caption», add:

```ts
  it("gives LinkedIn an event's speakers as one source, as the line names them (5d-2)", async () => {
    const pedidos = respondiendo(() => HttpResponse.json(conTexto(guionOk)))
    await escribir({
      respaldo: RESPALDO,
      fuentes: [{ nombre: "AI for Mental Health Symposium", anio: 2026, personas: ["Kilian M. Pohl", "Jane P. Kim"] }],
    })
    expect(textoDelPedido(pedidos[0])).toContain(
      "- Kilian M. Pohl y Jane P. Kim, en el AI for Mental Health Symposium (2026)",
    )
  })
```

- [ ] **Step 2: Run them and watch them fail**

Run: `pnpm exec vitest run tests/unit/fuente.test.ts tests/unit/anthropic.test.ts`
Expected: FAIL. The event cases print the material line (for example
`Fuente: Kilian M. Pohl · Kilian M. Pohl - AI4MH Symposium 2026 (2026)`), and the writer test prints
`- undefined · undefined (2026)`.

- [ ] **Step 3: Write the grouping**

Replace `lib/dominio/fuente.ts` up to (and not including) `/** The line Coni reads under a hook or a script ...` with:

```ts
import { AVISO_AVATAR } from "@/lib/dominio/revision"

/** The event a material was presented at (5b-1 `fuentes`), when WAV assigned one (change 5d-2). */
export interface Evento {
  nombre: string
  anio: number | null
}

/** Where a claim comes from: its author and, when WAV loaded them, the work's title and year, and its event. */
export interface Fuente {
  autor: string
  titulo: string | null
  anio: number | null
  /** Absent when the material has no event, and on backings stored before 5d-2. */
  evento?: Evento
}

/** A claim as far as its source goes; `fuente` is absent on backings stored before sources existed. */
export interface ApoyoConFuente {
  deConi: boolean
  /** The author is a person: an event names its person speakers only. */
  esPersona?: boolean
  fuente?: Fuente | null
}

/** An event cited once, with its person speakers in order of first appearance; none when only an institution speaks. */
export interface EventoCitado {
  nombre: string
  anio: number | null
  personas: string[]
}

/** What the line and the writer cite: a work, or an event with its speakers. */
export type FuenteCitada = Fuente | EventoCitado

export const esEventoCitado = (fuente: FuenteCitada): fuente is EventoCitado => "personas" in fuente

export const DE_CONI = "De Coni"
/** How many sources the line names before "y N más", and how many the texts may cite. */
export const FUENTES_NOMBRADAS = 2

const claveDeObra = (f: Fuente) => `obra:${JSON.stringify([f.autor, f.titulo, f.anio])}`
const claveDeEvento = (e: Evento) => `evento:${JSON.stringify([e.nombre, e.anio])}`

/** Third-party sources, once each, in the order of the claims: an event's claims make one source. */
export function fuentesAjenas(apoyos: readonly ApoyoConFuente[]): FuenteCitada[] {
  const vistas = new Map<string, FuenteCitada>()
  for (const apoyo of apoyos) {
    const fuente = apoyo.fuente
    if (apoyo.deConi || !fuente) continue
    if (fuente.evento === undefined) {
      const clave = claveDeObra(fuente)
      if (!vistas.has(clave)) vistas.set(clave, { autor: fuente.autor, titulo: fuente.titulo, anio: fuente.anio })
      continue
    }
    const clave = claveDeEvento(fuente.evento)
    const visto = vistas.get(clave)
    // The event's year, else the material's (never guessed).
    const grupo: EventoCitado =
      visto !== undefined && esEventoCitado(visto)
        ? visto
        : { nombre: fuente.evento.nombre, anio: fuente.evento.anio ?? fuente.anio, personas: [] }
    if (apoyo.esPersona === true && !grupo.personas.includes(fuente.autor)) grupo.personas.push(fuente.autor)
    vistas.set(clave, grupo)
  }
  return [...vistas.values()]
}

export function fuentesCitadas(apoyos: readonly ApoyoConFuente[]): FuenteCitada[] {
  return fuentesAjenas(apoyos).slice(0, FUENTES_NOMBRADAS)
}

function describirEvento({ nombre, anio, personas }: EventoCitado): string {
  const evento = anio === null ? nombre : `${nombre} (${anio})`
  if (personas.length === 0) return evento
  const quienes =
    personas.length === 1
      ? personas[0]
      : personas.length === 2
        ? `${personas[0]} y ${personas[1]}`
        : `${personas[0]}, ${personas[1]} y ${personas.length - 2} más`
  return `${quienes}, en el ${evento}`
}

export function describirFuente(fuente: FuenteCitada): string {
  if (esEventoCitado(fuente)) return describirEvento(fuente)
  const { autor, titulo, anio } = fuente
  if (titulo === null) return autor
  return anio === null ? `${autor} · ${titulo}` : `${autor} · ${titulo} (${anio})`
}
```

`lineaDeFuente` and `conLineaDeFuente` stay as they are (they already go through `fuentesAjenas` and `describirFuente`).

In `lib/dominio/respaldo.ts`:
- Change the first import to `import { esEventoCitado, type Fuente, fuentesCitadas } from "@/lib/dominio/fuente"`.
- In `ajenoDelRespaldo`, replace:

```ts
    citadas: citadas.map((f) => f.autor),
    titulosCitados: [...new Set(citadas.flatMap((f) => (f.titulo === null ? [] : [f.titulo])))],
```

with:

```ts
    // An event names its person speakers and the event itself; a work, its author and title.
    citadas: citadas.flatMap((f) => (esEventoCitado(f) ? f.personas : [f.autor])),
    titulosCitados: [
      ...new Set(citadas.flatMap((f) => (esEventoCitado(f) ? [f.nombre] : f.titulo === null ? [] : [f.titulo]))),
    ],
```

Writer types (the prompt text for a work stays byte for byte):
- `lib/proveedores/anthropic/secciones.ts`: import `{ describirFuente, type FuenteCitada }` instead of
  `{ describirFuente, type Fuente }`; signature `export function seccionDeFuentes(fuentes: readonly FuenteCitada[]): string`.
- `lib/proveedores/anthropic/guion.ts`: `import type { FuenteCitada } from "@/lib/dominio/fuente"` instead of `Fuente`;
  both `fuentes: readonly Fuente[]` become `fuentes: readonly FuenteCitada[]`.
- `lib/proveedores/anthropic/carrusel.ts`: same two changes.

- [ ] **Step 4: Run them and watch them pass, then type-check**

Run: `pnpm exec vitest run tests/unit/fuente.test.ts tests/unit/anthropic.test.ts tests/unit/anthropic-instrucciones.test.ts tests/unit/respaldo-dominio.test.ts`
Expected: PASS (the old source and writer cases unchanged).
Run: `pnpm type`
Expected: no errors.

- [ ] **Step 5: Commit**

```bash
pnpm exec biome check --write lib/dominio/fuente.ts lib/dominio/respaldo.ts lib/proveedores/anthropic/secciones.ts lib/proveedores/anthropic/guion.ts lib/proveedores/anthropic/carrusel.ts tests/unit/fuente.test.ts tests/unit/anthropic.test.ts
git add lib/dominio/fuente.ts lib/dominio/respaldo.ts lib/proveedores/anthropic/secciones.ts lib/proveedores/anthropic/guion.ts lib/proveedores/anthropic/carrusel.ts tests/unit/fuente.test.ts tests/unit/anthropic.test.ts
git commit -m "Name an event's speakers in the source line and for the writer (5d-2)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 10: Keep the event in the frozen backing and its hash

**Files:**
- Modify: `lib/dominio/respaldo.ts` (`huellaDeRespaldo`), `lib/datos/respaldo.ts`
- Test: `tests/unit/respaldo-dominio.test.ts`

- [ ] **Step 1: Write the failing tests**

In `tests/unit/respaldo-dominio.test.ts`, inside `describe("respaldo con fuente", ...)` after the existing tests, add:

```ts
  it("hashes a backing with sources but no event exactly as before 5d-2 (signed pieces keep their hash)", () => {
    expect(huellaDeRespaldo(leerRespaldo(conFuente))).toBe(
      '["t1","T","Te","P",[["a1","x1","c1","ap1","OMS",false,false,"OMS","Informe",2025],["a2","x2","c2","ap2","Ana Pérez",false,true,"Ana Pérez","Informe",2025]]]',
    )
  })
```

Add a new describe after it:

```ts
describe("respaldo con evento (change 5d-2)", () => {
  const conEvento = {
    ...GUARDADO,
    afirmaciones: GUARDADO.afirmaciones.map((a) => ({
      ...a,
      fuente: { autor: a.autor, titulo: "Informe", anio: 2025, evento: { nombre: "Simposio X", anio: 2026 } },
    })),
  }

  it("signs the event after the source", () => {
    expect(huellaDeRespaldo(leerRespaldo(conEvento))).toBe(
      '["t1","T","Te","P",[["a1","x1","c1","ap1","OMS",false,false,"OMS","Informe",2025,"Simposio X",2026],["a2","x2","c2","ap2","Ana Pérez",false,true,"Ana Pérez","Informe",2025,"Simposio X",2026]]]',
    )
  })

  it("keeps the event when written back", () => {
    expect(respaldoAJson(leerRespaldo(conEvento))).toEqual(conEvento)
  })

  it("lists the event's person speakers and the event for the revision", () => {
    expect(ajenoDelRespaldo(leerRespaldo(conEvento))).toMatchObject({
      citadas: ["Ana Pérez"],
      titulosCitados: ["Simposio X"],
    })
  })
})
```

- [ ] **Step 2: Run it and watch the new event tests fail**

Run: `pnpm exec vitest run tests/unit/respaldo-dominio.test.ts`
Expected: the no-event hash test PASSES (it freezes today's string); the three event tests FAIL, because zod strips
`evento` (the hash lacks `"Simposio X",2026`, the JSON lacks `evento`, and `citadas` is `["Ana Pérez","OMS"]`).

- [ ] **Step 3: Keep the event**

`lib/dominio/respaldo.ts`, in `huellaDeRespaldo`, replace:

```ts
    const base = [a.id, a.texto, a.cita, a.aporte, a.autor, a.deConi, a.esPersona]
    // Only when present, so a backing stored before sources hashes exactly as before (amendment 12).
    return a.fuente === undefined ? base : [...base, a.fuente.autor, a.fuente.titulo, a.fuente.anio]
```

with:

```ts
    const base = [a.id, a.texto, a.cita, a.aporte, a.autor, a.deConi, a.esPersona]
    // Only when present, so a backing stored before sources hashes exactly as before (amendment 12).
    if (a.fuente === undefined) return base
    const conFuente = [...base, a.fuente.autor, a.fuente.titulo, a.fuente.anio]
    // The same for the event (5d-2): every piece signed without one keeps its hash.
    return a.fuente.evento === undefined ? conFuente : [...conFuente, a.fuente.evento.nombre, a.fuente.evento.anio]
```

`lib/datos/respaldo.ts`, replace the `fuente` field of the zod schema:

```ts
      fuente: z
        .object({ autor: z.string(), titulo: z.string().nullable(), anio: z.number().int().nullable() })
        .optional(),
```

with:

```ts
      fuente: z
        .object({
          autor: z.string(),
          titulo: z.string().nullable(),
          anio: z.number().int().nullable(),
          // Omitted, never null, when the material has no event (5d-2).
          evento: z.object({ nombre: z.string(), anio: z.number().int().nullable() }).optional(),
        })
        .optional(),
```

and in `respaldoAJson` replace:

```ts
      ...(a.fuente === undefined
        ? {}
        : { fuente: { autor: a.fuente.autor, titulo: a.fuente.titulo, anio: a.fuente.anio } }),
```

with:

```ts
      ...(a.fuente === undefined
        ? {}
        : {
            fuente: {
              autor: a.fuente.autor,
              titulo: a.fuente.titulo,
              anio: a.fuente.anio,
              ...(a.fuente.evento === undefined
                ? {}
                : { evento: { nombre: a.fuente.evento.nombre, anio: a.fuente.evento.anio } }),
            },
          }),
```

- [ ] **Step 4: Run it and watch it pass**

Run: `pnpm exec vitest run tests/unit/respaldo-dominio.test.ts tests/unit/fuente.test.ts`
Expected: PASS, including «hashes byte for byte as before» and the new no-event freeze.

- [ ] **Step 5: Commit**

```bash
pnpm exec biome check --write lib/dominio/respaldo.ts lib/datos/respaldo.ts tests/unit/respaldo-dominio.test.ts
git add lib/dominio/respaldo.ts lib/datos/respaldo.ts tests/unit/respaldo-dominio.test.ts
git commit -m "Freeze and sign the event of a backing, old hashes unchanged (5d-2)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 11: `respaldo_de_idea` carries the event

**Files:**
- Create: `supabase/migrations/20261216000100_respaldo_con_evento.sql`
- Modify: `tests/integration/siembra.ts`
- Test: `tests/integration/fuente-esquema.test.ts`

- [ ] **Step 1: Add the seed helper and write the failing test**

`tests/integration/siembra.ts`, after `sembrarIdeaDelMotor`:

```ts
/** Puts every material behind an engine idea's claims in one event (change 5d-2), as `asignar_fuente` would. */
export async function sembrarEventoDeIdea(ideaId: string, nombre: string, anio: number | null): Promise<void> {
  const { rows } = await pool.query<{ id: string }>(
    "insert into public.fuentes (nombre, anio) values ($1, $2) returning id",
    [nombre, anio],
  )
  const fuente = rows[0]?.id
  if (!fuente) throw new Error(`No se creó el evento ${nombre}`)
  await pool.query(
    `update public.materiales m set fuente_id = $2
      where m.id in (select f.material_id from public.ideas i
                       join public.teoria_afirmaciones ta on ta.teoria_id = i.teoria_id
                       join public.afirmaciones f on f.id = ta.afirmacion_id
                      where i.id = $1)`,
    [ideaId, fuente],
  )
}
```

`tests/integration/fuente-esquema.test.ts`:
- Imports: add `import { randomUUID } from "node:crypto"` at the top and `sembrarEventoDeIdea` to the `./siembra` import.
- `afterAll` becomes:

```ts
afterAll(async () => {
  await vaciarMotor()
  // After the materials: an event a material still points to cannot go (on delete restrict).
  await pool.query("delete from public.fuentes where nombre like 'Simposio Siembra%'")
  await pool.end()
})
```

- Inside `describe("respaldo_de_idea con fuente", ...)` add (the existing first test already proves a claim without
  event has no `evento` key, because it uses `toEqual`):

```ts
  it("adds the event of the claim's material when it has one (change 5d-2)", async () => {
    const nombre = `Simposio Siembra ${randomUUID().slice(0, 8)}`
    const idea = await sembrarIdeaDelMotor({
      gancho: "Con evento",
      semana: "2026-10-12",
      pilar: "ia-salud-mental",
      teoria: {
        titulo: "T",
        tesis: "Te",
        nivel: "alto",
        respaldo: [{ autor: "Siembra Ponente", cita: "c1", titulo: "Panel 1", anio: 2026 }],
      },
    })
    await sembrarEventoDeIdea(idea, nombre, 2025)
    const fuentes = await como(comoServicio, async (c) => {
      const { rows } = await c.query<{ r: { afirmaciones: { fuente: unknown }[] } }>(
        "select public.respaldo_de_idea($1, 12) as r",
        [idea],
      )
      return rows[0]?.r.afirmaciones.map((a) => a.fuente)
    })
    expect(fuentes).toEqual([{ autor: "Siembra Ponente", titulo: "Panel 1", anio: 2026, evento: { nombre, anio: 2025 } }])
  })
```

- [ ] **Step 2: Run it and watch it fail**

Run: `pnpm test:db tests/integration/fuente-esquema.test.ts`
Expected: FAIL on the new test: the `fuente` has no `evento` key.

- [ ] **Step 3: Write the migration**

`supabase/migrations/20261216000100_respaldo_con_evento.sql`:

```sql
-- Change 5d-2: each claim's source carries the event of its material, when it has one. Same body as
-- 20261208000500_respaldo_taller.sql, plus the left join on fuentes. A claim without an event has no `evento` key, so
-- a backing frozen from it hashes exactly as before (huellaDeRespaldo appends the event only when present).
create or replace function public.respaldo_de_idea(p_idea uuid, p_limite int)
returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'teoria', jsonb_build_object(
      'id', t.id, 'titulo', coalesce(t.titulo, ''), 'tesis', coalesce(t.tesis, ''), 'porQue', coalesce(t.por_que, '')
    ),
    'afirmaciones', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', e.id, 'texto', e.texto, 'cita', e.cita, 'aporte', e.aporte, 'autor', e.autor, 'deConi', e.de_coni,
          'esPersona', e.es_persona,
          'fuente', jsonb_build_object('autor', e.autor, 'titulo', e.titulo_material, 'anio', e.anio)
            || case
                 when e.evento is null then '{}'::jsonb
                 else jsonb_build_object('evento', jsonb_build_object('nombre', e.evento, 'anio', e.anio_del_evento))
               end
        ) order by e.id
      )
      from (
        select f.id, f.texto, left(f.cita, 500) as cita, ta.aporte, a.nombre as autor, a.tipo = 'coni' as de_coni,
               a.tipo = 'persona' as es_persona, m.titulo as titulo_material, m.anio,
               fu.nombre as evento, fu.anio as anio_del_evento
        from public.teoria_afirmaciones ta
        join public.afirmaciones f on f.id = ta.afirmacion_id and not f.excluida
        join public.autores a on a.id = f.autor_id
        join public.materiales m on m.id = f.material_id
        left join public.fuentes fu on fu.id = m.fuente_id
        where ta.teoria_id = t.id
        order by (f.evidencia in ('estudio', 'guia_consenso', 'clinica')) desc, f.id
        limit p_limite
      ) e
    ), '[]'::jsonb)
  )
  from public.ideas i
  join public.teorias t on t.id = i.teoria_id and t.origen in ('motor', 'taller')
  where i.id = p_idea and i.origen in ('motor', 'taller')
$$;

-- As 20261003000510: the engine's service role only.
revoke execute on function public.respaldo_de_idea(uuid, int) from public, anon, authenticated;
grant execute on function public.respaldo_de_idea(uuid, int) to service_role;
```

Apply it: `supabase migration up`. The signature does not change, so `database.types.ts` does not change (check with
`pnpm db:types && git diff --stat lib/supabase/database.types.ts`: no diff).

- [ ] **Step 4: Run it and watch it pass**

Run: `pnpm test:db tests/integration/fuente-esquema.test.ts`
Expected: PASS, all tests of the file.

- [ ] **Step 5: Commit**

```bash
pnpm exec biome check --write tests/integration/siembra.ts tests/integration/fuente-esquema.test.ts
git add supabase/migrations/20261216000100_respaldo_con_evento.sql tests/integration/siembra.ts tests/integration/fuente-esquema.test.ts
git commit -m "Carry each claim's event in respaldo_de_idea (5d-2)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 12: The idea card reads the event too

**Files:**
- Modify: `lib/datos/banco.ts`
- Test: `tests/integration/banco-motor.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/integration/banco-motor.test.ts`:
- Imports: add `import { randomUUID } from "node:crypto"` and `sembrarEventoDeIdea` to the `./siembra` import.
- `afterEach` becomes:

```ts
afterEach(async () => {
  await vaciarMotor()
  await pool.query("delete from public.ideas")
  await pool.query("delete from public.fuentes where nombre like 'Simposio Siembra%'")
})
```

- In `describe("leerBanco con el motor", ...)`, after «names the same sources as the backing the script is written
  from», add:

```ts
  it("names an event's speakers on the card, as the backing the script is written from (change 5d-2)", async () => {
    await sembrarCorrida(SEMANA)
    const evento = `Simposio Siembra ${randomUUID().slice(0, 8)}`
    const id = await sembrarIdeaDelMotor({
      gancho: "Con evento",
      semana: SEMANA,
      teoria: {
        ...TEORIA,
        respaldo: [
          { autor: "Siembra Ponente Uno", cita: "Uno", titulo: "Panel 1", anio: 2026, evidencia: "estudio" },
          { autor: "Siembra Ponente Dos", cita: "Dos", titulo: "Panel 2", anio: 2026, evidencia: "estudio" },
          { autor: "Siembra Instituto", cita: "Tres", titulo: "Panel 3", anio: 2026, tipo: "institucion" },
        ],
      },
    })
    await sembrarEventoDeIdea(id, evento, 2026)
    const respaldo = await como(comoServicio, async (c) => {
      const { rows } = await c.query<{ r: Json }>("select public.respaldo_de_idea($1, 12) as r", [id])
      return leerRespaldo(rows[0]?.r)
    })

    const [idea] = await leerBanco(coni, AHORA)

    // The two speakers come in claim-id order, random here: the order is checked against the backing.
    expect(idea?.porQue?.fuente).toMatch(
      new RegExp(`^Fuente: Siembra Ponente (Uno|Dos) y Siembra Ponente (Uno|Dos), en el ${evento} \\(2026\\)$`),
    )
    expect(idea?.porQue?.fuente).toBe(lineaDeFuente(respaldo?.afirmaciones ?? []))
  })
```

- [ ] **Step 2: Run it and watch it fail**

Run: `pnpm test:db tests/integration/banco-motor.test.ts`
Expected: FAIL: the card says `Fuentes: Siembra Ponente ... · Panel ... (2026); ... y 1 más` (no event).

- [ ] **Step 3: Read the event on the card**

`lib/datos/banco.ts`:
- In the `teoria_afirmaciones` row type of `porQueDe`, replace
  `materiales: { titulo: string | null; anio: number | null } | null` with:

```ts
      materiales: {
        titulo: string | null
        anio: number | null
        fuentes: { nombre: string; anio: number | null } | null
      } | null
```

- Replace the `fuente: lineaDeFuente(...)` block with:

```ts
    fuente: lineaDeFuente(
      afirmacionesDelRespaldo(vigentes).map((a) => ({
        deConi: a.autores.tipo === "coni",
        esPersona: a.autores.tipo === "persona",
        fuente: {
          autor: a.autores.nombre,
          titulo: a.materiales?.titulo ?? null,
          anio: a.materiales?.anio ?? null,
          // As respaldo_de_idea (5d-2): the card and the script name the same sources.
          ...(a.materiales?.fuentes
            ? { evento: { nombre: a.materiales.fuentes.nombre, anio: a.materiales.fuentes.anio } }
            : {}),
        },
      })),
    ),
```

- In `leerBanco`'s select string, replace `materiales(titulo, anio)` with `materiales(titulo, anio, fuentes(nombre, anio))`.

- [ ] **Step 4: Run it and watch it pass**

Run: `pnpm test:db tests/integration/banco-motor.test.ts`
Expected: PASS, all tests of the file.
Run: `pnpm type`
Expected: no errors.

- [ ] **Step 5: Commit**

```bash
pnpm exec biome check --write lib/datos/banco.ts tests/integration/banco-motor.test.ts
git add lib/datos/banco.ts tests/integration/banco-motor.test.ts
git commit -m "Name the event on the idea card as the backing does (5d-2)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 13: Verify Part 2

- [ ] `pnpm type`, `pnpm lint`, `pnpm test:run`: green.
- [ ] One at a time: `pnpm test:db tests/integration/fuente-esquema.test.ts`, then
  `pnpm test:db tests/integration/banco-motor.test.ts`, then every other DB file that calls `respaldo_de_idea` or reads
  the backing: find them with `grep -l "respaldo_de_idea\|cargarRespaldoDeIdea" tests/integration/*.ts` and run each
  alone. Green.
- [ ] `pnpm exec playwright test tests/e2e/guion.spec.ts`, then the bank's E2E (`grep -l IDEA_DEL_MOTOR tests/e2e/*.ts`),
  one at a time. Green: the scene has no event, so its lines do not change.
- [ ] Render the real route once: `pnpm dev`, open `/banco` signed in as Coni locally after seeding one idea with an
  event (run the Task 12 test body by hand or seed with `sembrarEventoDeIdea`), check the card's line and that the dev
  log has no `Error`.
- [ ] `supabase db push --dry-run` (linked to production) lists only `20261216000100_respaldo_con_evento.sql`.

### Task 14: Roll out Part 2

- [ ] Push, open the PR (`5d-2: the «Fuente:» line names the event`, refs #20, body ending in
  `🤖 Generated with [Claude Code](https://claude.com/claude-code)`), wait for CI green and the review.
- [ ] `supabase db push` (the `respaldo_de_idea` migration), then merge.
- [ ] Deploy Trigger to production **with Federico's explicit OK**, from a clean checkout of `origin/main`:
  `TRIGGER_PROJECT_REF=proj_spcwrflbtedwehbvsmhv pnpm dlx trigger.dev@4.6.4 deploy --env prod --skip-update-check`
  (after `pnpm install`). Required, not optional: production and the carousel run in Trigger and freeze the backing
  through `cargarRespaldoDeIdea`; the deployed version's zod `object` strips the unknown `evento`, so without this deploy
  new pieces would freeze no event while the idea card shows it. Record the new version in TRASPASO's Tareas row.
- [ ] **STOP and ask Federico for an explicit OK before the production write.** Then run, in one transaction, on the
  production database (Supabase MCP `execute_sql` or the SQL editor):

```sql
begin;
do $$
begin
  if (select count(*) from public.materiales
       where titulo like '% - AI4MH Symposium 2026' and borrar_desde is null) <> 6 then
    raise exception 'Se esperaban 6 materiales del simposio AI4MH';
  end if;
end $$;
insert into public.fuentes (nombre, organizador, anio)
values ('AI for Mental Health Symposium', 'Stanford Medicine', 2026);
update public.materiales
   set fuente_id = (select id from public.fuentes where nombre = 'AI for Mental Health Symposium')
 where titulo like '% - AI4MH Symposium 2026' and borrar_desde is null;
commit;
```

- [ ] Check: the update reported 6 rows, and

```sql
select m.titulo, m.anio, f.nombre
from public.materiales m join public.fuentes f on f.id = m.fuente_id
where f.nombre = 'AI for Mental Health Symposium'
order by m.titulo;
```

returns 6 rows, each with `anio = 2026` (the `materiales_anio_del_evento` trigger filled the null years).
- [ ] Open the Banco as Coni (or ask Federico to): an idea backed by the symposium reads like
  «Fuente: Kilian M. Pohl, en el AI for Mental Health Symposium (2026)», or «Fuente: AI for Mental Health Symposium
  (2026)» when only claims of a still-proposed voice back it. Pieces signed before keep their old line.

---

# Part 3: 5d-3 one weekly batch (branch `feat/lote-unico-5d3`, after Part 1 is merged)

Set up once, after the Part 1 PR is merged:

```bash
cd /Users/fede/Projects/estudio-coni
git fetch origin
git worktree add .worktrees/lote-unico-5d3 -b feat/lote-unico-5d3 origin/main
cd .worktrees/lote-unico-5d3
pnpm install --frozen-lockfile
test -f components/escuchar.tsx   # Part 1 is in
```

### Task 15: The batch takes voices first

**Files:**
- Create: `supabase/migrations/20261216000200_lote_unico.sql`
- Modify: `tests/integration/lote-de-etiquetas-comun.ts`, `lib/supabase/database.types.ts` (regenerated)
- Test: `tests/integration/lote-de-etiquetas.test.ts`

- [ ] **Step 1: Seed helpers, and keep the existing tests isolated from voices**

`tests/integration/lote-de-etiquetas-comun.ts`, replace `aislar` with:

```ts
/**
 * As postgres, inside the test's transaction (always rolled back): no batch, every claim already in the local
 * database hidden, and no voice waiting (5d-3: they go first in the batch), so only what the test seeds afterwards
 * can enter it.
 */
export async function aislar(c: pg.PoolClient): Promise<void> {
  await c.query("delete from public.lotes_de_etiquetas")
  await c.query("update public.afirmaciones set excluida = true where not excluida")
  await c.query("update public.voces set rol = 'publico', autor_id = null, estado = 'confirmada' where estado = 'propuesta'")
}
```

(delete the old JSDoc above it; the new one replaces it) and add at the end of the file:

```ts
export const VOCES = "select posicion, voz_id, hecha from public.voces_de_la_semana()"

export interface FilaDeVozDelLote {
  posicion: number
  voz_id: string
  hecha: boolean
}

export async function voces(c: pg.PoolClient): Promise<FilaDeVozDelLote[]> {
  return (await c.query<FilaDeVozDelLote>(VOCES)).rows
}

interface Voz {
  afirmaciones?: number
  /** Minutes after a fixed instant: among equal counts the batch takes the oldest voice first. */
  minutos?: number
  estado?: "propuesta" | "confirmada"
  rol?: "expositor" | "moderador" | "publico"
}

/** A voice of the base's material, as postgres. A confirmed one gets the base's author (the table's check). */
export function voz(c: pg.PoolClient, b: Base, extra: Voz = {}): Promise<string> {
  const estado = extra.estado ?? "propuesta"
  const sufijo = randomUUID().slice(0, 8)
  return uno(
    c,
    `insert into public.voces (material_id, etiqueta, rol, nombre_propuesto, certeza, autor_id, estado, afirmaciones, creada_en)
     values ($1, $2, $3, $4, 'media', $5, $6, $7, timestamptz '2026-01-05 12:00:00+00' + make_interval(mins => $8::int))
     returning id`,
    [
      b.material,
      `speaker_${sufijo}`,
      extra.rol ?? "expositor",
      `Voz ${sufijo}`,
      estado === "confirmada" ? b.autor : null,
      estado,
      extra.afirmaciones ?? 0,
      extra.minutos ?? 0,
    ],
  )
}
```

- [ ] **Step 2: Write the failing tests**

`tests/integration/lote-de-etiquetas.test.ts`: extend the `./lote-de-etiquetas-comun` import with `VOCES, voces, voz`,
then add at the end of the file:

```ts
describe("the batch's voices (change 5d-3)", () => {
  it("puts the proposed voices first by ideas, then fills up to five with tags, positions unique", async () => {
    await como(comoPostgres, async (c) => {
      await aislar(c)
      const b = await base(c)
      const pocas = await voz(c, b, { afirmaciones: 3 })
      const muchas = await voz(c, b, { afirmaciones: 7 })
      await voz(c, b, { afirmaciones: 9, estado: "confirmada" })
      await voz(c, b, { afirmaciones: 8, rol: "publico" })
      const etiquetas = [
        await idea(c, b, { minutos: 0, tipo: "sin_clasificar" }),
        await idea(c, b, { minutos: 1, tipo: "sin_clasificar" }),
        await idea(c, b, { minutos: 2, tipo: "sin_clasificar" }),
        await idea(c, b, { minutos: 3, tipo: "sin_clasificar" }),
      ]
      await asumir(c, comoConi)
      const deEtiquetas = await lote(c)
      const deVoces = await voces(c)
      expect(deVoces).toEqual([
        { posicion: 1, voz_id: muchas, hecha: false },
        { posicion: 2, voz_id: pocas, hecha: false },
      ])
      expect(deEtiquetas.map((e) => [e.posicion, e.afirmacion_id])).toEqual([
        [3, etiquetas[0]],
        [4, etiquetas[1]],
        [5, etiquetas[2]],
      ])
    })
  })

  it("takes five voices at most, and then no tag", async () => {
    await como(comoPostgres, async (c) => {
      await aislar(c)
      const b = await base(c)
      const seis = []
      for (let n = 1; n <= 6; n++) seis.push(await voz(c, b, { afirmaciones: n }))
      await idea(c, b, { tipo: "sin_clasificar" })
      await asumir(c, comoConi)
      expect(await lote(c)).toEqual([])
      expect((await voces(c)).map((v) => [v.posicion, v.voz_id])).toEqual([
        [1, seis[5]],
        [2, seis[4]],
        [3, seis[3]],
        [4, seis[2]],
        [5, seis[1]],
      ])
    })
  })

  it("breaks a tie by the oldest voice", async () => {
    await como(comoPostgres, async (c) => {
      await aislar(c)
      const b = await base(c)
      const nueva = await voz(c, b, { afirmaciones: 2, minutos: 5 })
      const vieja = await voz(c, b, { afirmaciones: 2, minutos: 1 })
      await asumir(c, comoConi)
      await lote(c)
      expect((await voces(c)).map((v) => v.voz_id)).toEqual([vieja, nueva])
    })
  })

  it("leaves out a voice of a deleted material", async () => {
    await como(comoPostgres, async (c) => {
      await aislar(c)
      const b = await base(c)
      await voz(c, b, { afirmaciones: 4 })
      await c.query("update public.materiales set borrar_desde = now() where id = $1", [b.material])
      await asumir(c, comoConi)
      await lote(c)
      expect(await voces(c)).toEqual([])
    })
  })

  it("counts a voice confirmed elsewhere as done, and drops a voice deleted since", async () => {
    await como(comoPostgres, async (c) => {
      await aislar(c)
      const b = await base(c)
      const confirmada = await voz(c, b, { afirmaciones: 5 })
      const borrada = await voz(c, b, { afirmaciones: 4 })
      await asumir(c, comoConi)
      await lote(c)
      await asumir(c, comoPostgres)
      await c.query(
        "update public.voces set estado = 'confirmada', autor_id = $2, confirmada_en = now() where id = $1",
        [confirmada, b.autor],
      )
      await c.query("delete from public.voces where id = $1", [borrada])
      await asumir(c, comoConi)
      expect(await voces(c)).toEqual([{ posicion: 1, voz_id: confirmada, hecha: true }])
    })
  })

  it("leaves an empty week empty", async () => {
    await como(comoPostgres, async (c) => {
      await aislar(c)
      await base(c)
      await asumir(c, comoConi)
      expect(await lote(c)).toEqual([])
      expect(await voces(c)).toEqual([])
    })
  })

  it("is read by Coni and WAV, built only by Coni's first read, and refused to anyone else", async () => {
    await como(comoPostgres, async (c) => {
      await aislar(c)
      const b = await base(c)
      const unaVoz = await voz(c, b, { afirmaciones: 1 })
      await asumir(c, comoMantenedor)
      expect(await voces(c)).toEqual([])
      await asumir(c, comoOtra)
      const ajena = await fallaCon(c, VOCES)
      expect([ajena.code, ajena.message]).toEqual(["42501", "solo_coni"])
      await asumir(c, comoConi)
      await lote(c)
      const deConi = await voces(c)
      expect(deConi).toEqual([{ posicion: 1, voz_id: unaVoz, hecha: false }])
      await asumir(c, comoMantenedor)
      expect(await voces(c)).toEqual(deConi)
    })
  })
})
```

- [ ] **Step 3: Run it and watch it fail**

Run: `pnpm test:db tests/integration/lote-de-etiquetas.test.ts`
Expected: the existing tests PASS; the new ones FAIL with `function public.voces_de_la_semana() does not exist`.

- [ ] **Step 4: Write the migration**

`supabase/migrations/20261216000200_lote_unico.sql`:

```sql
-- Change 5d-3: one weekly batch of at most five items, the proposed voices first and the doubtful tags after them.
-- Positions are unique across both item tables of a batch: only llenar_lote_de_etiquetas writes them.
create table public.lote_de_voces_items (
  lote_id uuid not null references public.lotes_de_etiquetas (id) on delete cascade,
  posicion smallint not null check (posicion between 1 and 5),
  voz_id uuid not null references public.voces (id) on delete cascade,
  primary key (lote_id, posicion),
  unique (lote_id, voz_id)
);
create index lote_de_voces_items_voz on public.lote_de_voces_items (voz_id);

alter table public.lote_de_voces_items enable row level security;
revoke all on public.lote_de_voces_items from anon, authenticated;
grant select on public.lote_de_voces_items to authenticated;
grant all on public.lote_de_voces_items to service_role;
create policy "coni y wav leen voces de lotes" on public.lote_de_voces_items
  for select to authenticated using (public.es_coni() or public.es_mantenedor());

-- 20261203000100's filler (tags unchanged), now in plpgsql: first up to five proposed voices of visible materials
-- (most ideas first, then the oldest, then by id; the audience never waits for her, as esPorConfirmar), then up to
-- five minus those voices in tags, at the positions after them.
create or replace function public.llenar_lote_de_etiquetas(p_lote uuid, p_semana date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_voces integer;
begin
  insert into public.lote_de_voces_items (lote_id, posicion, voz_id)
  select p_lote, (row_number() over (order by e.afirmaciones desc, e.creada_en, e.id))::smallint, e.id
  from (
    select v.id, v.afirmaciones, v.creada_en
    from public.voces v
    join public.materiales_visibles m on m.id = v.material_id
    where v.estado = 'propuesta' and v.rol <> 'publico'
    order by v.afirmaciones desc, v.creada_en, v.id
    limit 5
  ) e;
  get diagnostics v_voces = row_count;

  with dudosas as (
    select * from public.etiquetas_dudosas()
  ),
  anterior as (
    select i.posicion, i.afirmacion_id, i.campo, i.red, i.marca_id
    from public.lote_de_etiquetas_items i
    where i.lote_id = (
      select l.id from public.lotes_de_etiquetas l where l.semana < p_semana order by l.semana desc limit 1
    )
  ),
  candidatos as (
    select 0 as prioridad, a.posicion::integer as orden, d.creada_en,
           d.afirmacion_id, d.campo, d.red, d.marca_id, d.motivo
    from anterior a
    join dudosas d on d.afirmacion_id = a.afirmacion_id and d.campo = a.campo and d.red = a.red
      and d.marca_id is not distinct from a.marca_id
    union all
    select 1, array_position(array['sin_clasificar', 'otro', 'retirado', 'gancho', 'certeza_baja'], d.motivo),
           d.creada_en, d.afirmacion_id, d.campo, d.red, d.marca_id, d.motivo
    from dudosas d
  ),
  uno_por_afirmacion as (
    select distinct on (c.afirmacion_id) c.*
    from candidatos c
    order by c.afirmacion_id, c.prioridad, c.orden,
      array_position(
        array['tipo', 'evidencia', 'problema', 'solucion', 'emocion', 'publico', 'dato', 'caso', 'tipo_de_gancho'],
        c.campo
      ),
      c.red, c.marca_id
  ),
  elegidos as (
    select u.* from uno_por_afirmacion u
    order by u.prioridad, u.orden, u.creada_en, u.afirmacion_id
    limit 5 - v_voces
  )
  insert into public.lote_de_etiquetas_items (lote_id, posicion, afirmacion_id, campo, red, marca_id, motivo)
  select p_lote, (v_voces + row_number() over (order by e.prioridad, e.orden, e.creada_en, e.afirmacion_id))::smallint,
         e.afirmacion_id, e.campo, e.red, e.marca_id, e.motivo
  from elegidos e;
end
$$;

-- The week's voices, read only: lote_de_la_semana builds the batch on Coni's first read and the page calls it first.
-- Done when the voice is confirmed now, whichever screen confirmed it. A voice of a material deleted since is gone.
create function public.voces_de_la_semana()
returns table (posicion smallint, voz_id uuid, hecha boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_semana date := date_trunc('week', now() at time zone 'America/Santiago')::date;
begin
  if not (public.es_coni() or public.es_mantenedor()) then
    raise exception using errcode = '42501', message = 'solo_coni';
  end if;
  return query
  select i.posicion, i.voz_id, v.estado = 'confirmada'
  from public.lote_de_voces_items i
  join public.lotes_de_etiquetas l on l.id = i.lote_id
  join public.voces v on v.id = i.voz_id
  join public.materiales_visibles m on m.id = v.material_id
  where l.semana = v_semana
  order by i.posicion;
end
$$;

-- As 20261114000900: the filler runs only inside lote_de_la_semana (as its owner); sessions read through the functions.
revoke execute on function public.llenar_lote_de_etiquetas(uuid, date) from public, anon, authenticated;
revoke execute on function public.voces_de_la_semana() from public, anon;
grant execute on function public.voces_de_la_semana() to authenticated;
```

Apply and regenerate types:

```bash
supabase migration up
pnpm db:types
git diff --stat lib/supabase/database.types.ts   # only lote_de_voces_items and voces_de_la_semana
```

- [ ] **Step 5: Run it and watch it pass**

Run: `pnpm test:db tests/integration/lote-de-etiquetas.test.ts`
Expected: PASS, the old tests and the 7 new ones.
Run, one at a time: `pnpm test:db tests/integration/listas.test.ts`, then
`pnpm test:db tests/integration/datos-lote-de-etiquetas.test.ts`. Expected: PASS (`aislar` keeps voices out; the
datos test writes its batch by hand).

- [ ] **Step 6: Commit**

```bash
pnpm exec biome check --write tests/integration/lote-de-etiquetas-comun.ts tests/integration/lote-de-etiquetas.test.ts
git add supabase/migrations/20261216000200_lote_unico.sql lib/supabase/database.types.ts tests/integration/lote-de-etiquetas-comun.ts tests/integration/lote-de-etiquetas.test.ts
git commit -m "Fill the weekly batch with proposed voices first, five in all (5d-3)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 16: The batch's wording and counts with voices (pure)

**Files:**
- Modify: `lib/dominio/biblioteca/lote-de-etiquetas.ts`, `lib/dominio/biblioteca/etiquetas-de-afirmacion.ts`
- Test: `tests/unit/biblioteca-lote-de-etiquetas.test.ts`, `tests/unit/biblioteca-etiquetas-de-afirmacion.test.ts`

- [ ] **Step 1: Write the failing tests**

`tests/unit/biblioteca-lote-de-etiquetas.test.ts`:
- In the `@/lib/dominio/biblioteca/lote-de-etiquetas` import, replace `lineaDeEtiquetasPorRevisar,` with
  `lineaDeCosasPorRevisar,` and add `type VozDeLaSemana,` and `vozDeLaSemana,`. Add
  `import type { VozDelMaterial } from "@/lib/dominio/biblioteca/voces"`.
- Replace `describe("lineaDeEtiquetasPorRevisar", ...)` with:

```ts
describe("lineaDeCosasPorRevisar", () => {
  it("counts voices and tags as things, singular and plural", () => {
    expect(lineaDeCosasPorRevisar(1)).toBe("Tienes 1 cosa para revisar")
    expect(lineaDeCosasPorRevisar(5)).toBe("Tienes 5 cosas para revisar")
  })
})
```

- In `describe("TEXTOS_DE_REVISION", ...)`, change `titulo: "Etiquetas para revisar",` to
  `titulo: "Para revisar esta semana",` and add `quienHabla: "Quién habla",` to the expected object.
- Add at the end:

```ts
const VOZ: VozDelMaterial = {
  id: "bbbbbbbb-0000-4000-8000-000000000001",
  etiqueta: "speaker_1",
  rol: "moderador",
  nombre: "Kilian M. Pohl",
  autorId: null,
  frase: "Le damos la palabra a Kilian.",
  segundo: 75,
  estado: "propuesta",
  afirmaciones: 4,
  nombreDeClaude: true,
  ideasDescartadas: false,
  origenDelNombre: "dicho",
  primerSegundo: 70,
  nombrePropuesto: "Kilian M. Pohl",
}
const MATERIAL = {
  id: "cccccccc-0000-4000-8000-000000000001",
  titulo: "Panel 1 - AI4MH Symposium 2026",
  tipo: "link",
  origen_url: "https://youtu.be/z2TSHNK8fY8",
  archivo_clave: null,
}

describe("vozDeLaSemana", () => {
  it("carries the material's title and «Escuchar» at the phrase where the voice was introduced", () => {
    expect(vozDeLaSemana({ posicion: 1, hecha: false }, { voz: VOZ, material: MATERIAL })).toEqual({
      posicion: 1,
      hecha: false,
      voz: VOZ,
      material: "Panel 1 - AI4MH Symposium 2026",
      momento: {
        autor: "Kilian M. Pohl",
        desde: 75,
        hasta: null,
        origen: { tipo: "youtube", enlace: "https://youtu.be/z2TSHNK8fY8" },
      },
    })
  })

  it("has nothing to hear without the phrase's second or without something to play", () => {
    expect(vozDeLaSemana({ posicion: 1, hecha: false }, { voz: { ...VOZ, segundo: null }, material: MATERIAL }).momento).toBeNull()
    expect(
      vozDeLaSemana({ posicion: 1, hecha: false }, { voz: VOZ, material: { ...MATERIAL, origen_url: null } }).momento,
    ).toBeNull()
    expect(vozDeLaSemana({ posicion: 1, hecha: false }, { voz: VOZ, material: null })).toMatchObject({
      material: null,
      momento: null,
    })
  })
})

describe("counts and progress with voices", () => {
  const voces: VozDeLaSemana[] = [
    vozDeLaSemana({ posicion: 1, hecha: true }, { voz: VOZ, material: MATERIAL }),
    vozDeLaSemana({ posicion: 2, hecha: false }, { voz: { ...VOZ, id: "otra" }, material: MATERIAL }),
  ]

  it("counts pending voices and pending tags together", () => {
    const tarjeta = tarjetaDeItem(item({ posicion: 3 }), afirmacionDePrueba(), CATALOGO_DE_PRUEBA)
    if (!tarjeta) throw new Error("La prueba esperaba una tarjeta")
    expect(pendientesDeLote([tarjeta], voces)).toBe(2)
    expect(progresoDeLote([tarjeta], voces)).toBe("1 de 3")
  })

  it("keeps counting tags alone when there are no voices", () => {
    expect(pendientesDeLote([])).toBe(0)
    expect(progresoDeLote([])).toBe("0 de 0")
  })
})
```

`tests/unit/biblioteca-etiquetas-de-afirmacion.test.ts`: in «goes back to the week's batch of tags», change
`texto: "Etiquetas para revisar",` to `texto: "Para revisar esta semana",`.

- [ ] **Step 2: Run them and watch them fail**

Run: `pnpm exec vitest run tests/unit/biblioteca-lote-de-etiquetas.test.ts tests/unit/biblioteca-etiquetas-de-afirmacion.test.ts`
Expected: FAIL: `lineaDeCosasPorRevisar` and `vozDeLaSemana` are not exported; the titles differ.

- [ ] **Step 3: Write it**

`lib/dominio/biblioteca/lote-de-etiquetas.ts`:
- Add imports:

```ts
import { type MaterialParaEscuchar, type MomentoParaEscuchar, origenDe } from "@/lib/dominio/escuchar"
import type { VozDelMaterial } from "./voces"
```

- In `TEXTOS_DE_REVISION`, change `titulo: "Etiquetas para revisar",` to `titulo: "Para revisar esta semana",` and add
  `quienHabla: "Quién habla",` right after it.
- Replace `pendientesDeLote`, `progresoDeLote` and `lineaDeEtiquetasPorRevisar` with:

```ts
/** Change 5d-3: one voice of the week's batch, with what its card shows. */
export interface VozDeLaSemana {
  posicion: number
  /** Confirmed now, whichever screen confirmed it. */
  hecha: boolean
  voz: VozDelMaterial
  /** The title of the material the voice was heard in. */
  material: string | null
  /** «Escuchar» at the phrase where the voice was introduced; null when there is nothing to hear. */
  momento: MomentoParaEscuchar | null
}

/** A voice as `leerVocesConMaterial` reads it. */
export interface VozConMaterial {
  voz: VozDelMaterial
  material: (MaterialParaEscuchar & { titulo: string | null }) | null
}

export function vozDeLaSemana(item: { posicion: number; hecha: boolean }, { voz, material }: VozConMaterial): VozDeLaSemana {
  const origen = material === null ? null : origenDe(material)
  return {
    posicion: item.posicion,
    hecha: item.hecha,
    voz,
    material: material?.titulo ?? null,
    momento: origen !== null && voz.segundo !== null ? { autor: voz.nombre, desde: voz.segundo, hasta: null, origen } : null,
  }
}

/**
 * Inicio's count, on cards like the page, plus the week's voices (5d-3): a pending item without a card (its claim
 * hidden) is not counted.
 */
export const pendientesDeLote = (
  tarjetas: readonly TarjetaDeEtiqueta[],
  voces: readonly Pick<VozDeLaSemana, "hecha">[] = [],
): number => tarjetas.filter((t) => t.estado === "pendiente").length + voces.filter((v) => !v.hecha).length

/**
 * «2 de 5»: the done cards and voices over all drawn. Counted on cards, not items: a done item without a card (its
 * claim hidden after the batch was built) would make the counter disagree with the page.
 */
export function progresoDeLote(
  tarjetas: readonly TarjetaDeEtiqueta[],
  voces: readonly Pick<VozDeLaSemana, "hecha">[] = [],
): string {
  const hechas = tarjetas.filter((t) => t.estado === "hecha").length + voces.filter((v) => v.hecha).length
  return `${hechas} de ${tarjetas.length + voces.length}`
}

/** Voices and tags are both «cosas» for her (5d-3). */
export function lineaDeCosasPorRevisar(pendientes: number): string {
  return pendientes === 1 ? "Tienes 1 cosa para revisar" : `Tienes ${pendientes} cosas para revisar`
}
```

`lib/dominio/biblioteca/etiquetas-de-afirmacion.ts`: in `VOLVER_A`, change `etiquetas: "Etiquetas para revisar",` to
`etiquetas: "Para revisar esta semana",`.

- [ ] **Step 4: Run them and watch them pass**

Run: `pnpm exec vitest run tests/unit/biblioteca-lote-de-etiquetas.test.ts tests/unit/biblioteca-etiquetas-de-afirmacion.test.ts`
Expected: PASS. (`pnpm type` fails until Task 17 renames the Inicio caller; that is the next task.)

- [ ] **Step 5: Commit**

```bash
pnpm exec biome check --write lib/dominio/biblioteca/lote-de-etiquetas.ts lib/dominio/biblioteca/etiquetas-de-afirmacion.ts tests/unit/biblioteca-lote-de-etiquetas.test.ts tests/unit/biblioteca-etiquetas-de-afirmacion.test.ts
git add lib/dominio/biblioteca/lote-de-etiquetas.ts lib/dominio/biblioteca/etiquetas-de-afirmacion.ts tests/unit/biblioteca-lote-de-etiquetas.test.ts tests/unit/biblioteca-etiquetas-de-afirmacion.test.ts
git commit -m "Count the week's voices with the tags and rename the batch's page (5d-3)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 17: Inicio's one line

**Files:**
- Modify: `lib/inicio/modelo.ts`
- Test: `tests/unit/inicio-modelo.test.ts`

- [ ] **Step 1: Write the failing test**

Replace `describe("the doubtful tags of the week (change 6c-2)", ...)` in `tests/unit/inicio-modelo.test.ts` with:

```ts
describe("the week's batch to review (changes 6c-2 and 5d-3)", () => {
  it("asks her to review one thing, links to the batch and counts it as attention", () => {
    const inicio = construirInicio({ piezas: [], ahora: AHORA, zona: ZONA, cosasPorRevisar: 1 })
    expect(inicio.recordatorios).toEqual([
      {
        titulo: "Tienes 1 cosa para revisar",
        detalle: "Claude no estaba segura de esta. Confírmala o cámbiala.",
        accion: { etiqueta: "Revisar", href: "/biblioteca/etiquetas/revisar" },
      },
    ])
    expect(inicio.titulo).toBe("Una cosa necesita tu atención")
  })

  it("counts several, after the merges line", () => {
    const inicio = construirInicio({
      piezas: [],
      ahora: AHORA,
      zona: ZONA,
      fusionesPorDecidir: 2,
      cosasPorRevisar: 5,
    })
    expect(inicio.recordatorios.map((r) => r.titulo)).toEqual([
      "Revisa 2 fusiones de temas",
      "Tienes 5 cosas para revisar",
    ])
    expect(inicio.recordatorios[1]?.detalle).toBe("Claude no estaba segura de estas. Confírmalas o cámbialas.")
  })

  it("says nothing when none is pending", () => {
    expect(construirInicio({ piezas: [], ahora: AHORA, zona: ZONA, cosasPorRevisar: 0 }).recordatorios).toEqual([])
  })
})
```

- [ ] **Step 2: Run it and watch it fail**

Run: `pnpm exec vitest run tests/unit/inicio-modelo.test.ts`
Expected: FAIL: no reminder (the model still reads `etiquetasPorRevisar`).

- [ ] **Step 3: Write it**

`lib/inicio/modelo.ts`:
- First import becomes
  `import { lineaDeCosasPorRevisar, RUTA_DE_REVISION_DE_ETIQUETAS } from "@/lib/dominio/biblioteca/lote-de-etiquetas"`.
- In `construirInicio`'s entry type, replace

```ts
  /** Pending items of the week's batch of doubtful tags (spec 6c-2). */
  etiquetasPorRevisar?: number
```

with

```ts
  /** Pending items of the week's batch: voices and doubtful tags (specs 6c-2 and 5d-3). */
  cosasPorRevisar?: number
```

- In the destructuring, `etiquetasPorRevisar = 0,` becomes `cosasPorRevisar = 0,`.
- Replace the reminder block with:

```ts
    ...(cosasPorRevisar > 0
      ? [
          {
            titulo: lineaDeCosasPorRevisar(cosasPorRevisar),
            detalle:
              cosasPorRevisar === 1
                ? "Claude no estaba segura de esta. Confírmala o cámbiala."
                : "Claude no estaba segura de estas. Confírmalas o cámbialas.",
            accion: { etiqueta: "Revisar", href: RUTA_DE_REVISION_DE_ETIQUETAS },
          },
        ]
      : []),
```

- [ ] **Step 4: Run it and watch it pass**

Run: `pnpm exec vitest run tests/unit/inicio-modelo.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
pnpm exec biome check --write lib/inicio/modelo.ts tests/unit/inicio-modelo.test.ts
git add lib/inicio/modelo.ts tests/unit/inicio-modelo.test.ts
git commit -m "Say «Tienes N cosas para revisar» in Inicio (5d-3)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 18: Read the week's voices

**Files:**
- Modify: `lib/datos/biblioteca.ts`, `lib/datos/lote-de-etiquetas.ts`, `app/(app)/page.tsx`
- Test: `tests/unit/lote-de-etiquetas-lecturas.test.ts`, `tests/integration/datos-lote-de-etiquetas.test.ts`

- [ ] **Step 1: Write the failing unit test**

Replace `tests/unit/lote-de-etiquetas-lecturas.test.ts`'s first describe with (rename the import too:
`contarParaRevisarEnInicio` instead of `contarEtiquetasParaInicio`):

```ts
describe("contarParaRevisarEnInicio", () => {
  it("counts 0 and logs the failure when the batch cannot be read, so Inicio still opens", async () => {
    caida()
    const registro = vi.spyOn(console, "error").mockImplementation(() => {})
    expect(await contarParaRevisarEnInicio(createClient<Database>(BASE, "clave-de-prueba"))).toBe(0)
    expect(registro).toHaveBeenCalledWith("No pude contar lo que hay para revisar para Inicio", expect.any(Error))
  })

  it("counts the pending cards the page draws: a pending item whose claim is gone is not counted", async () => {
    servidor.use(
      http.post(`${BASE}/rest/v1/rpc/lote_de_la_semana`, () =>
        HttpResponse.json([
          {
            posicion: 1,
            afirmacion_id: "00000000-0000-4000-8000-000000000001",
            campo: "tipo",
            red: "todas",
            marca_id: null,
            motivo: "sin_clasificar",
            hecha: false,
          },
        ]),
      ),
      http.post(`${BASE}/rest/v1/rpc/voces_de_la_semana`, () => HttpResponse.json([])),
      http.get(`${BASE}/rest/v1/versiones_de_vocabulario`, () => HttpResponse.json(LISTAS_VIGENTES)),
      http.get(`${BASE}/rest/v1/afirmaciones`, () => HttpResponse.json([])),
    )
    const registro = vi.spyOn(console, "error")
    expect(await contarParaRevisarEnInicio(createClient<Database>(BASE, "clave-de-prueba"))).toBe(0)
    expect(registro).not.toHaveBeenCalled()
  })

  it("adds the pending voices", async () => {
    servidor.use(
      http.post(`${BASE}/rest/v1/rpc/lote_de_la_semana`, () => HttpResponse.json([])),
      http.post(`${BASE}/rest/v1/rpc/voces_de_la_semana`, () =>
        HttpResponse.json([
          { posicion: 1, voz_id: "00000000-0000-4000-8000-0000000000a1", hecha: false },
          { posicion: 2, voz_id: "00000000-0000-4000-8000-0000000000a2", hecha: true },
        ]),
      ),
      http.get(`${BASE}/rest/v1/voces`, () =>
        HttpResponse.json(
          ["a1", "a2"].map((sufijo) => ({
            id: `00000000-0000-4000-8000-0000000000${sufijo}`,
            etiqueta: `speaker_${sufijo}`,
            rol: "moderador",
            nombre_propuesto: "Kilian M. Pohl",
            nombre_de_claude: true,
            ideas_descartadas: false,
            frase: null,
            frase_segundo: null,
            autor_id: null,
            estado: sufijo === "a2" ? "confirmada" : "propuesta",
            afirmaciones: 3,
            origen_del_nombre: null,
            primer_segundo: null,
            autores: null,
            materiales: null,
          })),
        ),
      ),
    )
    expect(await contarParaRevisarEnInicio(createClient<Database>(BASE, "clave-de-prueba"))).toBe(1)
  })
})
```

- [ ] **Step 2: Write the failing integration test**

Replace `tests/integration/datos-lote-de-etiquetas.test.ts` with:

```ts
import { randomUUID } from "node:crypto"
import type { SupabaseClient } from "@supabase/supabase-js"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import {
  contarParaRevisarEnInicio,
  leerLoteDeLaSemana,
  leerRevisionDeEtiquetas,
  leerVocesDeLaSemana,
} from "@/lib/datos/lote-de-etiquetas"
import { NOMBRE_DE_CAMPO } from "@/lib/dominio/biblioteca/etiquetas-de-afirmacion"
import type { Database } from "@/lib/supabase/database.types"
import { pool } from "./db"
import { SEMANA } from "./lote-de-etiquetas-comun"
import { clienteDeConi, clienteDelMantenedor } from "./sesion-coni"
import { borrarSembrado, sembrarAutor, sembrarMaterial, sembrarVoz } from "./siembra-biblioteca"

const SUFIJO = randomUUID().slice(0, 8)
const VIDEO = "https://youtu.be/z2TSHNK8fY8"

let coni: SupabaseClient<Database>
let wav: SupabaseClient<Database>
let autora = ""
let material = ""
let sinClasificar = ""
let conMarca = ""
let marca = ""
let voz = ""

async function id(sql: string, params: unknown[]): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(sql, params)
  const valor = rows[0]?.id
  if (!valor) throw new Error(`No se creó: ${sql.slice(0, 60)}`)
  return valor
}

const idea = (texto: string, tipo: string) =>
  id(
    `insert into public.afirmaciones (material_id, autor_id, tramo, ubicacion, texto, cita, tipo, evidencia)
     values ($1, $2, 0, '{"pagina":1}'::jsonb, $3, 'cita', $4, 'estudio') returning id`,
    [material, autora, texto, tipo],
  )

beforeAll(async () => {
  coni = await clienteDeConi()
  wav = await clienteDelMantenedor()
  autora = await sembrarAutor(`Autora lote ${SUFIJO}`)
  material = await sembrarMaterial({ titulo: `Material lote ${SUFIJO}`, autorId: autora })
  await pool.query("update public.materiales set origen_url = $2 where id = $1", [material, VIDEO])
  sinClasificar = await idea("Sin clasificar", "sin_clasificar")
  conMarca = await idea("Con una emoción dudosa", "consejo")
  marca = await id(
    `insert into public.afirmacion_marcas (afirmacion_id, marca, red, valor, frase, certeza, origen)
     values ($1, 'emocion', 'linkedin', 'escepticismo', 'No me lo creo', 'baja', 'extraccion') returning id`,
    [conMarca],
  )
  voz = await sembrarVoz(material, {
    etiqueta: "speaker_1",
    orden: 1,
    rol: "moderador",
    nombre: `Moderadora ${SUFIJO}`,
    frase: "Le damos la palabra a la moderadora.",
    segundo: 75,
    afirmaciones: 2,
  })
  // This week's batch written as postgres, so the readers do not depend on what else the local database holds.
  await pool.query(`delete from public.lotes_de_etiquetas where semana = ${SEMANA}`)
  const lote = await id(`insert into public.lotes_de_etiquetas (semana) values (${SEMANA}) returning id`, [])
  await pool.query("insert into public.lote_de_voces_items (lote_id, posicion, voz_id) values ($1, 1, $2)", [lote, voz])
  await pool.query(
    `insert into public.lote_de_etiquetas_items (lote_id, posicion, afirmacion_id, campo, red, marca_id, motivo)
     values ($1, 2, $2, 'tipo', 'todas', null, 'sin_clasificar'),
            ($1, 3, $3, 'emocion', 'linkedin', $4, 'certeza_baja')`,
    [lote, sinClasificar, conMarca, marca],
  )
})

afterAll(async () => {
  await pool.query(`delete from public.lotes_de_etiquetas where semana = ${SEMANA}`)
  await borrarSembrado([material], [], [autora])
  await pool.end()
})

describe("leerLoteDeLaSemana", () => {
  it("reads the week's tag items in order, each with whether it is done, for Coni and for WAV", async () => {
    const esperado = [
      {
        posicion: 2,
        afirmacionId: sinClasificar,
        campo: "tipo",
        red: "todas",
        marcaId: null,
        motivo: "sin_clasificar",
        hecha: false,
      },
      {
        posicion: 3,
        afirmacionId: conMarca,
        campo: "emocion",
        red: "linkedin",
        marcaId: marca,
        motivo: "certeza_baja",
        hecha: false,
      },
    ]
    expect(await leerLoteDeLaSemana(coni)).toEqual(esperado)
    expect(await leerLoteDeLaSemana(wav)).toEqual(esperado)
  })
})

describe("leerVocesDeLaSemana (change 5d-3)", () => {
  it("reads the week's voices with their material's title and «Escuchar» at the phrase", async () => {
    expect(await leerVocesDeLaSemana(coni)).toMatchObject([
      {
        posicion: 1,
        hecha: false,
        voz: { id: voz, nombre: `Moderadora ${SUFIJO}`, frase: "Le damos la palabra a la moderadora.", segundo: 75 },
        material: `Material lote ${SUFIJO}`,
        momento: { autor: `Moderadora ${SUFIJO}`, desde: 75, hasta: null, origen: { tipo: "youtube", enlace: VIDEO } },
      },
    ])
  })
})

describe("leerRevisionDeEtiquetas and contarParaRevisarEnInicio", () => {
  it("give the voices and a card per tag item, and one count for both that drops as she confirms", async () => {
    expect(await contarParaRevisarEnInicio(coni)).toBe(3)
    expect(await leerRevisionDeEtiquetas(coni)).toMatchObject({
      estado: "lista",
      voces: [{ posicion: 1, hecha: false }],
      tarjetas: [
        { posicion: 2, estado: "pendiente", texto: "Sin clasificar", titulo: NOMBRE_DE_CAMPO.tipo },
        { posicion: 3, estado: "pendiente", texto: "Con una emoción dudosa", titulo: "Emoción en LinkedIn" },
      ],
    })

    const { error } = await coni.rpc("confirmar_etiqueta", {
      p_afirmacion: conMarca,
      p_campo: "emocion",
      p_red: "linkedin",
      p_marca_id: marca,
    })
    expect(error).toBeNull()
    expect(await contarParaRevisarEnInicio(coni)).toBe(2)

    const { error: errorDeVoz } = await coni.rpc("confirmar_voz", { p_voz: voz, p_autor: autora, p_rol: "moderador" })
    expect(errorDeVoz).toBeNull()
    expect(await leerRevisionDeEtiquetas(coni)).toMatchObject({
      estado: "lista",
      voces: [{ posicion: 1, hecha: true }],
      tarjetas: [
        { posicion: 2, estado: "pendiente" },
        { posicion: 3, estado: "hecha", revision: "Confirmada por ti" },
      ],
    })
    expect(await contarParaRevisarEnInicio(coni)).toBe(1)
  })
})
```

If the existing file had no `pool.end()` in `afterAll` because another mechanism closes the pool, keep the file's
original closing behaviour instead of adding it.

- [ ] **Step 3: Run both and watch them fail**

Run: `pnpm exec vitest run tests/unit/lote-de-etiquetas-lecturas.test.ts`
Expected: FAIL, `contarParaRevisarEnInicio` is not exported.
Run: `pnpm test:db tests/integration/datos-lote-de-etiquetas.test.ts`
Expected: FAIL, same.

- [ ] **Step 4: Write the readers**

`lib/datos/biblioteca.ts`:
- Add `import type { VozConMaterial } from "@/lib/dominio/biblioteca/lote-de-etiquetas"`.
- Replace `leerVoces` with:

```ts
/** A `voces` row as the readers select it, author embedded. */
interface FilaLeidaDeVoz {
  id: string
  etiqueta: string
  rol: string
  nombre_propuesto: string
  nombre_de_claude: boolean
  ideas_descartadas: boolean
  frase: string | null
  frase_segundo: number | null
  autor_id: string | null
  estado: string
  afirmaciones: number
  origen_del_nombre: string | null
  primer_segundo: number | null
  autores: { nombre: string } | null
}

function vozDesdeFila(voz: FilaLeidaDeVoz): VozDelMaterial {
  if (!esRolDeVoz(voz.rol)) throw new Error(`La voz ${voz.id} tiene un rol desconocido: ${voz.rol}`)
  return {
    id: voz.id,
    etiqueta: voz.etiqueta,
    rol: voz.rol,
    nombre: voz.autores?.nombre ?? voz.nombre_propuesto,
    autorId: voz.autor_id,
    frase: voz.frase,
    segundo: voz.frase_segundo,
    estado: voz.estado === "confirmada" ? "confirmada" : "propuesta",
    afirmaciones: voz.afirmaciones,
    nombreDeClaude: voz.nombre_de_claude,
    ideasDescartadas: voz.ideas_descartadas,
    origenDelNombre: esOrigenDelNombre(voz.origen_del_nombre) ? voz.origen_del_nombre : null,
    primerSegundo: voz.primer_segundo,
    nombrePropuesto: voz.nombre_propuesto,
  }
}

async function leerVoces(db: Db, materialId: string): Promise<VozDelMaterial[]> {
  const { data, error } = await db
    .from("voces")
    .select(
      "id, etiqueta, rol, nombre_propuesto, nombre_de_claude, ideas_descartadas, frase, frase_segundo, autor_id, estado, afirmaciones, origen_del_nombre, primer_segundo, autores ( nombre )",
    )
    .eq("material_id", materialId)
    .order("orden")
    .order("etiqueta")
  if (error) throw new Error(`No pude leer las voces del material ${materialId}: ${error.message}`, { cause: error })
  return data.map(vozDesdeFila)
}

/** Voices by id with the material they were heard in (5d-3: the week's batch). A voice not readable is left out. */
export async function leerVocesConMaterial(db: Db, ids: readonly string[]): Promise<Map<string, VozConMaterial>> {
  const { data, error } = await db
    .from("voces")
    .select(
      "id, etiqueta, rol, nombre_propuesto, nombre_de_claude, ideas_descartadas, frase, frase_segundo, autor_id, estado, afirmaciones, origen_del_nombre, primer_segundo, autores ( nombre ), materiales ( id, titulo, tipo, origen_url, archivo_clave )",
    )
    .in("id", [...ids])
  if (error) throw new Error(`No pude leer las voces de la semana: ${error.message}`, { cause: error })
  return new Map(data.map((fila) => [fila.id, { voz: vozDesdeFila(fila), material: fila.materiales }]))
}
```

`esRolDeVoz` and `esOrigenDelNombre` are declared above `leerVoces` today; keep them above `vozDesdeFila`.

`lib/datos/lote-de-etiquetas.ts`:
- Imports: add `type VozDeLaSemana` and `vozDeLaSemana` to the `@/lib/dominio/biblioteca/lote-de-etiquetas` import, and
  `import { leerVocesConMaterial } from "./biblioteca"`.
- Add after `leerLoteDeLaSemana`:

```ts
const FilaDeVozDelLote = z.object({ posicion: z.number().int(), voz_id: z.string(), hecha: z.boolean() })

/** The week's voices (spec 5d-3), in order. Read after `lote_de_la_semana`, which builds the batch on Coni's first read. */
export async function leerVocesDeLaSemana(db: Db): Promise<VozDeLaSemana[]> {
  const { data, error } = await db.rpc("voces_de_la_semana")
  if (error) throw new Error(`No pude leer las voces de la semana: ${error.message}`, { cause: error })
  const filas = z.array(FilaDeVozDelLote).parse(data)
  if (filas.length === 0) return []
  const voces = await leerVocesConMaterial(
    db,
    filas.map((fila) => fila.voz_id),
  )
  return filas.flatMap((fila) => {
    const leida = voces.get(fila.voz_id)
    return leida ? [vozDeLaSemana(fila, leida)] : []
  })
}
```

- Replace `contarEtiquetasParaInicio` with:

```ts
/** Inicio opens even when this read fails (as the merges line): the failure is logged and counts 0. */
export async function contarParaRevisarEnInicio(db: Db): Promise<number> {
  try {
    const { tarjetas, voces } = await leerTarjetas(db)
    return pendientesDeLote(tarjetas, voces)
  } catch (error) {
    console.error("No pude contar lo que hay para revisar para Inicio", error)
    return 0
  }
}
```

- `RevisionDeEtiquetas` becomes:

```ts
export type RevisionDeEtiquetas =
  | { estado: "lista"; items: ItemDeLote[]; tarjetas: TarjetaDeEtiqueta[]; voces: VozDeLaSemana[] }
  | { estado: "error" }
```

- `leerTarjetas` becomes:

```ts
async function leerTarjetas(
  db: Db,
): Promise<{ items: ItemDeLote[]; tarjetas: TarjetaDeEtiqueta[]; voces: VozDeLaSemana[] }> {
  // The tags first: their read builds the batch on Coni's first visit of the week, voices included.
  const items = await leerLoteDeLaSemana(db)
  const voces = await leerVocesDeLaSemana(db)
  if (items.length === 0) return { items, tarjetas: [], voces }
  const ids = [...new Set(items.map((item) => item.afirmacionId))]
  const [afirmaciones, catalogo] = await Promise.all([
    Promise.all(ids.map((id) => leerAfirmacion(db, id))),
    leerCatalogoDeEtiquetas(db),
  ])
  const porId = new Map<string, AfirmacionLeida>(
    afirmaciones.flatMap((afirmacion) => (afirmacion ? [[afirmacion.id, afirmacion] as const] : [])),
  )
  const tarjetas = items.flatMap((item) => {
    const tarjeta = tarjetaDeItem(item, porId.get(item.afirmacionId) ?? null, catalogo)
    return tarjeta ? [tarjeta] : []
  })
  return { items, tarjetas, voces }
}
```

`app/(app)/page.tsx`:
- Import `contarParaRevisarEnInicio` instead of `contarEtiquetasParaInicio`.
- In the `Promise.all`, rename the destructured `etiquetasPorRevisar` to `cosasPorRevisar` and call
  `contarParaRevisarEnInicio(db)`; pass `cosasPorRevisar` to `construirInicio` instead of `etiquetasPorRevisar`.

- [ ] **Step 5: Run both and watch them pass**

Run: `pnpm exec vitest run tests/unit/lote-de-etiquetas-lecturas.test.ts`
Expected: PASS.
Run: `pnpm test:db tests/integration/datos-lote-de-etiquetas.test.ts`
Expected: PASS.
Run: `pnpm type`
Expected: no errors except, if any, the revisar page test fixtures (fixed in Task 19).

- [ ] **Step 6: Commit**

```bash
pnpm exec biome check --write lib/datos/biblioteca.ts lib/datos/lote-de-etiquetas.ts "app/(app)/page.tsx" tests/unit/lote-de-etiquetas-lecturas.test.ts tests/integration/datos-lote-de-etiquetas.test.ts
git add lib/datos/biblioteca.ts lib/datos/lote-de-etiquetas.ts "app/(app)/page.tsx" tests/unit/lote-de-etiquetas-lecturas.test.ts tests/integration/datos-lote-de-etiquetas.test.ts
git commit -m "Read the week's voices and count them in Inicio (5d-3)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 19: «Quién habla» first on the review page

**Files:**
- Modify: `app/(app)/biblioteca/materiales/[id]/voces-del-material.tsx`,
  `app/(app)/biblioteca/etiquetas/revisar/page.tsx`
- Create: `app/(app)/biblioteca/etiquetas/revisar/voces-de-la-semana.tsx`
- Test: `tests/unit/biblioteca-pagina-revisar-etiquetas.test.tsx`

- [ ] **Step 1: Write the failing test**

`tests/unit/biblioteca-pagina-revisar-etiquetas.test.tsx`:
- In `vi.hoisted`, the `leerRevisionDeEtiquetas` default becomes
  `({ estado: "lista", items: [], tarjetas: [], voces: [] })`, and add next to `datos`:

```ts
  biblioteca: { listarAutores: vi.fn(async (..._: unknown[]) => []) },
```

  (destructure it: `const { esConi, datos, biblioteca } = vi.hoisted(...)`).
- Add `vi.mock("@/lib/datos/biblioteca", () => biblioteca)`.
- The `@/app/(app)/biblioteca/acciones` mock gains `confirmarVozAccion: vi.fn(), crearAutorAccion: vi.fn(),
  urlDelFragmentoAccion: vi.fn(),`.
- Imports: add `import { VocesDeLaSemana } from "@/app/(app)/biblioteca/etiquetas/revisar/voces-de-la-semana"` and
  `vozDeLaSemana` to the `@/lib/dominio/biblioteca/lote-de-etiquetas` import.
- Every `mockResolvedValueOnce({ estado: "lista", items, tarjetas })` gains `voces: []`.
- In «says there is nothing this week when the batch is empty», `"Etiquetas para revisar"` becomes
  `"Para revisar esta semana"`.
- Add:

```ts
const VOZ_DEL_LOTE = vozDeLaSemana(
  { posicion: 1, hecha: false },
  {
    voz: {
      id: "bbbbbbbb-0000-4000-8000-000000000001",
      etiqueta: "speaker_1",
      rol: "moderador",
      nombre: "Kilian M. Pohl",
      autorId: null,
      frase: "Le damos la palabra a Kilian.",
      segundo: 75,
      estado: "propuesta",
      afirmaciones: 4,
      nombreDeClaude: true,
      ideasDescartadas: false,
      origenDelNombre: "dicho",
      primerSegundo: 70,
      nombrePropuesto: "Kilian M. Pohl",
    },
    material: {
      id: "cccccccc-0000-4000-8000-000000000001",
      titulo: "Panel 1 - AI4MH Symposium 2026",
      tipo: "link",
      origen_url: "https://youtu.be/z2TSHNK8fY8",
      archivo_clave: null,
    },
  },
)

describe("the week's voices (change 5d-3)", () => {
  it("puts «Quién habla» before the tags, with the authors to change a voice, and counts both in the progress", async () => {
    const items = [item({ posicion: 2 })]
    datos.leerRevisionDeEtiquetas.mockResolvedValueOnce({
      estado: "lista",
      items,
      tarjetas: items.map(tarjeta),
      voces: [VOZ_DEL_LOTE],
    })
    const arbol = elementos(await RevisarEtiquetas())
    expect(textos(arbol)).toContain("0 de 2")
    const voces = arbol.findIndex((e) => e.type === VocesDeLaSemana)
    const primeraTarjeta = arbol.findIndex((e) => e.type === TarjetaDeEtiquetaDudosa)
    expect(arbol[voces]?.props.voces).toEqual([VOZ_DEL_LOTE])
    expect(voces).toBeGreaterThanOrEqual(0)
    expect(voces).toBeLessThan(primeraTarjeta)
    expect(biblioteca.listarAutores).toHaveBeenCalled()
  })

  it("is not empty with voices and no tags, and is done only when the voices are", async () => {
    datos.leerRevisionDeEtiquetas.mockResolvedValueOnce({ estado: "lista", items: [], tarjetas: [], voces: [VOZ_DEL_LOTE] })
    const pendiente = textos(elementos(await RevisarEtiquetas()))
    expect(pendiente).not.toContain("No hay etiquetas dudosas esta semana.")
    expect(pendiente).not.toContain("Listo por esta semana. El próximo lote llega el lunes.")

    datos.leerRevisionDeEtiquetas.mockResolvedValueOnce({
      estado: "lista",
      items: [],
      tarjetas: [],
      voces: [{ ...VOZ_DEL_LOTE, hecha: true }],
    })
    expect(textos(elementos(await RevisarEtiquetas()))).toContain(
      "Listo por esta semana. El próximo lote llega el lunes.",
    )
  })

  it("reads no authors when there is no voice", async () => {
    await RevisarEtiquetas()
    expect(biblioteca.listarAutores).not.toHaveBeenCalled()
  })
})
```

- [ ] **Step 2: Run it and watch it fail**

Run: `pnpm exec vitest run tests/unit/biblioteca-pagina-revisar-etiquetas.test.tsx`
Expected: FAIL: `voces-de-la-semana` does not exist, and the title is still the old one.

- [ ] **Step 3: Let a voice card carry the material and «Escuchar»**

`app/(app)/biblioteca/materiales/[id]/voces-del-material.tsx`:
- Imports: add `import { FilaParaEscuchar } from "@/components/escuchar"` and
  `import type { MomentoParaEscuchar } from "@/lib/dominio/escuchar"`.
- `function FilaDeVoz({` becomes `export function FilaDeVoz({`, its destructuring adds `material = null, momento = null,`
  and its props type adds:

```ts
  /** The review page (5d-3) names the material the voice was heard in; the material's own page does not. */
  material?: string | null
  /** «Escuchar» at the phrase where the voice was introduced (5d-3). */
  momento?: MomentoParaEscuchar | null
```

- In its JSX, after `<p className="text-meta text-apagado">{detalle}</p>` add
  `{material ? <p className="text-meta text-apagado">{material}</p> : null}`, and right after the `voz.frase` paragraph
  block add `{momento ? <FilaParaEscuchar clave={voz.id} momento={momento} /> : null}`.

`app/(app)/biblioteca/etiquetas/revisar/voces-de-la-semana.tsx`:

```tsx
"use client"

import { useId, useState } from "react"
import { FilaDeVoz } from "@/app/(app)/biblioteca/materiales/[id]/voces-del-material"
import type { AutorDeLista } from "@/lib/dominio/biblioteca/autores"
import { TEXTOS_DE_REVISION, type VozDeLaSemana } from "@/lib/dominio/biblioteca/lote-de-etiquetas"

/** Spec 5d-3: the batch's voices first, each with the material's «Voces» controls and «Escuchar» at its phrase. */
export function VocesDeLaSemana({ voces, autores }: { voces: VozDeLaSemana[]; autores: AutorDeLista[] }) {
  const id = useId()
  // Confirmed here before the refreshed page says so; a refusal takes the voice out again (as VocesDelMaterial).
  const [confirmadas, setConfirmadas] = useState<ReadonlySet<string>>(new Set())
  if (voces.length === 0) return null

  const marcar = (vozId: string, confirmada: boolean) =>
    setConfirmadas((antes) => {
      const despues = new Set(antes)
      if (confirmada) despues.add(vozId)
      else despues.delete(vozId)
      return despues
    })

  return (
    <section aria-labelledby={`${id}-titulo`} className="grid gap-3">
      <h2 id={`${id}-titulo`} className="text-cuerpo font-semibold">
        {TEXTOS_DE_REVISION.quienHabla}
      </h2>
      <ul className="grid gap-3 lg:grid-cols-2">
        {voces.map(({ voz, material, momento }) => (
          <FilaDeVoz
            key={voz.id}
            voz={confirmadas.has(voz.id) ? { ...voz, estado: "confirmada" as const } : voz}
            autores={autores}
            video={momento?.origen.tipo === "youtube" ? momento.origen.enlace : null}
            material={material}
            momento={momento}
            alConfirmar={() => marcar(voz.id, true)}
            alRevertir={() => marcar(voz.id, false)}
          />
        ))}
      </ul>
    </section>
  )
}
```

`app/(app)/biblioteca/etiquetas/revisar/page.tsx`, the whole file:

```tsx
import { Volver } from "@/components/ui/volver"
import { listarAutores } from "@/lib/datos/biblioteca"
import { leerRevisionDeEtiquetas } from "@/lib/datos/lote-de-etiquetas"
import { progresoDeLote, TEXTOS_DE_REVISION } from "@/lib/dominio/biblioteca/lote-de-etiquetas"
import { exigirConi } from "@/lib/sesion/coni"
import { TarjetaDeEtiquetaDudosa } from "./tarjeta-de-etiqueta"
import { VocesDeLaSemana } from "./voces-de-la-semana"

/**
 * Spec 6c-2 and 5d-3: the week's batch, five at most, voices first and then the doubtful tags. Two columns from
 * 1024 px (the Biblioteca uses the width on a computer), one on a phone and a tablet. Coni only, like every
 * Biblioteca page (Ajustes a la spec, 1).
 */
export default async function RevisarEtiquetas() {
  const { db } = await exigirConi()
  const revision = await leerRevisionDeEtiquetas(db)
  const items = revision.estado === "lista" ? revision.items : []
  const tarjetas = revision.estado === "lista" ? revision.tarjetas : []
  const voces = revision.estado === "lista" ? revision.voces : []
  // «Cambiar» on a voice picks among the authors; nothing to read without a voice.
  const autores = voces.length > 0 ? await listarAutores(db) : []
  const aviso =
    revision.estado === "error"
      ? TEXTOS_DE_REVISION.error
      : items.length === 0 && voces.length === 0
        ? TEXTOS_DE_REVISION.vacio
        : tarjetas.every((tarjeta) => tarjeta.estado === "hecha") && voces.every((voz) => voz.hecha)
          ? TEXTOS_DE_REVISION.listo
          : null
  return (
    <div className="grid gap-6">
      <Volver href="/">Inicio</Volver>
      <header className="grid gap-1.5">
        <h1 className="text-pantalla">{TEXTOS_DE_REVISION.titulo}</h1>
        {tarjetas.length + voces.length > 0 ? (
          <p className="text-meta text-apagado">{progresoDeLote(tarjetas, voces)}</p>
        ) : null}
      </header>
      {aviso ? <p className="text-cuerpo text-apagado">{aviso}</p> : null}
      <VocesDeLaSemana voces={voces} autores={autores} />
      {tarjetas.length > 0 ? (
        <ol className="grid gap-3 lg:grid-cols-2">
          {tarjetas.map((tarjeta) => (
            // Keyed by its state too: a card that became done remounts and drops an editor left open.
            <li key={`${tarjeta.posicion}-${tarjeta.estado}`}>
              <TarjetaDeEtiquetaDudosa tarjeta={tarjeta} />
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  )
}
```

- [ ] **Step 4: Run it and watch it pass, then the material page's voice tests**

Run: `pnpm exec vitest run tests/unit/biblioteca-pagina-revisar-etiquetas.test.tsx`
Expected: PASS.
Run: `pnpm exec vitest run $(grep -l "voces-del-material\|VocesDelMaterial" tests/unit/*.tsx)`
Expected: PASS (the material page passes neither `material` nor `momento`, so nothing changes there).
Run: `pnpm type`
Expected: no errors.

- [ ] **Step 5: Commit**

```bash
pnpm exec biome check --write "app/(app)/biblioteca/materiales/[id]/voces-del-material.tsx" "app/(app)/biblioteca/etiquetas/revisar/voces-de-la-semana.tsx" "app/(app)/biblioteca/etiquetas/revisar/page.tsx" tests/unit/biblioteca-pagina-revisar-etiquetas.test.tsx
head -1 "app/(app)/biblioteca/materiales/[id]/voces-del-material.tsx" "app/(app)/biblioteca/etiquetas/revisar/voces-de-la-semana.tsx"   # both "use client"
git add "app/(app)/biblioteca/materiales/[id]/voces-del-material.tsx" "app/(app)/biblioteca/etiquetas/revisar/voces-de-la-semana.tsx" "app/(app)/biblioteca/etiquetas/revisar/page.tsx" tests/unit/biblioteca-pagina-revisar-etiquetas.test.tsx
git commit -m "Show «Quién habla» first in the week's batch (5d-3)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 20: E2E, Coni confirms a voice from the batch and Inicio's number drops

**Files:**
- Modify: `tests/e2e/biblioteca-escena.ts`, `tests/e2e/biblioteca-lote-de-etiquetas.spec.ts`,
  `tests/e2e/biblioteca-lote-de-etiquetas.escritorio.ts`

- [ ] **Step 1: Update the scene and write the failing E2E**

`tests/e2e/biblioteca-escena.ts`, after `sinEtiquetasDudosas`:

```ts
/** No voice waits for her (change 5d-3): every proposed voice taken as the audience, as postgres. */
export async function sinVocesPorConfirmar(): Promise<void> {
  await pool.query(
    "update public.voces set rol = 'publico', autor_id = null, estado = 'confirmada', confirmada_en = now() where estado = 'propuesta'",
  )
}
```

`tests/e2e/biblioteca-lote-de-etiquetas.spec.ts`, the whole file:

```ts
import { expect, type Page, test } from "@playwright/test"
import { pool } from "../integration/db"
import { bloquearRedExterna, revisarConAxe } from "./ayudas"
import {
  type EscenaDeEtiquetas,
  GANCHO_INSTAGRAM,
  GANCHO_LINKEDIN,
  IDEA_DE_CONI,
  ORADORA,
  sembrarAutoresYTemas,
  sembrarLoteDeEtiquetas,
  sembrarVoces,
  sinEtiquetasDudosas,
  sinVocesPorConfirmar,
  TITULO_LISTO,
} from "./biblioteca-escena"

let escena: EscenaDeEtiquetas

const tarjeta = (page: Page, texto: string) => page.getByRole("article").filter({ hasText: texto })

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  await sembrarAutoresYTemas()
  escena = await sembrarLoteDeEtiquetas()
  // One proposed voice on the ready material (a YouTube video): the batch takes it first (5d-3).
  await sembrarVoces(escena.listo)
})

test.afterEach(() => sinEtiquetasDudosas())

test("goes from Inicio's line to the batch, confirms the voice and the tags, and ends the week", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByText("Tienes 4 cosas para revisar")).toBeVisible()
  await page.getByRole("link", { name: "Revisar", exact: true }).click()
  await expect(page).toHaveURL(/\/biblioteca\/etiquetas\/revisar$/)
  await expect(page.getByRole("heading", { level: 1, name: "Para revisar esta semana" })).toBeVisible()
  await expect(page.getByText("0 de 4")).toBeVisible()
  await expect(page.getByRole("article")).toHaveCount(3)
  expect(await revisarConAxe(page, "para revisar en el celular")).toEqual([])
  await page.waitForLoadState("networkidle")

  // The voice first: its material, «Escuchar» at the phrase, and «Confirmar».
  const quienHabla = page.getByRole("region", { name: "Quién habla" })
  await expect(quienHabla.getByText(TITULO_LISTO)).toBeVisible()
  await expect(quienHabla.getByRole("link", { name: `▶ ${ORADORA} · 1:15` })).toHaveAttribute(
    "href",
    "https://www.youtube.com/watch?v=z2TSHNK8fY8&t=75s",
  )
  await quienHabla.getByRole("button", { name: `Confirmar ${ORADORA}` }).click()
  await expect(page.getByText("1 de 4")).toBeVisible()
  const voz = await pool.query<{ estado: string }>(
    "select estado from public.voces where material_id = $1 and etiqueta = 'speaker_1'",
    [escena.listo],
  )
  expect(voz.rows).toEqual([{ estado: "confirmada" }])

  // Inicio's number drops.
  await page.goto("/")
  await expect(page.getByText("Tienes 3 cosas para revisar")).toBeVisible()
  await page.getByRole("link", { name: "Revisar", exact: true }).click()
  await expect(page).toHaveURL(/\/biblioteca\/etiquetas\/revisar$/)
  await page.waitForLoadState("networkidle")

  // The hook type: «Está bien».
  await tarjeta(page, "Tipo de gancho sugerido").getByRole("button", { name: "Está bien" }).click()
  await expect(tarjeta(page, GANCHO_INSTAGRAM.frase).getByText("Confirmada por ti")).toBeVisible()
  await expect(page.getByText("2 de 4")).toBeVisible()

  // The LinkedIn emotion: «Cambiar» opens the 6c-1 list.
  const emocion = tarjeta(page, GANCHO_LINKEDIN.frase)
  await expect(emocion).toContainText("Claude no estaba segura")
  await emocion.getByRole("button", { name: "Cambiar" }).click()
  await emocion.getByRole("radio", { name: "Curiosidad" }).check()
  await emocion.getByRole("button", { name: "Cambiar", exact: true }).click()
  await expect(tarjeta(page, GANCHO_LINKEDIN.frase).getByText("Corregida por ti")).toBeVisible()
  const marca = await pool.query<{ id: string; valor: string; origen: string }>(
    "select id, valor, origen from public.afirmacion_marcas where afirmacion_id = $1 and marca = 'emocion' and red = 'linkedin'",
    [escena.nueva],
  )
  expect(marca.rows.map((m) => [m.valor, m.origen])).toEqual([["curiosidad", "coni"]])
  const registro = await pool.query(
    "select accion, marca_id from public.correcciones_de_etiqueta where afirmacion_id = $1 and campo = 'emocion'",
    [escena.nueva],
  )
  expect(registro.rows).toEqual([{ accion: "corrige", marca_id: marca.rows[0]?.id }])

  // The old claim's tipo: no «Está bien»; the claim and back.
  const tipo = tarjeta(page, IDEA_DE_CONI)
  await expect(tipo).toContainText("Quedó sin clasificar")
  await expect(tipo.getByRole("button", { name: "Está bien" })).toHaveCount(0)
  await tipo.getByRole("link", { name: "Ver la afirmación" }).click()
  await expect(page).toHaveURL(new RegExp(`/biblioteca/afirmaciones/${escena.antigua}\\?desde=`))
  await page.getByRole("link", { name: "Para revisar esta semana" }).click()
  await expect(page).toHaveURL(/\/biblioteca\/etiquetas\/revisar$/)
  await page.waitForLoadState("networkidle")
  await tarjeta(page, IDEA_DE_CONI).getByRole("button", { name: "Cambiar" }).click()
  await tarjeta(page, IDEA_DE_CONI).getByRole("radio", { name: "Consejo" }).check()
  await tarjeta(page, IDEA_DE_CONI).getByRole("button", { name: "Cambiar", exact: true }).click()
  await expect(tarjeta(page, IDEA_DE_CONI).getByText("Corregida por ti")).toBeVisible()

  await expect(page.getByText("Listo por esta semana. El próximo lote llega el lunes.")).toBeVisible()
  await expect(page.getByText("4 de 4")).toBeVisible()
  // The bottom bar is sticky: mid-page it overlaps a card's link, an artefact of that scroll position (as in
  // biblioteca-enlaces.spec.ts). At the end of the page it sits in the flow, so the batch is checked there.
  await expect
    .poll(() =>
      page.evaluate(() => {
        window.scrollTo(0, document.documentElement.scrollHeight)
        return Math.ceil(window.scrollY + window.innerHeight) >= document.documentElement.scrollHeight
      }),
    )
    .toBe(true)
  expect(await revisarConAxe(page, "lote terminado en el celular")).toEqual([])

  await page.goto("/")
  await expect(page.getByText(/cosas? para revisar/)).toHaveCount(0)
})

test("says there is nothing to review in a week with no doubtful tag and no voice, and Inicio says nothing", async ({
  page,
}) => {
  await sinEtiquetasDudosas()
  await sinVocesPorConfirmar()
  await page.goto("/biblioteca/etiquetas/revisar")
  await expect(page.getByText("No hay etiquetas dudosas esta semana.")).toBeVisible()
  await expect(page.getByRole("article")).toHaveCount(0)
  await expect(page.getByRole("region", { name: "Quién habla" })).toHaveCount(0)
  await page.goto("/")
  await expect(page.getByText(/cosas? para revisar/)).toHaveCount(0)
})
```

`tests/e2e/biblioteca-lote-de-etiquetas.escritorio.ts`: replace `name: "Etiquetas para revisar"` with
`name: "Para revisar esta semana"`.

- [ ] **Step 2: Run them**

Run: `pnpm exec playwright test tests/e2e/biblioteca-lote-de-etiquetas.spec.ts`
Expected: PASS (on `origin/main` the same file fails at «Tienes 4 cosas para revisar»: the batch has no voices).
Run: `pnpm exec playwright test --project=escritorio tests/e2e/biblioteca-lote-de-etiquetas.escritorio.ts`
Expected: PASS.
Run: `pnpm exec playwright test tests/e2e/biblioteca-voces.spec.ts`
Expected: PASS (the material page's voices unchanged).

- [ ] **Step 3: Commit**

```bash
pnpm exec biome check --write tests/e2e/biblioteca-escena.ts tests/e2e/biblioteca-lote-de-etiquetas.spec.ts tests/e2e/biblioteca-lote-de-etiquetas.escritorio.ts
git add tests/e2e/biblioteca-escena.ts tests/e2e/biblioteca-lote-de-etiquetas.spec.ts tests/e2e/biblioteca-lote-de-etiquetas.escritorio.ts
git commit -m "E2E: confirm a voice from the weekly batch and Inicio's count drops (5d-3)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 21: Verify Part 3

- [ ] `pnpm type`, `pnpm lint`, `pnpm test:run`: green.
- [ ] One at a time: `pnpm test:db tests/integration/lote-de-etiquetas.test.ts`, then
  `pnpm test:db tests/integration/datos-lote-de-etiquetas.test.ts`, then `pnpm test:db tests/integration/listas.test.ts`,
  then every other DB file that seeds voices or reads the batch
  (`grep -l "voces\|lote_de_la_semana\|aislar" tests/integration/*.ts`). Green.
- [ ] One at a time: `pnpm exec playwright test tests/e2e/biblioteca-lote-de-etiquetas.spec.ts`,
  `pnpm exec playwright test --project=escritorio tests/e2e/biblioteca-lote-de-etiquetas.escritorio.ts`,
  `pnpm exec playwright test tests/e2e/biblioteca-voces.spec.ts`, and the specs that use `sinEtiquetasDudosas`
  (`grep -l sinEtiquetasDudosas tests/e2e/*.ts`). Green.
- [ ] Render the real routes once: `pnpm dev`, signed in as Coni locally open `/` and `/biblioteca/etiquetas/revisar`
  with one proposed voice seeded; both answer 200, the voice card shows its material and «Escuchar», and the dev log
  has no `Error`.
- [ ] `grep -rn "Etiquetas para revisar\|etiquetasPorRevisar\|contarEtiquetasParaInicio\|lineaDeEtiquetasPorRevisar" app lib tests`
  prints nothing.
- [ ] `supabase db push --dry-run` lists only `20261216000200_lote_unico.sql`.

### Task 22: Roll out Part 3

- [ ] Push, open the PR (`5d-3: one weekly batch, voices first`, closes #20, body ending in
  `🤖 Generated with [Claude Code](https://claude.com/claude-code)`), wait for CI green and the review.
- [ ] `supabase db push` (the batch migration), then merge. No Trigger deploy.
- [ ] Confirm production serves it: the Vercel production deployment for the merge SHA is READY.
- [ ] Production effect: a batch already built this week has no voices (it was filled before the migration); the next
  Monday's batch holds 5 of the 6 proposed voices and the sixth comes the week after. Do not rebuild this week's batch
  (it would discard what Coni already reviewed) unless Federico asks for it.
- [ ] After merge, close #20 and move its board card to done.

---

## Spec vs code: what this plan resolves

1. `momentosDelRespaldo(db, ids)` (spec) cannot give the frozen author from ids alone: the plan takes the backing's
   claims (`{ id, autor }`), so `autor` is what Coni signs (Task 2).
2. The spec says `urlDelFragmento` uses `exigirMaterialVisible`, which answers «No encontré ese material.»
   (`lib/acciones/biblioteca.ts:129-138`); the spec's error is «Este fragmento ya no está disponible». The plan does
   its own `borrar_desde is null` read and answers the spec's sentence for every case (Task 3).
3. Carousel gate 1 has no «Fuente:» line (`app/(app)/guion/[id]/pantalla-carrusel.tsx:126-129`, it is baked into the
   slides): the block goes right after the slides (Task 5).
4. No new minute formatter: `reloj` (`lib/dominio/biblioteca/minutos-faltantes.ts:10`) already gives m:ss and h:mm:ss.
5. `fuentesCitadas` feeds the writer and the revision as `Fuente[]` (`lib/proveedores/anthropic/secciones.ts:55`,
   `lib/dominio/respaldo.ts:69-79`): the plan widens it to `FuenteCitada = Fuente | EventoCitado` and adapts
   `ajenoDelRespaldo` (Task 9).
6. The latest `llenar_lote_de_etiquetas` is `language sql`
   (`supabase/migrations/20261203000100_listas_editables.sql:581`); it needs the voice count before the tag limit, so
   it becomes plpgsql with the same signature and the same tag body (Task 15).
7. Voices with `rol = 'publico'` are left out of the batch, as `esPorConfirmar` (`lib/dominio/biblioteca/voces.ts:181`)
   says the audience never waits for her; the spec only says `estado = 'propuesta'`.
8. `aislar` (`tests/integration/lote-de-etiquetas-comun.ts:31`) must also take proposed voices out, or the existing
   batch tests would see local voices first (Task 15).
9. Wording the spec leaves open: Inicio's action label «Revisar etiquetas» (`lib/inicio/modelo.ts:409`) becomes
   «Revisar»; the claim page's «Volver» label (`lib/dominio/biblioteca/etiquetas-de-afirmacion.ts:365`) follows the
   new page title; the empty text «No hay etiquetas dudosas esta semana.» is kept.
