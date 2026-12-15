# Issue #166: YouTube from the pasted transcript, with named speakers (plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A YouTube video enters Conidolly only from its pasted transcript with clocks; Claude splits it into speaker turns and names each voice as the video's description writes it; Gemini leaves the YouTube path.

**Architecture:** The upload form requires a transcript with clocks. `extraerLink` parses it into caption lines, reads the description with the YouTube Data API (tolerant), pays 5e's `turnosDelMaterial`, and groups the lines into stanzas with `hablante`. The description travels in the extraction to the voices step, where the prompt picks names from it, `sinTitulos` strips degrees, and `origen_del_nombre = 'descripcion'` tells Coni where the name came from.

**Tech Stack:** Next 16, Supabase, Trigger.dev v4, Vitest + msw, zod, Anthropic SDK.

**Spec:** `docs/superpowers/specs/2026-12-14-youtube-transcripcion-166-design.md`. Worktree `.worktrees/youtube-166`, branch `fix/youtube-transcripcion-166`.

**Rules for every task:** TDD (failing test first). Stage files explicitly (`git add <paths>`), never `git add -A`. `pnpm exec biome check --write <files>` (never `--unsafe`). `test:db` one file at a time. Never `supabase db reset`. No em dashes in code, copy or docs. Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## File map

| File | Change |
|---|---|
| `lib/ingesta/limpiar-transcripcion-youtube.ts` | + `lineasDeTranscripcionDeYoutube`, `estrofasDeLineas`; `partesDeTranscripcionDeYoutube` built on them |
| `lib/dominio/biblioteca/subir.ts`, `lib/dominio/biblioteca/youtube.ts` | transcript and clocks required; id always required; new help text |
| `lib/proveedores/youtube.ts` | `leerDescripcion` replaces `leerVideo` |
| `lib/proveedores/anthropic/voces.ts` | `descripcion` input, guide rule, `sinTitulos`, `seDijo` reads the description |
| `lib/dominio/biblioteca/voces.ts`, `lib/datos/biblioteca.ts`, `lib/atribucion/tareas.ts` | origin «descripcion» |
| `supabase/migrations/20261214000200_voces_origen_descripcion.sql` | check gains `descripcion` |
| `app/(app)/biblioteca/materiales/[id]/voces-del-material.tsx` | «Nombre tomado de la descripción del video» |
| `lib/ingesta/voces.ts`, `lib/ingesta/afirmar.ts` | thread `descripcion` (fingerprint only when present) |
| `lib/ingesta/procesar.ts` | `extraerDeYoutube`; `Extraccion.descripcion`; Gemini path out |
| `lib/ingesta/gemini.ts`, `lib/ingesta/gemini-tramos.ts`, most of `lib/proveedores/gemini.ts`, `lib/produccion/reintentos.ts` clause | deleted |
| `tests/integration/youtube-comun.ts` (new), `tests/integration/procesar-youtube.test.ts` (new) | Data API fake, end-to-end tests |

---

### Task 1: Caption lines and speaker stanzas from a pasted transcript

**Files:**
- Modify: `lib/ingesta/limpiar-transcripcion-youtube.ts`
- Test: `tests/unit/limpiar-transcripcion-youtube.test.ts`

- [ ] **Step 1: Write the failing tests** (append to the test file; import the two new names next to the existing ones)

```ts
import { estrofasDeLineas, lineasDeTranscripcionDeYoutube } from "@/lib/ingesta/limpiar-transcripcion-youtube"

describe("lineasDeTranscripcionDeYoutube", () => {
  it("reads the desktop format, each line ending where the next starts", () => {
    const texto = "0:000 segundosSo, good morning.\n0:1212 segundosLove the enthusiasm.\n0:2020 segundosThanks."
    expect(lineasDeTranscripcionDeYoutube(texto)).toEqual({
      inicio: "",
      lineas: [
        [0, 12, "So, good morning."],
        [12, 20, "Love the enthusiasm."],
        [20, 20, "Thanks."],
      ],
    })
  })

  it("keeps text before the first clock apart and drops empty subtitles", () => {
    const texto = "Intro sin reloj\n0:05\nHola\n0:09\n[Música]\n0:12\nChao"
    expect(lineasDeTranscripcionDeYoutube(texto)).toEqual({
      inicio: "Intro sin reloj",
      lineas: [
        [5, 12, "Hola"],
        [12, 12, "Chao"],
      ],
    })
  })

  it("gives no lines for a transcript without clocks", () => {
    expect(lineasDeTranscripcionDeYoutube("Texto corrido\nsin marcas").lineas).toEqual([])
  })
})

describe("estrofasDeLineas", () => {
  const lineas: [number, number, string][] = [
    [0, 4, "Welcome everyone"],
    [4, 8, "to the panel."],
    [8, 12, "Thank you, I study"],
    [12, 16, "depression."],
  ]

  it("groups lines into stanzas that close at a sentence end", () => {
    expect(estrofasDeLineas(lineas)).toEqual([
      { texto: "Welcome everyone to the panel.", ubicacion: { segundo: 0, hasta: 8, pista: "voz" } },
      { texto: "Thank you, I study depression.", ubicacion: { segundo: 8, pista: "voz" } },
    ])
  })

  it("also closes a stanza where the speaker changes, and each stanza carries its speaker", () => {
    const hablantes = ["Hablante 1", "Hablante 1", "Hablante 2", "Hablante 2"]
    const sinPunto: [number, number, string][] = lineas.map(([s, h, t]) => [s, h, t.replace(".", "")])
    expect(estrofasDeLineas(sinPunto, hablantes)).toEqual([
      {
        texto: "Welcome everyone to the panel",
        ubicacion: { segundo: 0, hasta: 8, hablante: "Hablante 1", pista: "voz" },
      },
      { texto: "Thank you, I study depression", ubicacion: { segundo: 8, hablante: "Hablante 2", pista: "voz" } },
    ])
  })
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm exec vitest run tests/unit/limpiar-transcripcion-youtube.test.ts`
Expected: FAIL, `lineasDeTranscripcionDeYoutube is not a function`.

- [ ] **Step 3: Implement** (replace `partesDeTranscripcionDeYoutube` and add the two functions; `subtitulos`, `limpio`, `ultimaPalabra`, `ESTROFA_MAXIMA_SEGUNDOS` stay as they are)

```ts
import type { Linea } from "@/lib/atribucion/json3"

/**
 * The caption lines of a transcript copied from YouTube's "Mostrar transcripción" (issue #166): one per clock, cleaned,
 * ending at the next line's clock (the last at its own). Empty subtitles (only a sound label) are dropped. The text
 * before the first clock comes apart: it has no minute.
 */
export function lineasDeTranscripcionDeYoutube(texto: string): { inicio: string; lineas: Linea[] } {
  const { antesDelPrimerReloj, lista } = subtitulos(texto)
  const dichos = lista
    .map((s) => ({ segundo: s.segundo, texto: limpio(s.lineas) }))
    .filter((d) => d.texto !== "")
  const lineas = dichos.map((d, i): Linea => [d.segundo, dichos[i + 1]?.segundo ?? d.segundo, d.texto])
  return { inicio: limpio(antesDelPrimerReloj), lineas }
}

/**
 * Stanzas like Scribe's segments: one closes at a sentence end, before a clock 30 seconds or more after its first,
 * and (with speakers) where the speaker changes; it ends at the next stanza's clock. Each stanza carries its speaker.
 */
export function estrofasDeLineas(lineas: readonly Linea[], hablantes?: readonly (string | null)[]): Parte[] {
  const estrofas: { segundo: number; texto: string; hablante: string | null }[] = []
  let abierta: { segundo: number; dichos: string[]; hablante: string | null } | null = null
  const cerrar = () => {
    if (abierta) estrofas.push({ segundo: abierta.segundo, texto: abierta.dichos.join(" "), hablante: abierta.hablante })
    abierta = null
  }
  lineas.forEach(([segundo, , dicho], i) => {
    const hablante = hablantes?.[i] ?? null
    if (abierta !== null && (segundo - abierta.segundo >= ESTROFA_MAXIMA_SEGUNDOS || hablante !== abierta.hablante))
      cerrar()
    if (abierta === null) abierta = { segundo, dichos: [], hablante }
    abierta.dichos.push(dicho)
    if (finDeOracion(ultimaPalabra(dicho))) cerrar()
  })
  cerrar()
  return estrofas.map((estrofa, i): Parte => {
    const siguiente = estrofas[i + 1]?.segundo
    const hasta = siguiente !== undefined && siguiente > estrofa.segundo ? { hasta: siguiente } : {}
    const quien = estrofa.hablante === null ? {} : { hablante: estrofa.hablante }
    return { texto: estrofa.texto, ubicacion: { segundo: estrofa.segundo, ...hasta, ...quien, pista: "voz" } }
  })
}

/**
 * The parts of a transcript copied from YouTube's "Mostrar transcripción", so every claim keeps its minute (change
 * 5a): the stanzas of its lines. Text before the first clock is a part without minute; without any clock it is the
 * cleaned text as one part, exactly as before.
 */
export function partesDeTranscripcionDeYoutube(texto: string): Parte[] {
  const { inicio, lineas } = lineasDeTranscripcionDeYoutube(texto)
  if (lineas.length === 0) {
    const todo = limpiarTranscripcionDeYoutube(texto)
    return todo === "" ? [] : [{ texto: todo, ubicacion: { pagina: null } }]
  }
  const sinMinuto: Parte[] = inicio === "" ? [] : [{ texto: inicio, ubicacion: { pagina: null } }]
  return [...sinMinuto, ...estrofasDeLineas(lineas)]
}
```

Note the key order of `ubicacion` (`segundo, hasta, hablante, pista`) must match the tests' `toEqual` only by value; order does not matter for `toEqual`.

- [ ] **Step 4: Run the whole file** (the 5a tests of `partesDeTranscripcionDeYoutube` must still pass unchanged)

Run: `pnpm exec vitest run tests/unit/limpiar-transcripcion-youtube.test.ts`
Expected: PASS, all.

- [ ] **Step 5: Commit**

```bash
pnpm exec biome check --write lib/ingesta/limpiar-transcripcion-youtube.ts tests/unit/limpiar-transcripcion-youtube.test.ts
git add lib/ingesta/limpiar-transcripcion-youtube.ts tests/unit/limpiar-transcripcion-youtube.test.ts
git commit -m "Read a pasted YouTube transcript as caption lines and speaker stanzas (#166)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: The form requires a transcript with clocks and a video id

**Files:**
- Modify: `lib/dominio/biblioteca/subir.ts:145-152` and `:190-195`, `lib/dominio/biblioteca/youtube.ts:6-8`
- Test: `tests/unit/biblioteca-subir.test.ts` (replace the two 5c tests at lines 93-119)

- [ ] **Step 1: Replace the tests** «takes a YouTube link without a transcript (5c)…» and «refuses a YouTube link without a video id unless…» with:

```ts
  const CON_RELOJES = "0:000 segundosHola a todos.\n0:055 segundosHoy hablamos de deseo."

  it("asks for the transcript of a YouTube link and keeps it with the address (#166)", () => {
    const youtube = "https://www.youtube.com/watch?v=z2TSHNK8fY8"
    expect(error({ ...base, tipo: "link", url: youtube, archivos: [] })).toBe("Falta la transcripción del video.")
    expect(error({ ...base, tipo: "link", url: youtube, textoPegado: "   ", archivos: [] })).toBe(
      "Falta la transcripción del video.",
    )
    expect(leerEntrada({ ...base, tipo: "link", url: youtube, textoPegado: ` ${CON_RELOJES} `, archivos: [] })).toMatchObject({
      ok: true,
      datos: { url: youtube, textoPegado: CON_RELOJES },
    })
  })

  it("refuses a transcript without clocks (#166)", () => {
    const youtube = "https://www.youtube.com/watch?v=z2TSHNK8fY8"
    expect(error({ ...base, tipo: "link", url: youtube, textoPegado: "Texto corrido\nsin marcas", archivos: [] })).toBe(
      "Copia la transcripción con las marcas de tiempo (0:00) para que cada idea quede con su minuto y su orador.",
    )
  })

  it("refuses a YouTube link without a video id, even with its transcript (#166)", () => {
    expect(
      error({ ...base, tipo: "link", url: "https://www.youtube.com/@canal", textoPegado: CON_RELOJES, archivos: [] }),
    ).toBe("No reconozco ese enlace de YouTube.")
  })
```

Check `error()` returns the first issue message; if a link fails two checks it must report the id first (the id check runs before the transcript checks below).

- [ ] **Step 2: Run to see them fail**

Run: `pnpm exec vitest run tests/unit/biblioteca-subir.test.ts`
Expected: FAIL on the three new tests.

- [ ] **Step 3: Implement** in `subir.ts` (`case "link"`), replacing the `else if (esYoutube(...) && !entrada.textoPegado?.trim() && !idDeVideo(...))` branch:

```ts
      } else if (esYoutube(entrada.url.trim())) {
        // Issue #166: a YouTube video enters only from its transcript with clocks, which give minute and speakers.
        const transcripcion = entrada.textoPegado?.trim() ?? ""
        if (!idDeVideo(entrada.url.trim())) {
          contexto.addIssue({ code: "custom", path: ["url"], message: "No reconozco ese enlace de YouTube." })
        } else if (transcripcion === "") {
          contexto.addIssue({ code: "custom", path: ["textoPegado"], message: "Falta la transcripción del video." })
        } else if (lineasDeTranscripcionDeYoutube(transcripcion).lineas.length < 2) {
          contexto.addIssue({ code: "custom", path: ["textoPegado"], message: SIN_MARCAS_DE_TIEMPO })
        }
      }
```

with, at module level:

```ts
import { lineasDeTranscripcionDeYoutube } from "@/lib/ingesta/limpiar-transcripcion-youtube"

const SIN_MARCAS_DE_TIEMPO =
  "Copia la transcripción con las marcas de tiempo (0:00) para que cada idea quede con su minuto y su orador."
```

In `textoQueSeGuarda`, replace the comment `// An empty transcript is none: a YouTube link without one goes to Gemini (5c).` with `// An empty transcript is none (the schema already refused it for YouTube).`

In `lib/dominio/biblioteca/youtube.ts`:

```ts
// Issue #166: Trigger cannot reach YouTube, so a video enters only from its pasted transcript with clocks.
export const PASOS_DE_YOUTUBE =
  "Abre el video, toca «…más» y luego «Mostrar transcripción». Cópiala con las marcas de tiempo (0:00) y pégala aquí."
```

Check that the form shows the issue at `path: ["textoPegado"]` under the transcript box: grep `textoPegado` in `app/(app)/biblioteca/subir/formulario-de-subida.tsx` for how field errors are mapped; if the transcript box only reads errors for `texto`, map `textoPegado` to the transcript `Campo` there too (same pattern as the post's box).

- [ ] **Step 4: Run the subir tests, the youtube domain tests and the upload form tests**

Run: `pnpm exec vitest run tests/unit/biblioteca-subir.test.ts tests/unit/biblioteca-youtube.test.ts tests/unit/biblioteca-pagina-subir.test.tsx`
Expected: PASS. If a form test pastes a YouTube transcript without clocks, give it `0:00` clocks; if one asserts the old `PASOS_DE_YOUTUBE`, update it to the new text.

- [ ] **Step 5: Commit**

```bash
pnpm exec biome check --write lib/dominio/biblioteca/subir.ts lib/dominio/biblioteca/youtube.ts tests/unit/biblioteca-subir.test.ts
git add lib/dominio/biblioteca/subir.ts lib/dominio/biblioteca/youtube.ts tests/unit/biblioteca-subir.test.ts <any form file or test touched>
git commit -m "Require a YouTube transcript with clocks and a video id on upload (#166)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Read a video's description with the YouTube Data API

**Files:**
- Modify: `lib/proveedores/youtube.ts` (replace `leerVideo`, `VideoDeYoutube`, `Respuesta`, `segundosDeDuracion`, `DURACION`, `MOTIVO_NO_PUBLICO`, `MOTIVO_EN_VIVO`, `MOTIVO_ENLACE_NO_RECONOCIDO`; keep `URL_VIDEOS`, `ESPERA_MS`, `sinLlave`, `razonDelError`, `RAZONES_PASAJERAS`)
- Test: `tests/unit/proveedor-youtube.test.ts` (rewrite)

- [ ] **Step 1: Rewrite the test file**

```ts
// @vitest-environment node
import { HttpResponse, http } from "msw"
import { describe, expect, it } from "vitest"
import { FallaDeConfiguracion } from "@/lib/dominio/falla"
import { leerDescripcion } from "@/lib/proveedores/youtube"
import { servidor } from "../msw"

const URL_VIDEOS = "https://www.googleapis.com/youtube/v3/videos"
const ID = "z2TSHNK8fY8"
const LLAVE = "llave-youtube-de-prueba"

function respondiendo(estado: number, cuerpo: unknown) {
  const pedidos: Request[] = []
  servidor.use(
    http.get(URL_VIDEOS, ({ request }) => {
      pedidos.push(request)
      return HttpResponse.json(cuerpo, { status: estado })
    }),
  )
  return pedidos
}

describe("leerDescripcion", () => {
  it("returns title, channel and description, asking only for the snippet with the key in a header", async () => {
    const pedidos = respondiendo(200, {
      items: [{ id: ID, snippet: { title: "Panel", channelTitle: "Stanford", description: "Moderadora: Ana Pérez" } }],
    })
    expect(await leerDescripcion({ llave: LLAVE }, ID)).toEqual({
      titulo: "Panel",
      canal: "Stanford",
      descripcion: "Moderadora: Ana Pérez",
    })
    const url = new URL(pedidos[0]?.url ?? "")
    expect(url.searchParams.get("part")).toBe("snippet")
    expect(url.searchParams.get("id")).toBe(ID)
    expect(url.searchParams.has("key")).toBe(false)
    expect(pedidos[0]?.headers.get("x-goog-api-key")).toBe(LLAVE)
  })

  it("returns null for a video the API does not return (private or deleted)", async () => {
    respondiendo(200, { items: [] })
    expect(await leerDescripcion({ llave: LLAVE }, ID)).toBeNull()
  })

  it("throws a configuration failure for a refused key, without the key in the message", async () => {
    respondiendo(400, { error: { errors: [{ reason: "keyInvalid" }], message: `bad ${LLAVE}` } })
    const error = await leerDescripcion({ llave: LLAVE }, ID).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(FallaDeConfiguracion)
    expect(String((error as Error).message)).not.toContain(LLAVE)
  })

  it("throws a plain error (retried) for quota and server failures", async () => {
    respondiendo(403, { error: { errors: [{ reason: "quotaExceeded" }] } })
    const cuota = await leerDescripcion({ llave: LLAVE }, ID).catch((e: unknown) => e)
    expect(cuota).toBeInstanceOf(Error)
    expect(cuota).not.toBeInstanceOf(FallaDeConfiguracion)
    respondiendo(503, {})
    const caida = await leerDescripcion({ llave: LLAVE }, ID).catch((e: unknown) => e)
    expect(caida).not.toBeInstanceOf(FallaDeConfiguracion)
  })
})
```

- [ ] **Step 2: Run to see it fail**

Run: `pnpm exec vitest run tests/unit/proveedor-youtube.test.ts`
Expected: FAIL, `leerDescripcion` is not exported.

- [ ] **Step 3: Implement** (keep the fetch and error code of `leerVideo`, changing only what it asks and returns)

```ts
export type DescripcionDeVideo = { titulo: string; canal: string; descripcion: string }

const Respuesta = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      snippet: z.object({
        title: z.string(),
        channelTitle: z.string().optional(),
        description: z.string().optional(),
      }),
    }),
  ),
})

/**
 * Issue #166: the title, channel and description a video was published with, where the speakers' names are spelled
 * right. Null for a video the API does not return (private, deleted). `FallaDeConfiguracion` for a refused key; a plain
 * Error (retried) for quota, 429, 5xx or a dropped connection.
 */
export async function leerDescripcion(deps: { llave: string }, id: string): Promise<DescripcionDeVideo | null> {
  const url = new URL(URL_VIDEOS)
  url.searchParams.set("part", "snippet")
  url.searchParams.set("id", id)
  // ... the same fetch / !respuesta.ok / json / safeParse block as leerVideo had, unchanged ...
  const video = leido.data.items.find((item) => item.id === id)
  if (!video) return null
  return {
    titulo: video.snippet.title,
    canal: video.snippet.channelTitle ?? "",
    descripcion: video.snippet.description ?? "",
  }
}
```

Copy the fetch, error and parse block from `leerVideo` literally (lines 72-104 today); delete `leerVideo` and the Gemini-only names listed above. `procesar.ts` still imports `leerVideo` and `MOTIVO_ENLACE_NO_RECONOCIDO`: leave that broken import for Task 6, which rewrites the caller (type check runs at Task 6's end).

- [ ] **Step 4: Run**

Run: `pnpm exec vitest run tests/unit/proveedor-youtube.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
pnpm exec biome check --write lib/proveedores/youtube.ts tests/unit/proveedor-youtube.test.ts
git add lib/proveedores/youtube.ts tests/unit/proveedor-youtube.test.ts
git commit -m "Read a YouTube video's description with the Data API (#166)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Voices named from the description, without degrees

**Files:**
- Modify: `lib/proveedores/anthropic/voces.ts`
- Test: `tests/unit/anthropic-voces.test.ts`

- [ ] **Step 1: Write the failing tests** (append; uses the file's `respondiendo`, `cliente`, `voz` helpers)

```ts
describe("proponerVoces with the video description (#166)", () => {
  const partes = [
    voz(0, 20, "Hablante 1", "Welcome to the panel. Our first speaker studies depression."),
    voz(20, 60, "Hablante 2", "Thank you. Today I will talk about depression and language models."),
  ]
  const DESCRIPCION = "Título: Panel\nCanal: Stanford\nDescripción:\nSpeakers: H. Andrew Schwartz, PhD (Stony Brook)"

  it("sends the description to Claude and keeps a name it holds as sure, without degrees", async () => {
    const cuerpos = respondiendo([
      { etiqueta: "Hablante 1", rol: "moderador", nombre: null, frase: null, frase_segundo: null, certeza: "baja", autor_existente: null },
      {
        etiqueta: "Hablante 2",
        rol: "expositor",
        nombre: "H. Andrew Schwartz, PhD",
        frase: null,
        frase_segundo: null,
        certeza: "alta",
        autor_existente: null,
      },
    ])
    const r = await proponerVoces({
      cliente: cliente(),
      partes,
      evento: null,
      autorDelMaterial: null,
      autores: [],
      descripcion: DESCRIPCION,
    })
    expect(cuerpos[0]?.messages[0]?.content).toContain("descripcionDelVideo")
    expect(cuerpos[0]?.messages[0]?.content).toContain("Stony Brook")
    expect(r.voces[1]).toMatchObject({ nombre: "H. Andrew Schwartz", certeza: "alta" })
    expect(r.avisos).toEqual([])
  })

  it("does not send the field without a description, and lowers a sure name nobody said or wrote", async () => {
    const cuerpos = respondiendo([
      { etiqueta: "Hablante 1", rol: "moderador", nombre: null, frase: null, frase_segundo: null, certeza: "baja", autor_existente: null },
      { etiqueta: "Hablante 2", rol: "expositor", nombre: "Ana Pérez", frase: null, frase_segundo: null, certeza: "alta", autor_existente: null },
    ])
    const r = await proponerVoces({ cliente: cliente(), partes, evento: null, autorDelMaterial: null, autores: [] })
    expect(cuerpos[0]?.messages[0]?.content).not.toContain("descripcionDelVideo")
    expect(r.voces[1]?.certeza).toBe("media")
  })
})

describe("sinTitulos", () => {
  it.each([
    ["Laura Roberts, MD, MA", "Laura Roberts"],
    ["Kilian M. Pohl, PhD", "Kilian M. Pohl"],
    ["Dr. Carolyn Rodriguez", "Carolyn Rodriguez"],
    ["Dra. Ana Pérez", "Ana Pérez"],
    ["Prof. Russ B. Altman", "Russ B. Altman"],
    ["Jane P. Kim", "Jane P. Kim"],
  ])("%s → %s", (entrada, salida) => {
    expect(sinTitulos(entrada)).toBe(salida)
  })
})
```

Import `sinTitulos` from `@/lib/proveedores/anthropic/voces`.

- [ ] **Step 2: Run to see them fail**

Run: `pnpm exec vitest run tests/unit/anthropic-voces.test.ts`
Expected: FAIL (`descripcion` unknown, `sinTitulos` not exported).

- [ ] **Step 3: Implement** in `lib/proveedores/anthropic/voces.ts`:

1. Guide: replace the last rule line `- Responde con una entrada por cada etiqueta que recibiste, ni más ni menos.` with:

```
- Si recibes "descripcionDelVideo" (título, canal y descripción que publicó quien subió el video), úsala para saber quiénes participan y con qué tema o rol. Cuando una voz calce con una persona de la descripción por lo que dice (su tema, su cargo, su institución) o por cómo la presentan, nómbrala con el nombre escrito exactamente como en la descripción, aunque la transcripción lo deforme. Con certeza "alta" solo si la persona está en la descripción y lo que dice esa voz o su presentación calza claramente con ella; si dudas entre dos personas, "media".
- Escribe el nombre sin títulos ni grados (sin «Dr.», «Dra.», «Prof.», «PhD», «MD», «MA»), conservando la inicial del segundo nombre.
- Responde con una entrada por cada etiqueta que recibiste, ni más ni menos.
```

2. `pedidoDeVoces` input gains `descripcion?: string | null`, and `datos` gains `...(entrada.descripcion ? { descripcionDelVideo: entrada.descripcion } : {}),` after `enPantallaSinVoz`.

3. `proponerVoces` input gains `/** Issue #166: title, channel and description of a YouTube video, where names are spelled right. */ descripcion?: string | null`.

4. The name: `const nombre = respuesta.nombre === null ? null : sinTitulos(sinRaya(respuesta.nombre)) || null`.

5. In the sure-name check: `const pruebas = [frase ?? "", inicio, enVideo, entrada.descripcion ?? "", ...hablantes.flatMap((h) => h.presentaciones.map((p) => p.texto))]`.

6. Export:

```ts
const TITULOS_DELANTE = /^(?:dra?|prof(?:a|esora?)?)\.?\s+/i
// Degrees and post-nominals as the symposium descriptions write them; only after a comma, so a surname is never cut.
const GRADO = /,\s*(?:ph\.?\s?d|m\.?\s?d|m\.?\s?a|m\.?\s?s|m\.?\s?p\.?\s?h|m\.?\s?b\.?\s?a|j\.?\s?d|psy\.?\s?d|lcsw|rn|faap|facp)\.?\s*$/i

/** Issue #166: a name as an author is named, without «Dr.» before or «, PhD» after; middle initials stay. */
export function sinTitulos(nombre: string): string {
  let limpio = nombre.trim().replace(TITULOS_DELANTE, "")
  for (let antes = ""; antes !== limpio; ) {
    antes = limpio
    limpio = limpio.replace(GRADO, "").trim()
  }
  return limpio
}
```

- [ ] **Step 4: Run**

Run: `pnpm exec vitest run tests/unit/anthropic-voces.test.ts`
Expected: PASS, including the existing tests.

- [ ] **Step 5: Commit**

```bash
pnpm exec biome check --write lib/proveedores/anthropic/voces.ts tests/unit/anthropic-voces.test.ts
git add lib/proveedores/anthropic/voces.ts tests/unit/anthropic-voces.test.ts
git commit -m "Name voices from the video description, without degrees (#166)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Origin «descripcion» for a voice's name

**Files:**
- Create: `supabase/migrations/20261214000200_voces_origen_descripcion.sql`
- Modify: `lib/dominio/biblioteca/voces.ts` (`OrigenDelNombre`, `origenDelNombre`), `lib/datos/biblioteca.ts:224-225`, `lib/atribucion/tareas.ts:55`, `app/(app)/biblioteca/materiales/[id]/voces-del-material.tsx:161-163`
- Test: `tests/unit/biblioteca-voces.test.ts`, `tests/unit/biblioteca-voces-del-material.test.tsx`, `tests/integration/procesar-voces.test.ts` (or the integration file that already writes `origen_del_nombre` through `guardar_voces`: `grep -ln origen_del_nombre tests/integration`)

- [ ] **Step 1: Failing unit tests**

In `tests/unit/biblioteca-voces.test.ts`, `describe("origenDelNombre")`:

```ts
  it("is «descripcion» when, without a phrase, the name is written in the video description (#166)", () => {
    const voz = asignada({ nombrePropuesto: "H. Andrew Schwartz", nombreDeClaude: true, frase: null })
    expect(origenDelNombre(voz, [], "Speakers: H. Andrew Schwartz, PhD")).toBe("descripcion")
    expect(origenDelNombre(voz, [], "Speakers: Shannon Wiltsey Stirman")).toBeNull()
    expect(origenDelNombre(voz, [])).toBeNull()
  })

  it("prefers «dicho» over the description", () => {
    const voz = asignada({ nombrePropuesto: "Ana Pérez", nombreDeClaude: true, frase: "I am Ana." })
    expect(origenDelNombre(voz, [], "Ana Pérez")).toBe("dicho")
  })
```

In `tests/unit/biblioteca-voces-del-material.test.tsx`:

```ts
  it("says a name was taken from the video description (#166)", () => {
    const leida = { ...ANA, frase: null, segundo: null, origenDelNombre: "descripcion" as const, primerSegundo: 30 }
    render(<VocesDelMaterial voces={[leida]} autores={AUTORES} video="https://youtu.be/z2TSHNK8fY8" />)
    expect(within(fila("Ana Pérez")).getByText("Nombre tomado de la descripción del video")).toBeInTheDocument()
    expect(within(fila("Ana Pérez")).queryByRole("link")).toBeNull()
  })
```

- [ ] **Step 2: Run to see them fail**

Run: `pnpm exec vitest run tests/unit/biblioteca-voces.test.ts tests/unit/biblioteca-voces-del-material.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement**

`lib/dominio/biblioteca/voces.ts`:

```ts
export type OrigenDelNombre = "dicho" | "pantalla" | "descripcion"

/**
 * Where a voice's proposed name came from: «dicho» when it comes with the phrase that introduced the voice (5c),
 * «pantalla» when Gemini read it on screen (5c), «descripcion» when it is written in the video's description
 * (#166); null for a placeholder or any other name.
 */
export function origenDelNombre(
  voz: Pick<VozAsignada, "etiqueta" | "nombrePropuesto" | "nombreDeClaude" | "frase">,
  pistas: readonly PistaDeHablante[],
  descripcion: string | null = null,
): OrigenDelNombre | null {
  if (!voz.nombreDeClaude) return null
  if (voz.frase !== null) return "dicho"
  const leido = pistas.some(
    (p) =>
      p.nombre !== null &&
      (p.etiqueta === null || p.etiqueta === voz.etiqueta) &&
      mismaPersona(p.nombre, voz.nombrePropuesto),
  )
  if (leido) return "pantalla"
  return descripcion !== null && mismaPersona(descripcion, voz.nombrePropuesto) ? "descripcion" : null
}
```

`lib/datos/biblioteca.ts`: `origen === "dicho" || origen === "pantalla" || origen === "descripcion"` and the comment `// The column's check allows only these three.`

`lib/atribucion/tareas.ts:55`: `origenDelNombre: z.enum(["dicho", "pantalla", "descripcion"]).nullable(),`

`voces-del-material.tsx`, after the `pantalla` block:

```tsx
      {voz.origenDelNombre === "descripcion" && voz.nombre === voz.nombrePropuesto ? (
        <p className="text-meta text-apagado">Nombre tomado de la descripción del video</p>
      ) : null}
```

Migration (first confirm the constraint's name locally: `psql "$(supabase status -o env | grep DB_URL | cut -d= -f2- | tr -d '\"')" -c "select conname from pg_constraint where conrelid = 'public.voces'::regclass and contype = 'c'"`; expected `voces_origen_del_nombre_check`):

```sql
-- Issue #166: a voice's name can come from the YouTube video's description. Written only by guardar_voces.
alter table public.voces drop constraint voces_origen_del_nombre_check;
alter table public.voces
  add constraint voces_origen_del_nombre_check
  check (origen_del_nombre in ('dicho', 'pantalla', 'descripcion'));
```

Apply locally: `supabase migration up`.

- [ ] **Step 4: DB test**: in the integration file that saves voices with `origen_del_nombre` through `guardar_voces`, add a case saving one voice with `origen_del_nombre: "descripcion"` and reading it back (copy the existing «pantalla» case and change the value).

Run: `pnpm exec vitest run tests/unit/biblioteca-voces.test.ts tests/unit/biblioteca-voces-del-material.test.tsx` then `pnpm test:db <that integration file>`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
pnpm exec biome check --write lib/dominio/biblioteca/voces.ts lib/datos/biblioteca.ts lib/atribucion/tareas.ts "app/(app)/biblioteca/materiales/[id]/voces-del-material.tsx" tests/unit/biblioteca-voces.test.ts tests/unit/biblioteca-voces-del-material.test.tsx
git add supabase/migrations/20261214000200_voces_origen_descripcion.sql lib/dominio/biblioteca/voces.ts lib/datos/biblioteca.ts lib/atribucion/tareas.ts "app/(app)/biblioteca/materiales/[id]/voces-del-material.tsx" tests/unit/biblioteca-voces.test.ts tests/unit/biblioteca-voces-del-material.test.tsx <integration file>
git commit -m "Record and show a voice name taken from the video description (#166)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Check line 1 of `voces-del-material.tsx` is still `"use client";` if it was before.

---

### Task 6: Process a YouTube link from its transcript, turns and description

**Files:**
- Modify: `lib/ingesta/procesar.ts`, `lib/ingesta/afirmar.ts:351-357`, `lib/ingesta/voces.ts` (`proponerVocesDelMaterial`, `vocesDelMaterial`)
- Create: `tests/integration/youtube-comun.ts`, `tests/integration/procesar-youtube.test.ts`

- [ ] **Step 1: The shared fake** `tests/integration/youtube-comun.ts`:

```ts
import { HttpResponse, http } from "msw"
import { servidor } from "../msw"

/** Fake of YouTube's Data API shared by the #166 and 5e tests. */
export const URL_VIDEOS = "https://www.googleapis.com/youtube/v3/videos"
export const ID = "z2TSHNK8fY8"
export const ENLACE = `https://youtu.be/${ID}`
export const LLAVE_YOUTUBE = { llaveYoutube: () => "llave-youtube-de-prueba" }

export function simularDescripcion(
  respuesta: { estado?: number; cuerpo?: unknown } = {},
): { n: number } {
  const llamadas = { n: 0 }
  servidor.use(
    http.get(URL_VIDEOS, () => {
      llamadas.n += 1
      return HttpResponse.json(
        respuesta.cuerpo ?? {
          items: [
            {
              id: ID,
              snippet: {
                title: "Deseo en la pareja",
                channelTitle: "Congreso de Sexología",
                description: "Modera: Ana Pérez. Expone: Marlynn Wei, MD (psiquiatra).",
              },
            },
          ],
        },
        { status: respuesta.estado ?? 200 },
      )
    }),
  )
  return llamadas
}

/** A pasted transcript in the desktop format, two speakers, 4 lines. */
export const TRANSCRIPCION = [
  "0:000 segundosBienvenidos al panel.",
  "0:1515 segundosLe damos la palabra a Marlynn.",
  "0:3030 segundosGracias. El deseo cambia con los años.",
  "0:4545 segundosY eso no es un problema.",
].join("\n")
```

In `tests/integration/atribucion-tareas.test.ts`, change `import { ENLACE, ID } from "./gemini-comun"` to `"./youtube-comun"`.

- [ ] **Step 2: The failing tests** `tests/integration/procesar-youtube.test.ts`:

```ts
import { afterAll, afterEach, describe, expect, it } from "vitest"
import { procesarMaterial } from "@/lib/ingesta/procesar"
import { pool } from "./db"
import { almacenEnMemoria, crearMaterial, deps, gastos, limpiar, simularClaude } from "./procesar-comun"
import { ENLACE, LLAVE_YOUTUBE, simularDescripcion, TRANSCRIPCION } from "./youtube-comun"

afterEach(limpiar)
afterAll(() => pool.end())

const TURNOS = [
  { linea: 0, etiqueta: "Hablante 1" },
  { linea: 2, etiqueta: "Hablante 2" },
]
const VOCES = [
  { etiqueta: "Hablante 1", rol: "moderador", nombre: "Ana Pérez", frase: null, frase_segundo: null, certeza: "alta", autor_existente: null },
  { etiqueta: "Hablante 2", rol: "expositor", nombre: "Marlynn Wei, MD", frase: null, frase_segundo: null, certeza: "alta", autor_existente: null },
]

async function voces(id: string) {
  const { rows } = await pool.query<{ etiqueta: string; nombre: string | null; estado: string; origen_del_nombre: string | null }>(
    `select v.etiqueta, a.nombre, v.estado, v.origen_del_nombre
       from public.voces v left join public.autores a on a.id = v.autor_id
      where v.material_id = $1 order by v.etiqueta`,
    [id],
  )
  return rows
}

describe("YouTube link from its pasted transcript (#166)", () => {
  it("splits turns, names the voices from the description and keeps the title", async () => {
    const almacen = almacenEnMemoria()
    const youtube = simularDescripcion()
    const claude = simularClaude({ turnos: TURNOS, voces: VOCES })
    const id = await crearMaterial(almacen, { tipo: "link", origen_url: ENLACE, texto_pegado: TRANSCRIPCION })

    expect(await procesarMaterial(await deps(almacen, LLAVE_YOUTUBE), id)).toEqual({ resultado: "listo" })

    expect(youtube.n).toBe(1)
    expect(claude.turnos).toHaveLength(1)
    expect(claude.voces[0]).toContain("Marlynn Wei, MD (psiquiatra)")
    expect(await voces(id)).toEqual([
      { etiqueta: "Hablante 1", nombre: "Ana Pérez", estado: "confirmada", origen_del_nombre: "descripcion" },
      { etiqueta: "Hablante 2", nombre: "Marlynn Wei", estado: "confirmada", origen_del_nombre: "descripcion" },
    ])
    const { rows } = await pool.query<{ titulo: string }>("select titulo from public.materiales where id = $1", [id])
    expect(rows[0]?.titulo).toBe("Deseo en la pareja")
    expect((await gastos(id)).map((g) => g.paso)).toEqual(expect.arrayContaining(["turnos", "voces"]))
  })

  it("goes on without the description when the key is refused, naming only from speech", async () => {
    const almacen = almacenEnMemoria()
    simularDescripcion({ estado: 400, cuerpo: { error: { errors: [{ reason: "keyInvalid" }] } } })
    const claude = simularClaude({ turnos: TURNOS })
    const id = await crearMaterial(almacen, { tipo: "link", origen_url: ENLACE, texto_pegado: TRANSCRIPCION })

    expect(await procesarMaterial(await deps(almacen, LLAVE_YOUTUBE), id)).toEqual({ resultado: "listo" })
    expect(claude.voces[0]).not.toContain("descripcionDelVideo")
  })

  it("goes on without the description when there is no key", async () => {
    const almacen = almacenEnMemoria()
    const youtube = simularDescripcion()
    simularClaude({ turnos: TURNOS })
    const id = await crearMaterial(almacen, { tipo: "link", origen_url: ENLACE, texto_pegado: TRANSCRIPCION })

    expect(await procesarMaterial(await deps(almacen), id)).toEqual({ resultado: "listo" })
    expect(youtube.n).toBe(0)
  })

  it("stops a YouTube link without a transcript before paying anything", async () => {
    const almacen = almacenEnMemoria()
    const claude = simularClaude()
    const id = await crearMaterial(almacen, { tipo: "link", origen_url: ENLACE })

    expect(await procesarMaterial(await deps(almacen, LLAVE_YOUTUBE), id)).toEqual({
      resultado: "fallido",
      motivo: "Este video llegó sin transcripción. Bórralo y súbelo de nuevo pegando la transcripción.",
    })
    expect(claude.total).toBe(0)
    expect(await gastos(id)).toEqual([])
  })

  it("does not ask YouTube again on a retry: the description is kept with the extraction", async () => {
    const almacen = almacenEnMemoria()
    const youtube = simularDescripcion()
    simularClaude({ turnos: TURNOS, voces: VOCES, afirmacionesFallanDesde: 1 })
    const id = await crearMaterial(almacen, { tipo: "link", origen_url: ENLACE, texto_pegado: TRANSCRIPCION })
    await procesarMaterial(await deps(almacen, LLAVE_YOUTUBE), id).catch(() => undefined)
    simularClaude({ turnos: TURNOS, voces: VOCES })
    await pool.query("update public.materiales set corrida_id = null where id = $1", [id])
    expect(await procesarMaterial(await deps(almacen, LLAVE_YOUTUBE), id)).toEqual({ resultado: "listo" })
    expect(youtube.n).toBe(1)
  })
})
```

If `crearMaterial` requires `fuente`/`titulo` or the «fallido» result shape differs, check `tests/integration/procesar-material.test.ts` for how a `MaterialNoProcesable` result is asserted and match it. For the retry test, mirror how `procesar-material.test.ts` re-runs a material after a failed claim extraction (it may need `estado = 'procesando'` reset instead of `corrida_id`).

- [ ] **Step 3: Run to see them fail**

Run: `pnpm test:db tests/integration/procesar-youtube.test.ts`
Expected: FAIL (Gemini path still there; no turns, no description).

- [ ] **Step 4: Implement**

`lib/ingesta/voces.ts`: `proponerVocesDelMaterial(ctx, partes, pistas = [], descripcion: string | null = null)`; add `...(descripcion ? [descripcion] : [])` to the fingerprint array after the pistas entry; pass `descripcion` to `proponerVoces`; `origenDelNombre(voz, pistas, descripcion)`. `vocesDelMaterial(ctx, partes, pistas = [], descripcion: string | null = null)` passes it on.

`lib/ingesta/afirmar.ts`: `afirmarMaterial(ctx, partes, pistas = [], descripcion: string | null = null)` → `vocesDelMaterial(ctx, partes, pistas, descripcion)`.

`lib/ingesta/procesar.ts`:

```ts
const Extraccion = z.object({
  idioma: z.string().optional(),
  titulo: z.string().nullable(),
  partes: z.array(Parte),
  /** Change 5c: what Gemini said about each speaker, for the voices step (staging extractions only). */
  pistas: z.array(PistaDeHablante).optional(),
  /** Issue #166: title, channel and description of a YouTube video, for the voices step. */
  descripcion: z.string().optional(),
})

export const MOTIVO_SIN_TRANSCRIPCION =
  "Este video llegó sin transcripción. Bórralo y súbelo de nuevo pegando la transcripción."
/** A description longer than this is cut: the names come first in every description seen. */
const MAXIMO_CARACTERES_DE_DESCRIPCION = 6_000

function textoDeDescripcion(video: DescripcionDeVideo): string {
  return `Título: ${video.titulo}\nCanal: ${video.canal}\nDescripción:\n${video.descripcion}`.slice(
    0,
    MAXIMO_CARACTERES_DE_DESCRIPCION,
  )
}

/**
 * Issue #166: the description is a help, never a gate. A missing or refused key, or a video the API does not return,
 * goes on without it (the names then come only from speech); a transient failure is thrown and the run retries.
 */
async function descripcionDelVideo(ctx: Contexto, enlace: string): Promise<DescripcionDeVideo | null> {
  const id = idDeVideo(enlace)
  const llave = ctx.deps.llaveYoutube?.()
  if (!id || !llave) {
    console.warn(`Material ${ctx.material.id}: sin descripción de YouTube (${id ? "falta YOUTUBE_API_KEY" : "sin id"}).`)
    return null
  }
  try {
    return await leerDescripcion({ llave }, id)
  } catch (error) {
    if (!(error instanceof FallaDeConfiguracion)) throw error
    console.warn(`Material ${ctx.material.id}: YouTube rechazó la llave, sigo sin descripción. ${error.message}`)
    return null
  }
}

/** Issue #166: a YouTube video from its pasted transcript: lines, the description, paid turns, stanzas with speaker. */
async function extraerDeYoutube(ctx: Contexto, enlace: string): Promise<Limite | Extraccion> {
  const texto = ctx.material.texto_pegado
  if (!texto) throw new MaterialNoProcesable(MOTIVO_SIN_TRANSCRIPCION)
  const { inicio, lineas } = lineasDeTranscripcionDeYoutube(texto)
  if (lineas.length === 0) {
    // Only a material uploaded before #166 can lack clocks: today's single part, without turns or voices.
    const partes = partesDeTranscripcionDeYoutube(texto)
    if (partes.length === 0) throw new SinTexto()
    return { titulo: null, partes }
  }
  const video = await descripcionDelVideo(ctx, enlace)
  const turnos = await turnosDelMaterial(ctx, lineas)
  if (turnos.limite) return LIMITE
  const hablantes = turnos.partes.map((p) =>
    "hablante" in p.ubicacion && typeof p.ubicacion.hablante === "string" ? p.ubicacion.hablante : null,
  )
  const sinMinuto: Parte[] = inicio === "" ? [] : [{ texto: inicio, ubicacion: { pagina: null } }]
  return {
    titulo: video?.titulo.trim() || null,
    partes: [...sinMinuto, ...estrofasDeLineas(lineas, hablantes)],
    ...(video ? { descripcion: textoDeDescripcion(video) } : {}),
  }
}
```

In `extraerLink`, the YouTube branch becomes `if (esAnfitrionDe(ANFITRIONES_DE_YOUTUBE, anfitrion)) return extraerDeYoutube(ctx, material.origen_url)` (comment: `// Third-party video: never downloaded; only its pasted transcript (#166).`).

In `afirmacionesDe`: `afirmarMaterial(ctx, original.partes, original.pistas, original.descripcion ?? null)`.

Imports: add `leerDescripcion, type DescripcionDeVideo` from `@/lib/proveedores/youtube`; `lineasDeTranscripcionDeYoutube, estrofasDeLineas` next to `partesDeTranscripcionDeYoutube`; `turnosDelMaterial` from `@/lib/atribucion/turnos`; `idDeVideo` from `@/lib/dominio/biblioteca/youtube` (if not already). Remove `extraerConGemini`, `estimarAntesDeGemini`, `exigirLlave` (if now unused), `CARACTERES_POR_SEGUNDO`, `SEGUNDOS_POR_PARTE_SUPUESTA`, `HABLANTES_SUPUESTOS`, `SEGUNDOS_MAXIMOS_DE_VIDEO`, `MOTIVO_VIDEO_LARGO`, and the imports of `transcribirConGemini`, `estimarGemini`, `RechazoDeVideoDeGemini`, `leerVideo`, `MOTIVO_ENLACE_NO_RECONOCIDO`. In `procesarMaterial`, delete the `if (error instanceof RechazoDeVideoDeGemini) { ... aWav("Gemini rechazó un video", ...) }` block. In `DepsProcesar`, delete `llaveGemini` and its doc; `llaveYoutube` gets `/** Issue #166: env YOUTUBE_API_KEY, read only to name the speakers of a YouTube video. */`. In `lib/produccion/deps-reales.ts`, delete `llaveGemini: () => process.env.GEMINI_API_KEY || undefined,` (keep line ~221, the pause check).

- [ ] **Step 5: Run**

Run: `pnpm test:db tests/integration/procesar-youtube.test.ts`
Expected: PASS. Then `pnpm type` (the Gemini files still import removed names: fix in Task 7 if errors are only there; anything else must be green).

- [ ] **Step 6: Commit**

```bash
pnpm exec biome check --write lib/ingesta/procesar.ts lib/ingesta/afirmar.ts lib/ingesta/voces.ts lib/produccion/deps-reales.ts tests/integration/youtube-comun.ts tests/integration/procesar-youtube.test.ts tests/integration/atribucion-tareas.test.ts
git add lib/ingesta/procesar.ts lib/ingesta/afirmar.ts lib/ingesta/voces.ts lib/produccion/deps-reales.ts tests/integration/youtube-comun.ts tests/integration/procesar-youtube.test.ts tests/integration/atribucion-tareas.test.ts
git commit -m "Process a YouTube link from its transcript with turns and the description (#166)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Remove the Gemini transcription

**Files:**
- Delete: `lib/ingesta/gemini.ts`, `lib/ingesta/gemini-tramos.ts`, `tests/unit/gemini-tramos.test.ts`, `tests/integration/procesar-gemini.test.ts`, `tests/integration/gemini-comun.ts`
- Modify: `lib/proveedores/gemini.ts` (keep only `probarGemini` and what it needs), `lib/produccion/reintentos.ts:4,22-27`, `tests/unit/reintentos.test.ts:10,94-106`, `tests/unit/proveedor-gemini.test.ts` (keep only `probarGemini` tests)

- [ ] **Step 1: Delete and trim**

```bash
git rm lib/ingesta/gemini.ts lib/ingesta/gemini-tramos.ts tests/unit/gemini-tramos.test.ts tests/integration/procesar-gemini.test.ts tests/integration/gemini-comun.ts
```

In `lib/proveedores/gemini.ts`, delete everything except `probarGemini` and the constants and helpers it uses (read it: keep `MODELO_GEMINI` and the request helper `probarGemini` calls; delete prices, estimates, `transcribirVentana`, `pedidoDeVentana`, the error classes, `MOTIVO_*`). Update its header comment: `// Gemini is no longer used to transcribe (#166); this check stays for the dormant «google» provider of spend and pauses.`

In `lib/produccion/reintentos.ts`: remove the import and `|| error instanceof RespuestaInservibleDeGemini`; reword the doc to drop the Gemini clause. In `tests/unit/reintentos.test.ts`, delete the import and the `describe("decisionSinRepetirCobro with Gemini (5c)")` block. In `tests/unit/proveedor-gemini.test.ts`, delete every test but those of `probarGemini`.

- [ ] **Step 2: Find leftovers**

Run: `grep -rn "gemini-tramos\|ingesta/gemini\"\|transcribirConGemini\|estimarAntesDeGemini\|llaveGemini\|RechazoDeVideoDeGemini\|RespuestaInservibleDeGemini\|SinRespuestaDeGemini\|estimarGemini\|leerVideo\b" lib app trigger tests scripts`
Expected: no output. Fix each hit (tests of pausas/presupuesto that only name the «google» provider stay).

- [ ] **Step 3: Type and the touched tests**

Run: `pnpm type && pnpm exec vitest run tests/unit/reintentos.test.ts tests/unit/proveedor-gemini.test.ts tests/unit/chequeos.test.ts`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
pnpm exec biome check --write lib/proveedores/gemini.ts lib/produccion/reintentos.ts tests/unit/reintentos.test.ts tests/unit/proveedor-gemini.test.ts
git add lib/proveedores/gemini.ts lib/produccion/reintentos.ts tests/unit/reintentos.test.ts tests/unit/proveedor-gemini.test.ts
git commit -m "Remove the Gemini transcription of YouTube videos (#166)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Whole-suite check and docs

- [ ] **Step 1:** `pnpm type` → green. `pnpm exec biome check .` → no errors.
- [ ] **Step 2:** `pnpm test:run` (unit), run alone; check its exit code is 0 before anything else. Fix value tests that assert 5c copy or a YouTube transcript without clocks (give them `0:00` clocks).
- [ ] **Step 3:** `pnpm test:db` one file at a time for every integration file that creates a `link` to YouTube or touches voices: `grep -ln "youtu\|voces" tests/integration/*.test.ts`, then `pnpm test:db <file>` for each. A pasted YouTube transcript with clocks now runs the turns step: tests that count Claude calls or `gastos` rows may need the extra `turnos` entry.
- [ ] **Step 4:** Grep own output: `git diff origin/main --stat` then `git diff origin/main | grep -n "—"` → no output; every `.tsx` touched that had `"use client";` on line 1 still has it.
- [ ] **Step 5:** `docs/TRASPASO.md`: in the ingestion section, replace the 5c YouTube-via-Gemini lines with the #166 flow (transcript with clocks required; Data API description; 5e turns at ingestion; voices named from the description; origin «descripcion»; «google» provider dormant, `GEMINI_API_KEY` removable after the provider cleanup). Commit `Document the #166 YouTube flow in TRASPASO`.

---

### Task 9: Real-data check in staging (before prod)

Throwaway branch only (`exp/sonda-voces`), never merged.

- [ ] **Step 1: Pasted transcripts in the desktop format.** Script `scripts/sonda/pegado-desde-subtitulos.ts` (on the throwaway branch): for each of the 6 ids, read `lib/atribucion/subtitulos/<id>.json` with `subtitulosDe` and write lines `${M}:${SS}${segundos} segundos${texto}` (minutes not padded, seconds padded to 2, the duration in seconds glued as YouTube does: `0:1212 segundos…`). Check the output parses: `lineasDeTranscripcionDeYoutube(texto).lineas.length` equals the caption lines.
- [ ] **Step 2:** Merge `fix/youtube-transcripcion-166` into the throwaway branch, `supabase db push` to staging (temporary `project-ref` swap to `omvvgywjyuoqjjfpbpsy`, then restore `mvfytttfxmzzjajecsch`), deploy Trigger staging.
- [ ] **Step 3:** Create the 6 materials in staging (as Coni's staging user, through SQL on staging with the transcripts from Step 1, `tipo = 'link'`, the YouTube `origen_url`, `rol = 'referente'`) and trigger `procesar-material` for each.
- [ ] **Step 4: Score.** For each material, read its stored extraction (`materiales/<id>/partes-original.json`) and its `voces` with authors; for each of the 189 truth seconds (`trigger/sonda/verdad.json`), take the stanza that covers it and the author of its voice. Pass: at least 185/189 right, no confirmed voice with a wrong person, no degree in any name. Report the cost per video.
- [ ] **Step 5:** Delete the 6 staging materials, redeploy Trigger staging from `fix/youtube-transcripcion-166` (or `main` after merge), remove the throwaway worktree and branch.

---

## Rollout (each prod step with Federico's OK)

1. PR from `fix/youtube-transcripcion-166`, CI green, review, issue #166 on the board.
2. `supabase db push --dry-run` against prod shows only `20261214000200_voces_origen_descripcion.sql`; then push.
3. Merge (re-check CI and `mergeStateStatus` right before).
4. Trigger prod deploy from a clean worktree of `origin/main`.
5. Move #166 to Listo; note in memory.
