# Change 5a: transcription with speakers and minutes (design)

Issue: #20 (change 5, «Separar la fuente o evento de quién dijo cada cosa»). Change 5 is split in five parts; this is
the first. Source: `docs/pedido-coni-2026-10-31/pedido-original.md` (change 5, points 2, 8B and 10), decisions B3/B4 in
`decisiones.md`, test notes in `docs/superpowers/notas/prueba-diarizacion-2026-11-09.md`.

| Part | Scope |
|---|---|
| **5a (this)** | Speaker and end time on every voice stretch; pasted YouTube transcripts keep their minutes; transcription price as Coni's setting (US$ 0.22/h). |
| 5b | `fuentes` per material, `voces` with role, author and author state per claim; Claude proposes names, Coni confirms. |
| 5c | Gemini for public YouTube links (20-min overlapping chunks, coverage check); fallback to pasting with Claude proposing voice changes. |
| 5d | Author card with aliases and merge suggestions; «Escuchar» at gate 1; new «Fuente:» line formats keeping signed hashes. |
| 5e | Reprocess the 6 symposium materials, with a report of what changes (may go with change 7). |

## Decisions (Federico, 2026-12-09)

- Gemini enters with the safeguards of the test (5c); transcription is priced at **US$ 0.22 per audio hour**.
- The price is **Coni's setting**, editable in Ajustes › Presupuesto (WAV does not enter Conidolly, so a price change
  needs no deploy).
- Speakers are **always** separated (`diarize=true`); no «¿hablan varias personas?» question at upload. A person split in
  two voices is merged in 5b.

## Evidence (2026-12-09)

`scribe_v1` (used in the 2026-11-09 test) was removed on 2026-07-09; the app uses `scribe_v2`. Re-run on the same
90-min panel with `scribe_v2`, `diarize=true`, `timestamps_granularity=word`: 3 of 3 speakers without hints, chapters
100 / 97 / 100 / 99 % on the right voice, panel 51 / 27 / 22 % with 30 turns, every word has `start`, `end` and
`speaker_id`, no gap over 30 s, 63 s for 90 min. Names are not returned (speaker_0..2); the moderator's introduction
names everyone, so Claude can propose them in 5b («Marlene» for «Marlynn»: Coni must be able to correct).

## Today

- `lib/proveedores/elevenlabs.ts` `transcribir` asks Scribe for word timestamps without diarization, keeps only
  `{ text, start }` and groups words into `SegmentoTranscrito { segundo, texto }` (sentence end or 30 s).
- `lib/ingesta/procesar.ts` stores the transcription in R2 (`claves(id).transcripcion`, schema `Voz`) and turns each
  segment into a `Parte` with `ubicacion { segundo, pista: "voz" }`.
- `lib/ingesta/tramos.ts` packs parts into chunks; `ubicacionDeCita` gives each claim the location of the piece where
  its quote starts. `afirmaciones.ubicacion` is `jsonb`.
- `limpiarTranscripcionDeYoutube` deletes every timestamp from a pasted transcript: the whole video is one flowing text.
- `USD_POR_HORA_TRANSCRIPCION = 0.4` is a constant; `estimarCostoTranscripcion` is used once, in `transcribirAudio`.

## Design

### 1. Transcription with speakers (`lib/proveedores/elevenlabs.ts`)

- Send `diarize=true`. Read `end` and `speaker_id` per word (both optional in the schema; a word without `end` uses its
  `start`).
- `SegmentoTranscrito` becomes `{ segundo, hasta, hablante, texto }`: `hasta` is the `end` of its last word, `hablante`
  the raw label (`speaker_0`…) or `null` when Scribe sends none.
- A segment closes at a sentence end, at 30 s, **or when the speaker changes**, so a segment never mixes two people.

### 2. Stored transcriptions stay readable (`lib/ingesta/procesar.ts`)

The `Voz` schema adds `hasta` and `hablante` as optional (`.optional()`, absent read as `undefined`). A transcription
paid before 5a is read as it is and never paid again; its parts simply carry no end and no speaker.

### 3. Location with end and speaker (`lib/ingesta/partes.ts`, `tramos.ts`)

- The voice location becomes `{ segundo, hasta?, hablante?, pista: "voz" }` (still `.strict()`; the screen variant
  `pista: "pantalla"` is unchanged).
- `ubicacionDeCita` returns the start piece's `segundo` and `hablante` and the `hasta` of the piece where the quote
  **ends**, so a quote crossing two segments of the same voice spans both. When the start and end pieces have different
  speakers the start piece's speaker wins (the quote is attributed to whoever begins it; 5b lets Coni correct).
- The text sent to Claude does not change: no extraction fingerprint moves, nothing is paid again. Showing speaker
  labels to Claude is a 5b decision.

### 4. Pasted YouTube transcript keeps its minutes (`lib/ingesta/limpiar-transcripcion-youtube.ts`)

- New `partesDeTranscripcionDeYoutube(texto): Parte[]`. A clock is a line that is only M:SS or H:MM:SS, or one glued
  to its spoken duration («0:000 segundos»); a clock lower than the last one read opens nothing: it is dropped and its
  line's words stay in the open stanza.
  Subtitle lines are grouped into stanzas like Scribe's segments (`finDeOracion`, shared in `lib/dominio/oraciones.ts`):
  a stanza closes at a sentence end, or before a clock 30 s or more after its first one. A stanza's `segundo` is its
  first clock and its `hasta` the next stanza's first clock; the last stanza has no `hasta`. So a sentence split over
  several subtitle lines stays in one part and a quote crossing those lines is found. Cards, sound labels and blank
  lines are removed as today. Text before the first clock is a part without location. No speaker.
- A pasted text that leaves no part (only clocks, cards or sound labels) fails with «No encontré texto en el archivo.»,
  as before 5a.
- When the text has no clock at all, it returns one part with today's cleaned text and no location, exactly as today.
- `procesar.ts` uses it for pasted YouTube text instead of `limpiarTranscripcionDeYoutube` + `extraerTexto`.

### 5. Transcription price as Coni's setting

- Migration: `ajustes.usd_por_hora_transcripcion numeric not null default 0.22 check (> 0 and <= 5)`. It is the
  existing settings row, so RLS and the event log already cover it.
- `guardarAjuste` (`lib/acciones/ajustes.ts`) gains the field `transcripcion` (number, 0.01 to 5, two decimals) mapped to
  the column; same Coni-only path as `tope`.
- `estimarCostoTranscripcion(segundos, usdPorHora)` takes the price; `transcribirAudio` reads it from `ajustes` before
  reserving. The constant is deleted. A missing settings row fails like every other spend (`ajustes_faltantes`).
- Ajustes › Presupuesto has a section «Precios de servicios» under the cap and the limit, with a text field labelled
  «Transcribir audio, US$ por hora» showing the price with a decimal comma («0,22»). It reads «0,25», «0.25», «,25»
  and «.25»; it saves on leaving the field or on Enter, offers «Deshacer» in the toast like the rest of Ajustes, and on
  a refusal shows the server's message under the field (marked `aria-invalid`) and puts back the stored price. A help
  line says «Es el precio de ElevenLabs. Cámbialo solo si ellos lo cambian.»

## Errors and edge cases

- Scribe answers without `speaker_id` (diarization off on their side): segments get `hablante: null`, nothing fails.
- A pasted transcript with a clock lower than the one before: that clock is dropped and its words join the stanza
  before, so parts stay in order.
- Price saved as 0 or over 5: rejected by the schema and the check, with «El precio tiene que estar entre US$ 0,01 y
  US$ 5 por hora.»

## Tests (written first)

- Unit, `elevenlabs`: segments split on speaker change; `hasta` from the last word's `end`; missing `speaker_id` → `null`;
  the request carries `diarize=true` (fetch mocked at the boundary).
- Unit, `tramos`: a quote crossing two pieces takes start from the first and `hasta` from the second; mixed speakers take
  the first's speaker; parts without `hasta` keep working.
- Unit, YouTube parser: clocks with glued duration, H:MM:SS, cards, sound labels, no clocks (identical to today's text).
- Unit, `procesar`: a stored pre-5a transcription (no `hasta`, no `hablante`) is read and not paid again.
- Integration (`test:db`): only Coni can change `usd_por_hora_transcripcion`; 0 and 5.01 are rejected; a 3-hour audio
  reserves US$ 0.66 at the default.
- E2E: the price field in Ajustes › Presupuesto on phone and desktop, saved and shown after reload (axe clean).

## Rollout

`supabase db push` (one additive column) → app merge → Trigger prod deploy (processing runs there), with Federico's OK
for the push and the deploy. No data rewrite; existing materials are untouched (5e reprocesses them).

## Out of scope

Voices, roles, authors and the confirmation screen (5b); Gemini (5c); «Escuchar» and «Fuente:» (5d); reprocessing (5e).
