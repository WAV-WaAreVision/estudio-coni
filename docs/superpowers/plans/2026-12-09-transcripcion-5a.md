# Change 5a: transcription with speakers and minutes, implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every voice stretch of a transcription carries its end and its speaker, pasted YouTube transcripts keep their minutes, and the transcription price is Coni's setting (US$ 0.22/h).

**Architecture:** Extend the existing data shapes instead of adding tables: `SegmentoTranscrito` and the voice `Ubicacion` gain optional `hasta` and `hablante`; claims keep reading their location through `ubicacionDeCita`. The price is a new `ajustes` column edited through the existing `guardarAjuste` path and read by `transcribirAudio` before reserving.

**Tech Stack:** Next.js 16 App Router, TypeScript strict, Zod, Supabase (Postgres + RLS), Trigger.dev v4, Vitest (`pnpm test:run`, `pnpm test:db`), Playwright + axe, msw.

Spec: `docs/superpowers/specs/2026-12-09-transcripcion-5a-design.md`.

**Rules for every task:** test first and see it fail; one commit per task; stage files explicitly (never `git add -A`); commit footer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; only `pnpm biome check --write` (never `--unsafe`); no em or en dashes in code, copy or comments; never `supabase db reset`; run `pnpm test:db` files one at a time.

---

## File map

| File | Change |
|---|---|
| `lib/proveedores/elevenlabs.ts` | `diarize=true`; read `end`, `speaker_id`; segments `{ segundo, hasta, hablante, texto }` split on speaker change; `estimarCostoTranscripcion(segundos, usdPorHora)`; delete `USD_POR_HORA_TRANSCRIPCION` |
| `lib/ingesta/partes.ts` | Voice location `{ segundo, hasta?, hablante?, pista: "voz" }`, screen location unchanged |
| `lib/ingesta/procesar.ts` | `Voz` schema with optional `hasta`/`hablante`; `aPartesDeVoz` carries them; price read from `ajustes`; pasted YouTube via the new parser |
| `lib/ingesta/tramos.ts` | `ubicacionDeCita` takes `hasta` from the piece where the quote ends |
| `lib/ingesta/limpiar-transcripcion-youtube.ts` | New `partesDeTranscripcionDeYoutube` |
| `supabase/migrations/20261209000100_precio_de_transcripcion.sql` | `ajustes.usd_por_hora_transcripcion` |
| `lib/supabase/database.types.ts` | Regenerated (`pnpm db:types`) |
| `lib/acciones/ajustes.ts` | Field `transcripcion` |
| `lib/presupuesto/leer.ts` | `PresupuestoDelMes.usdPorHoraTranscripcion` |
| `app/(app)/ajustes/presupuesto/precio-de-transcripcion.tsx` | New field component |
| `app/(app)/ajustes/presupuesto/page.tsx` | Renders it |
| `docs/TRASPASO.md` | 5a section |

---

### Task 1: Scribe with speakers

**Files:**
- Modify: `lib/proveedores/elevenlabs.ts` (schema `RespuestaScribe` ~line 215, `SegmentoTranscrito` ~238, `agruparEnSegmentos` ~265, `transcribir` ~287)
- Test: `tests/unit/elevenlabs.test.ts` (describe block around line 390)

- [ ] **Step 1: Write the failing tests.** In the `transcribir` describe block, change the helper and add tests:

```ts
const palabra = (text: string, start: number, speaker_id?: string) => ({
  text,
  start,
  end: start + 0.4,
  type: "word",
  ...(speaker_id ? { speaker_id } : {}),
})

it("asks Scribe to separate speakers", async () => {
  const { capturas } = capturandoFormulario(() => respuestaScribe("spa", [palabra("Hola.", 1.5)]))
  await transcribir({ clave: CLAVE, audio: AUDIO_ENTRADA, tipo: "audio/mpeg" })
  expect(capturas[0]?.form.get("diarize")).toBe("true")
})

it("closes a segment when the speaker changes and keeps end and speaker", async () => {
  capturandoFormulario(() =>
    respuestaScribe("spa", [
      palabra("Gracias", 0, "speaker_0"),
      palabra("María", 0.5, "speaker_0"),
      palabra("Hola", 1.2, "speaker_1"),
      palabra("a todos.", 1.7, "speaker_1"),
    ]),
  )
  const { segmentos } = await transcribir({ clave: CLAVE, audio: AUDIO_ENTRADA, tipo: "audio/mpeg" })
  expect(segmentos).toEqual([
    { segundo: 0, hasta: 0.9, hablante: "speaker_0", texto: "Gracias María" },
    { segundo: 1.2, hasta: 2.1, hablante: "speaker_1", texto: "Hola a todos." },
  ])
})

it("leaves the speaker empty when Scribe sends none", async () => {
  capturandoFormulario(() => respuestaScribe("spa", [palabra("Hola.", 0)]))
  const { segmentos } = await transcribir({ clave: CLAVE, audio: AUDIO_ENTRADA, tipo: "audio/mpeg" })
  expect(segmentos).toEqual([{ segundo: 0, hasta: 0.4, hablante: null, texto: "Hola." }])
})

it("uses the start as the end of a word without an end", async () => {
  capturandoFormulario(() => respuestaScribe("spa", [{ text: "Hola.", start: 3, type: "word" }]))
  const { segmentos } = await transcribir({ clave: CLAVE, audio: AUDIO_ENTRADA, tipo: "audio/mpeg" })
  expect(segmentos[0]?.hasta).toBe(3)
})
```

Update the existing `toEqual` expectations in this block (around lines 455 and 485) to the new shape: each segment adds `hasta` (end of its last word, `start + 0.4` with the helper) and `hablante: null`. Example for the first one:

```ts
expect(resultado.segmentos).toEqual([
  { segundo: 1, hasta: 2.9, hablante: null, texto: "Hola a todos." },
  { segundo: 4, hasta: 4.9, hablante: null, texto: "Segunda frase?" },
  { segundo: 6, hasta: 6.4, hablante: null, texto: "Tercera" },
])
```

Compute each `hasta` from the words that test builds (last word's `start + 0.4`); do not guess.

- [ ] **Step 2: Run and see them fail.** `pnpm vitest run tests/unit/elevenlabs.test.ts` → the new tests fail (`diarize` null, no `hasta`/`hablante`).

- [ ] **Step 3: Implement.**

```ts
const RespuestaScribe = z.object({
  language_code: z.string().min(1),
  words: z.array(
    z.object({
      text: z.string(),
      start: z.number().optional(),
      end: z.number().optional(),
      type: z.string(),
      speaker_id: z.string().optional(),
    }),
  ),
})

export interface SegmentoTranscrito {
  segundo: number
  /** End of the segment's last word. */
  hasta: number
  /** Scribe's raw label (speaker_0...), or null when it sent none. */
  hablante: string | null
  texto: string
}

interface PalabraDicha {
  text: string
  start: number
  end: number
  hablante: string | null
}

function agruparEnSegmentos(palabras: PalabraDicha[]): SegmentoTranscrito[] {
  const segmentos: SegmentoTranscrito[] = []
  let actuales: PalabraDicha[] = []
  const cerrar = () => {
    const primera = actuales[0]
    const ultima = actuales.at(-1)
    if (primera && ultima)
      segmentos.push({
        segundo: primera.start,
        hasta: ultima.end,
        hablante: primera.hablante,
        texto: actuales.map((p) => p.text).join(" "),
      })
    actuales = []
  }
  for (const palabra of palabras) {
    const primera = actuales[0]
    // A segment never mixes two voices (change 5a): a new speaker closes it like a sentence end.
    if (primera && (palabra.start - primera.start >= SEGMENTO_MAXIMO_SEGUNDOS || palabra.hablante !== primera.hablante))
      cerrar()
    actuales.push(palabra)
    if (finDeOracion(palabra.text)) cerrar()
  }
  cerrar()
  return segmentos
}
```

In `transcribir`: `formulario.append("diarize", "true")` after the timestamps line, and

```ts
const palabras = leido.data.words.flatMap((w) =>
  w.type === "word" && w.start !== undefined
    ? [{ text: w.text, start: w.start, end: w.end ?? w.start, hablante: w.speaker_id ?? null }]
    : [],
)
```

- [ ] **Step 4: Run.** `pnpm vitest run tests/unit/elevenlabs.test.ts` → all pass. `pnpm type` will fail in `procesar.ts` only if it relies on the old type; if so, leave it for Task 2 (do not commit a type error: if `pnpm type` fails, do Task 2 Step 3 first and commit both together).

- [ ] **Step 5: Commit.** `git add lib/proveedores/elevenlabs.ts tests/unit/elevenlabs.test.ts` → `Separate speakers in Scribe transcriptions (5a)`.

---

### Task 2: Voice location with end and speaker; old transcriptions stay readable

**Files:**
- Modify: `lib/ingesta/partes.ts`, `lib/ingesta/procesar.ts` (`Voz` ~line 117, `aPartesDeVoz` ~215)
- Test: `tests/unit/partes.test.ts` (create), `tests/integration/procesar-medios.test.ts` (one case)

- [ ] **Step 1: Failing unit test** `tests/unit/partes.test.ts`:

```ts
import { describe, expect, it } from "vitest"
import { Ubicacion } from "@/lib/ingesta/partes"

describe("Ubicacion", () => {
  it("accepts a voice stretch with end and speaker", () => {
    expect(Ubicacion.parse({ segundo: 4, hasta: 9.5, hablante: "speaker_1", pista: "voz" })).toEqual({
      segundo: 4,
      hasta: 9.5,
      hablante: "speaker_1",
      pista: "voz",
    })
  })

  it("still accepts a voice stretch stored before 5a", () => {
    expect(Ubicacion.parse({ segundo: 4, pista: "voz" })).toEqual({ segundo: 4, pista: "voz" })
  })

  it("keeps the screen track without speaker", () => {
    expect(Ubicacion.safeParse({ segundo: 4, hablante: "speaker_1", pista: "pantalla" }).success).toBe(false)
  })
})
```

- [ ] **Step 2: Run** `pnpm vitest run tests/unit/partes.test.ts` → first and third fail.

- [ ] **Step 3: Implement** `lib/ingesta/partes.ts`:

```ts
export const Ubicacion = z.union([
  z.object({ pagina: z.number().nullable() }).strict(),
  z
    .object({
      segundo: z.number(),
      // Change 5a: end and speaker of the stretch; absent on material processed before it.
      hasta: z.number().optional(),
      hablante: z.string().nullable().optional(),
      pista: z.literal("voz"),
    })
    .strict(),
  z.object({ segundo: z.number(), pista: z.literal("pantalla") }).strict(),
  z.object({ imagen: z.number() }).strict(),
])
```

In `procesar.ts`:

```ts
const Voz = z.object({
  idioma: z.string(),
  // `hasta` and `hablante` are absent in transcriptions stored before change 5a: read them as they are, never pay again.
  segmentos: z.array(
    z.object({
      segundo: z.number(),
      hasta: z.number().optional(),
      hablante: z.string().nullable().optional(),
      texto: z.string(),
    }),
  ),
})

const aPartesDeVoz = (voz: Voz | null): Parte[] =>
  (voz?.segmentos ?? [])
    .filter((s) => s.texto.trim() !== "")
    .map((s) => ({
      texto: s.texto,
      ubicacion: {
        segundo: s.segundo,
        ...(s.hasta === undefined ? {} : { hasta: s.hasta }),
        ...(s.hablante === undefined ? {} : { hablante: s.hablante }),
        pista: "voz" as const,
      },
    }))
```

Fix any `pnpm type` errors this union split causes in `lib/ingesta/texto-material.ts`, `lib/dominio/biblioteca/ficha.ts` (they only read `segundo`/`pista`; a narrowing change at most). Do not change what they render.

- [ ] **Step 4: Integration check** in `tests/integration/procesar-medios.test.ts`: add a case where the transcription checkpoint in the fake R2 is a pre-5a `Voz` (`{ idioma: "es", segmentos: [{ segundo: 0, texto: "Hola." }] }`) and assert the material processes with zero new `elevenlabs` gastos rows and the claim's `ubicacion` is `{ segundo: 0, pista: "voz" }`. Follow the existing checkpoint-reuse test in that file for setup (search `pagadoAntes` or `transcripcion` there). Run it alone: `pnpm test:db tests/integration/procesar-medios.test.ts`.

- [ ] **Step 5: Run** `pnpm vitest run tests/unit/partes.test.ts tests/unit/elevenlabs.test.ts tests/unit/tramos.test.ts` and `pnpm type` → green.

- [ ] **Step 6: Commit** `lib/ingesta/partes.ts lib/ingesta/procesar.ts tests/unit/partes.test.ts tests/integration/procesar-medios.test.ts` (+ any narrowing file) → `Carry end and speaker in voice locations (5a)`.

---

### Task 3: A claim's location ends where its quote ends

**Files:**
- Modify: `lib/ingesta/tramos.ts` (`ubicacionDeCita` ~line 97)
- Test: `tests/unit/tramos.test.ts`

- [ ] **Step 1: Failing tests:**

```ts
describe("ubicacionDeCita with voice stretches", () => {
  const voz = (segundo: number, hasta: number, hablante: string) =>
    ({ segundo, hasta, hablante, pista: "voz" }) as const
  const [tramo] = aTramos([
    { texto: "La ansiedad no es un defecto.", ubicacion: voz(10, 14, "speaker_1") },
    { texto: "Es una alarma que se puede calibrar.", ubicacion: voz(14.2, 19, "speaker_1") },
    { texto: "Gracias, Andrés.", ubicacion: voz(19.5, 21, "speaker_0") },
  ])

  it("takes the start of the first piece and the end of the piece where the quote ends", () => {
    expect(ubicacionDeCita(tramo!, "defecto. Es una alarma")).toEqual(voz(10, 19, "speaker_1"))
  })

  it("keeps the starting speaker when the quote crosses into another voice", () => {
    expect(ubicacionDeCita(tramo!, "calibrar. Gracias")).toEqual(voz(14.2, 21, "speaker_1"))
  })

  it("leaves a location without end as it is", () => {
    const [sinFin] = aTramos([{ texto: "Hola a todos.", ubicacion: { segundo: 3, pista: "voz" } }])
    expect(ubicacionDeCita(sinFin!, "Hola")).toEqual({ segundo: 3, pista: "voz" })
  })
})
```

Check `posicionTalCual` in `tramos.ts` for how it matches across the `SEPARADOR_DE_PARTES` (blank line): if a quote spanning two pieces is matched only with whitespace normalised, keep the quotes above as written; if it needs the exact separator, adjust the quotes to the form it accepts and say so in the commit message.

- [ ] **Step 2: Run** `pnpm vitest run tests/unit/tramos.test.ts` → first two fail.

- [ ] **Step 3: Implement:**

```ts
/**
 * The location of the piece where the quote starts; the chunk's first location when the quote is not in it. A voice
 * stretch also takes the end of the piece where the quote ends (change 5a), keeping the speaker it starts with.
 */
export function ubicacionDeCita(tramo: Tramo, cita: string): Ubicacion {
  const posicion = posicionTalCual(tramo.texto, cita)
  if (!posicion) return tramo.ubicacion
  const enPosicion = (n: number) => tramo.piezas.find((p) => n >= p.desde && n < p.hasta)
  const inicio = enPosicion(posicion.desde)?.ubicacion ?? tramo.ubicacion
  const fin = enPosicion(Math.max(posicion.desde, posicion.hasta - 1))?.ubicacion
  if (!("pista" in inicio) || inicio.pista !== "voz") return inicio
  if (!fin || !("pista" in fin) || fin.pista !== "voz" || fin.hasta === undefined) return inicio
  return { ...inicio, hasta: Math.max(fin.hasta, inicio.hasta ?? fin.hasta) }
}
```

Confirm `posicionTalCual` returns `{ desde, hasta }`; if it returns another shape, use its end offset.

- [ ] **Step 4: Run** `pnpm vitest run tests/unit/tramos.test.ts` → pass.

- [ ] **Step 5: Commit** → `End a claim's voice location where its quote ends (5a)`.

---

### Task 4: Pasted YouTube transcript keeps its minutes

**Files:**
- Modify: `lib/ingesta/limpiar-transcripcion-youtube.ts`, `lib/ingesta/procesar.ts` (`extraerLink` ~line 317)
- Test: `tests/unit/limpiar-transcripcion-youtube.test.ts`, `tests/integration/procesar-material.test.ts` (one case)

- [ ] **Step 1: Failing tests:**

```ts
describe("partesDeTranscripcionDeYoutube", () => {
  it("opens a part at every clock and ends it at the next one", () => {
    const texto = "0:00\nBuenas tardes a todos.\n0:12\nHoy hablamos de ansiedad.\n1:02:05\nCerramos."
    expect(partesDeTranscripcionDeYoutube(texto)).toEqual([
      { texto: "Buenas tardes a todos.", ubicacion: { segundo: 0, hasta: 12, pista: "voz" } },
      { texto: "Hoy hablamos de ansiedad.", ubicacion: { segundo: 12, hasta: 3725, pista: "voz" } },
      { texto: "Cerramos.", ubicacion: { segundo: 3725, pista: "voz" } },
    ])
  })

  it("reads the clock glued to its spoken duration", () => {
    const texto = "0:000 segundosHola.\n0:055 segundosSeguimos."
    expect(partesDeTranscripcionDeYoutube(texto).map((p) => p.ubicacion)).toEqual([
      { segundo: 0, hasta: 5, pista: "voz" },
      { segundo: 5, pista: "voz" },
    ])
  })

  it("drops cards and sound labels like the cleaner", () => {
    const texto = "0:00\n[Música] Hola.\nTítulo\nDescripción\nOtra línea\n...más\n0:10\nChao."
    expect(partesDeTranscripcionDeYoutube(texto).map((p) => p.texto)).toEqual(["Hola.", "Chao."])
  })

  it("does not set an end when the next clock goes back", () => {
    const partes = partesDeTranscripcionDeYoutube("0:30\nA.\n0:10\nB.")
    expect(partes[0]?.ubicacion).toEqual({ segundo: 30, pista: "voz" })
  })

  it("returns today's single text when there is no clock", () => {
    expect(partesDeTranscripcionDeYoutube("Sin marcas de tiempo.")).toEqual([
      { texto: "Sin marcas de tiempo.", ubicacion: { pagina: null } },
    ])
  })
})
```

Verify the exact glued format against the existing `limpiarTranscripcionDeYoutube` tests in the same file (e.g. `0:000 segundos` means clock `0:00` + `0 segundos`; `0:055 segundos` is `0:05` + `5 segundos`) and write the cases with the real forms they use.

- [ ] **Step 2: Run** → fail (function missing).

- [ ] **Step 3: Implement** in `limpiar-transcripcion-youtube.ts`, reusing `sinTarjetas`, `ETIQUETA_DE_SONIDO` and the clock regexes:

```ts
const RELOJ_AL_INICIO = new RegExp(`^(\\d+(?::\\d{2}){1,2})(?:${DURACION})?`, "i")

function aSegundos(reloj: string): number {
  return reloj.split(":").reduce((total, parte) => total * 60 + Number(parte), 0)
}

const limpio = (texto: string) => texto.replace(ETIQUETA_DE_SONIDO, " ").replace(/\s+/g, " ").trim()

/**
 * The parts of a transcript copied from YouTube's "Mostrar transcripción", one per clock, so every claim keeps its
 * minute (change 5a). Without any clock it is the cleaned text as one part, exactly as before.
 */
export function partesDeTranscripcionDeYoutube(texto: string): Parte[] {
  const tramos: { segundo: number; lineas: string[] }[] = []
  for (const linea of sinTarjetas(texto.split(/\r?\n/))) {
    const recortada = linea.trim()
    const reloj = RELOJ_AL_INICIO.exec(recortada)
    if (reloj?.[1]) {
      tramos.push({ segundo: aSegundos(reloj[1]), lineas: [recortada.slice(reloj[0].length)] })
      continue
    }
    tramos.at(-1)?.lineas.push(recortada)
  }
  if (tramos.length === 0) {
    const todo = limpiarTranscripcionDeYoutube(texto)
    return todo === "" ? [] : [{ texto: todo, ubicacion: { pagina: null } }]
  }
  return tramos.flatMap((t, i) => {
    const dicho = limpio(t.lineas.join(" "))
    if (dicho === "") return []
    const siguiente = tramos[i + 1]?.segundo
    const hasta = siguiente !== undefined && siguiente > t.segundo ? { hasta: siguiente } : {}
    return [{ texto: dicho, ubicacion: { segundo: t.segundo, ...hasta, pista: "voz" as const } }]
  })
}
```

Text written before the first clock (rare) is dropped by this loop; if the existing cleaner tests show leading text before a clock, push it as a `{ pagina: null }` part first instead, and add a test for it.

In `procesar.ts` `extraerLink`, YouTube branch:

```ts
if (material.texto_pegado) return { titulo: null, partes: partesDeTranscripcionDeYoutube(material.texto_pegado) }
```

Keep the `limpiarTranscripcionDeYoutube` import only if still used elsewhere (`grep -rn limpiarTranscripcionDeYoutube lib app`).

- [ ] **Step 4: Integration** in `tests/integration/procesar-material.test.ts`: a YouTube material with pasted `0:00\nLa ansiedad es una alarma.\n0:15\nSe calibra.` processes and its claims' `ubicacion` have `pista: "voz"` and `segundo` 0 or 15 (Claude mocked as in the file's other cases). Run alone.

- [ ] **Step 5: Run** unit file + `pnpm type`; commit → `Keep the minutes of a pasted YouTube transcript (5a)`.

---

### Task 5: Price column and Coni's setting

**Files:**
- Create: `supabase/migrations/20261209000100_precio_de_transcripcion.sql`
- Modify: `lib/supabase/database.types.ts` (regenerated), `lib/acciones/ajustes.ts`
- Test: `tests/integration/acciones-ajustes.test.ts`, `tests/integration/ajustes.test.ts`

- [ ] **Step 1: Failing integration tests** (`acciones-ajustes.test.ts`, following its `guardarAjuste` cases):

```ts
it("saves the transcription price for Coni and returns the previous one", async () => {
  const r = await guardarAjuste(depsDeConi(), { campo: "transcripcion", valor: 0.25 })
  expect(r).toEqual({ ok: true, valor: { anterior: { campo: "transcripcion", valor: 0.22 } } })
  expect(await leerColumna("usd_por_hora_transcripcion")).toBe(0.25)
})

it.each([0, 5.01, -1])("rejects a transcription price of %s", async (valor) => {
  const r = await guardarAjuste(depsDeConi(), { campo: "transcripcion", valor })
  expect(r.ok).toBe(false)
})
```

Use the file's real helper names for Coni's deps and for reading the row; match the `Resultado` shape the other cases assert. In `ajustes.test.ts` (schema test) add: the column defaults to 0.22, and an update to 0 as Coni fails with check violation `23514`; an update as a non-Coni user changes no row.

- [ ] **Step 2: Run alone** `pnpm test:db tests/integration/acciones-ajustes.test.ts` → fail.

- [ ] **Step 3: Migration:**

```sql
-- Change 5a: the transcription price is Coni's setting (ElevenLabs Scribe, US$ per audio hour).
alter table public.ajustes
  add column usd_por_hora_transcripcion numeric(6, 2) not null default 0.22,
  add constraint precio_de_transcripcion_valido check (usd_por_hora_transcripcion > 0 and usd_por_hora_transcripcion <= 5);
```

Apply locally with `supabase migration up` (never `db reset`), then `pnpm db:types`.

`lib/acciones/ajustes.ts`:
- `CambioDeAjuste`: `z.object({ campo: z.literal("transcripcion"), valor: z.number().min(0.01).max(5).multipleOf(0.01) })`
- `COLUMNAS.transcripcion = "usd_por_hora_transcripcion"`
- `valorActual`: `case "transcripcion": return { campo, valor: Number(fila.usd_por_hora_transcripcion) }`
- If the schema rejects, the existing `ERROR_DE_CAMBIO` applies; for this field use the message «El precio tiene que estar entre US$ 0,01 y US$ 5 por hora.» (add a `Falla` before the generic one when `entrada.campo === "transcripcion"`).

- [ ] **Step 4: Run** both integration files alone, `pnpm test:run tests/unit` for any exhaustive switch over `campo` that now needs the new case (`pnpm type` lists them). Commit migration, types, `ajustes.ts`, tests → `Make the transcription price Coni's setting (5a)`.

---

### Task 6: The estimate reads the price

**Files:**
- Modify: `lib/proveedores/elevenlabs.ts` (`estimarCostoTranscripcion`), `lib/ingesta/procesar.ts` (`transcribirAudio` ~line 197)
- Test: `tests/unit/elevenlabs.test.ts`, `tests/integration/procesar-estimado.test.ts`

- [ ] **Step 1: Failing tests.** Unit: `expect(estimarCostoTranscripcion(3 * 3600, 0.22)).toBeCloseTo(0.66)`. Integration (`procesar-estimado.test.ts`, following its audio case): with the default row, a 3-hour audio (ffprobe faked as the file does) reserves `estimado_usd = 0.66` for `proveedor = 'elevenlabs'`, `paso = 'transcripcion'`; after setting the column to 0.40 it reserves 1.2.

- [ ] **Step 2: Run** → fail.

- [ ] **Step 3: Implement.** Delete `USD_POR_HORA_TRANSCRIPCION`.

```ts
/** Estimated cost in US$ of transcribing `segundos` of audio at Coni's price per hour (ajustes, change 5a). */
export function estimarCostoTranscripcion(segundos: number, usdPorHora: number): number {
  return (segundos / 3600) * usdPorHora
}
```

In `procesar.ts`:

```ts
async function precioDeTranscripcion(db: Db): Promise<number> {
  const { data, error } = await db.from("ajustes").select("usd_por_hora_transcripcion").maybeSingle()
  if (error) throw falloDeBase("No pude leer el precio de transcripción", error)
  if (!data) throw new Error("ajustes_faltantes")
  return Number(data.usd_por_hora_transcripcion)
}
```

and in `transcribirAudio`, after the `conAudio` check:
`const costo = redondear(estimarCostoTranscripcion(info.duracion, await precioDeTranscripcion(deps.db)))`. Use the file's existing error helper names (`falloDeBase` or equivalent) and the `ajustes_faltantes` convention already used by spending code (grep it).

- [ ] **Step 4: Run** unit + `pnpm test:db tests/integration/procesar-estimado.test.ts` alone + `pnpm type`. Commit → `Estimate transcription at Coni's price (5a)`.

---

### Task 7: The price field in Ajustes › Presupuesto

**Files:**
- Modify: `lib/presupuesto/leer.ts` (add `usdPorHoraTranscripcion` to what `leerPresupuestoDelMes` returns, read from the same `ajustes` select), `app/(app)/ajustes/presupuesto/page.tsx`
- Create: `app/(app)/ajustes/presupuesto/precio-de-transcripcion.tsx`
- Test: `tests/unit/precio-de-transcripcion.test.tsx`, `tests/e2e/presupuesto.spec.ts`

Keep it out of `PantallaDePresupuesto`'s queue machinery: a small self-contained field below it, same look as the cap field (read `pantalla-de-presupuesto.tsx` for the input, label and «Deshacer» toast components it uses and reuse them, do not restyle).

- [ ] **Step 1: Failing unit test** (Testing Library, like `pantalla-de-presupuesto.test.tsx`):

```tsx
it("saves a new transcription price and offers to undo it", async () => {
  const guardar = vi.fn().mockResolvedValue({ ok: true, valor: { anterior: { campo: "transcripcion", valor: 0.22 } } })
  render(<PrecioDeTranscripcion inicial={0.22} guardar={guardar} />)
  const campo = screen.getByLabelText("Transcribir audio, US$ por hora")
  await userEvent.clear(campo)
  await userEvent.type(campo, "0,25")
  await userEvent.tab()
  expect(guardar).toHaveBeenCalledWith({ campo: "transcripcion", valor: 0.25 })
})

it("shows the server's message when the price is refused", async () => {
  const guardar = vi.fn().mockResolvedValue({ ok: false, error: "El precio tiene que estar entre US$ 0,01 y US$ 5 por hora." })
  render(<PrecioDeTranscripcion inicial={0.22} guardar={guardar} />)
  const campo = screen.getByLabelText("Transcribir audio, US$ por hora")
  await userEvent.clear(campo)
  await userEvent.type(campo, "9")
  await userEvent.tab()
  expect(await screen.findByText("El precio tiene que estar entre US$ 0,01 y US$ 5 por hora.")).toBeVisible()
  expect(campo).toHaveValue("0,22")
})
```

Match the `Resultado` error field name the app really uses (`lib/acciones/resultado.ts`) and the decimal-comma parsing helper the cap field uses (grep `parsearDolares` or similar in `pantalla-de-presupuesto.tsx`).

- [ ] **Step 2: Run** → fail.

- [ ] **Step 3: Implement** the component (client, `"use client"` on line 1): label «Transcribir audio, US$ por hora», value shown with comma decimals, saves on blur/Enter through `guardar`, «Deshacer» like the cap, error shown inline and value restored, help line «Es el precio de ElevenLabs. Cámbialo solo si ellos lo cambian.» (`text-meta text-apagado`). Page: `<PrecioDeTranscripcion inicial={presupuesto.usdPorHoraTranscripcion} guardar={guardarAjusteAccion} />` in a `mt-8` block after `PantallaDePresupuesto`, under a small heading «Precios de servicios».

- [ ] **Step 4: E2E** in `tests/e2e/presupuesto.spec.ts`: as Coni, change to 0,25, reload, it shows 0,25; set it back to 0,22 at the end; axe clean; phone and desktop projects (the file's existing pattern). Run only this spec: `pnpm test:e2e tests/e2e/presupuesto.spec.ts` (never two Playwright suites at once).

- [ ] **Step 5:** `pnpm test:run`, `pnpm type`, `pnpm lint`, `pnpm build`; grep line 1 of the new component is `"use client";`. Commit → `Let Coni edit the transcription price in Ajustes (5a)`.

---

### Task 8: Handover notes

**Files:** `docs/TRASPASO.md`

- [ ] Add a «Cambio 5a (transcripción con hablantes)» section: voice locations carry `hasta`/`hablante` (raw `speaker_N`, mapped to people in 5b); segments split on speaker change; pasted YouTube keeps minutes via `partesDeTranscripcionDeYoutube`; price in `ajustes.usd_por_hora_transcripcion` (Coni edits it in Ajustes › Presupuesto); stored pre-5a transcriptions are read as they are; reprocessing an existing pasted YouTube material re-pays its Claude extraction because its chunks change (5e does it on purpose). Commit → `Docs: TRASPASO for change 5a`.

---

## Final verification (before the PR)

`pnpm test:run`; `pnpm type`; `pnpm lint`; `pnpm build`; `pnpm test:db` once, sequentially (rerun any isolated failure alone before calling it flaky); `pnpm test:e2e tests/e2e/presupuesto.spec.ts`; `supabase db push --dry-run` lists only `20261209000100_precio_de_transcripcion.sql`.
