# Change 5c: YouTube links through Gemini (design)

Issue #20 (change 5). Parts: 5a (live: speakers and minutes), 5b-1 (live: events), 5b-2 (live: voices and author per
claim), **5c (this: YouTube links through Gemini)**, 5d (authors, «Escuchar», «Fuente:» line, weekly confirmations), 5e
(reprocess the 6 symposium materials). Source: `docs/pedido-coni-2026-10-31/pedido-original.md`, change 5, point 8 (A);
test note `docs/superpowers/notas/prueba-diarizacion-2026-11-09.md`; decisions A5 and B4 in `decisiones.md`.

## Decisions (Federico)

- B4 (2026-11-09, confirmed 2026-12-09): `gemini-3.8-flash`, only public YouTube links, ~20-minute overlapping chunks,
  coverage check against the duration; pasting the transcript by hand stays as fallback.
- 2026-12-09: the duration (and whether the video is public) comes from the YouTube Data API.
- Gemini price: US$ 0.75 per M input tokens and US$ 3.75 per M output tokens until 2026-12-31; double from 2027-01-01.

## Today

`extraerLink` (`lib/ingesta/procesar.ts`): a YouTube link with `texto_pegado` goes through
`partesDeTranscripcionDeYoutube` (5a); without it the material fails with `MOTIVO_YOUTUBE` («YouTube no deja leer…»).
The upload form explains how to copy the transcript (`PASOS_DE_YOUTUBE`). The process task has `maxDuration: 1800`.
Paid steps go through `pagar` / `pagadoAntes` with a fingerprint per stored file, so a retry pays only what is missing.
`gastos.proveedor` and `pausas_de_proveedor.proveedor` have check lists without Google.

## Design

### When Gemini runs

- YouTube link without pasted transcript: Gemini path (below).
- YouTube link with pasted transcript: unchanged (5a), no Gemini, no speakers. Coni's choice and the fallback.
- Upload: pasting becomes optional for YouTube; the help reads «Si el video es privado o no se puede leer, pega la
  transcripción.» and keeps the steps to copy it.

### Before paying (YouTube Data API, free)

- `videos.list?part=contentDetails,status&id=<id>` with `YOUTUBE_API_KEY` (Trigger only). Video id parsed from
  `watch?v=`, `youtu.be/`, `shorts/`, `embed/`, `live/`; anything else fails as `MaterialNoProcesable` («No reconozco ese
  enlace de YouTube.»).
- Not found, `privacyStatus` other than `public`, or `uploadStatus` other than `processed`: fail without paying,
  «Ese video no es público. Pega la transcripción.». `unlisted` counts as not public (Gemini reads only public URLs). Whether the video can be embedded is not checked (2026-12-09).
- Duration (ISO 8601) parsed to seconds; a live stream without duration fails with «Ese video todavía está en vivo.
  Pruébalo cuando termine.».
- The estimate shown before processing uses the real duration: the worst case of the rules (every window paid twice,
  gaps up to 25 % of the duration with their padding paid twice) at the price of the date (`precioGemini(fecha)`), plus
  the existing claim and voice steps. Each window is then priced at the moment it is paid.
- Review amendments: a YouTube link with no video id and no pasted transcript is refused at upload («No reconozco ese
  enlace de YouTube.»); a video longer than 4 hours fails before paying («Este video dura más de 4 horas. Pega la
  transcripción o súbelo en partes.»).

### Transcription by chunks (Gemini `gemini-3.8-flash`)

- Windows of 20 minutes with 1 minute of overlap (`[0,20]`, `[19,39]`, …), last one clipped to the duration. Each window
  is one paid request through `pagar` (`proveedor: "google"`, `paso: "transcripcion"`), stored as
  `materiales/<id>/gemini/tramo-NNN.json` with a fingerprint of (video id, window, model, prompt version, known voices
  given). A retry after a 503 continues from the first missing window and never pays twice. Each window reserves one
  request's worst case (`estimarPedidoGemini`). A run starts a paid step (a Gemini window, the voices step with the first
  claim chunk, each further chunk) only if its worst-case length still ends 5 minutes before the 1800 s limit; otherwise
  it releases the claim keeping the hand-off time in `corrida_desde`, starts a new `procesar-material` run (global
  idempotency key per run, `ttl` 1 h) and ends as `sigue`; the new run reuses what was paid. The dead-run rescue also
  picks up a hand-off whose run never started, after two hours.
- Request: the YouTube URL as `file_data` with `video_metadata` start and end offsets, low media resolution, structured
  JSON output (`response_schema`): segments `{ inicio, fin, hablante, nombre, pista, texto }` (seconds, absolute to the
  video) and `enPantalla: [{ nombre, rol, hablante }]`, every person's name written on screen in the window (lower
  thirds, title cards, slides) with its role and, only when Gemini is sure, the label of who carries it. Instructions
  in Spanish: transcribe every word, one segment per speaker turn of at most 30 s, use the person's name when shown on
  screen or introduced, otherwise «Hablante N». A missing or malformed `enPantalla` reads as empty: it never costs the
  window's transcription. Request version `5c-2` (the version is in the window fingerprint, so windows stored under
  `5c-1` are asked again).
- Known voices: each request after the first describes every label used in the stored earlier windows, built only from
  them (no extra call): name and hint if any, first and last second heard (`m:ss`) and a sample of what it said (its
  turns joined, cut at a word near 200 characters), e.g. «- Hablante 1: Anfitrión del evento. Habló de 0:00 a 1:00.
  Dijo, por ejemplo: «… Come on up.»». The rule: reuse a label only when the voice clearly is that person (same voice,
  consistent with its role and what it said); if in doubt or someone else, open the next label, which the prompt
  names. Splitting one person in two is acceptable (two voices for Coni to confirm, 5b-2 handles it); merging two
  people is not, since 5b-2 cannot see it. Staging test (Keynote Panel, before this rule): the event host, who only
  opened the event in window 1, got panelist Vaile Wright's turns in window 2 under the same label.
- Validation (Zod): times within the window (± 5 s), `inicio < fin`, non-empty text. A window whose times fall outside
  is requested again once (fresh fingerprint suffix), then fails the step.
- Merge: each overlap is cut at its middle (30 s before the earlier window ends): the earlier window keeps the segments
  starting up to the cut, the later one those starting after it, so a turn cut short by a window's end comes whole from
  the other window. A window that came back empty cuts nothing. A gap asked in several windows is joined the same way.

### Coverage check

- Gaps: between consecutive segments, from 0 to the first, and from the last to the duration. A gap over 90 s is
  requested once more as its own window (padded 30 s each side). When the gaps already exceed 25 % of the duration the
  material fails at once, without requesting them.
- What is still missing after that does not fail the material: it is saved as `materiales.minutos_faltantes jsonb`
  (`[{ desde, hasta }]`) and the material detail shows «Faltan 3:20 min sin transcripción (41:30 a 44:50); puede ser silencio o música.».
- More than 25 % of the duration missing fails the material: «Gemini no pudo transcribir este video. Pega la
  transcripción.».

### After

Segments become voice parts `{ segundo: inicio, hasta: fin, hablante }` (5a shape) and follow the 5b-2 flow. The voices
step also receives Gemini's `nombre` and `pista` per speaker as hints (`enVideo`); a name Gemini read on screen counts
as said for the 5b-2 name check. A name on screen tied to a label with no name of its own names that label (its role
fills an empty hint). Every other name on screen goes once, without a label, as `enPantallaSinVoz: [{ nombre, rol }]`:
Claude may use it for a voice whose role or words match, but it never counts as said, so it stays at «media».
Federico chose that a name read on screen for a voice keeps confirming it, but Coni sees its origin: migration
`20261211000200_voces_origen_del_nombre.sql` adds `voces.origen_del_nombre` ('dicho' with a phrase, 'pantalla' read on
screen for that voice or for no voice, else null) and `voces.primer_segundo`, written by `guardar_voces`. The voices list
shows «Nombre tomado del video · escúchala en el video (m:ss)» (neutral: Gemini's name for a segment may also come
from a spoken introduction), linking to the YouTube video at the voice's first second (new tab); without a YouTube link
or a second, only «Nombre tomado del video». The line shows only while the shown name is still the proposed one: once
Coni chose another author it no longer applies.

### Keys and failures

- `GEMINI_API_KEY` and `YOUTUBE_API_KEY` live only in Trigger (prod and staging), loaded by Federico from macOS
  Terminal. The connection checks (`lib/proveedores/chequeos.ts` / `verificaciones.ts`) list both.
- Missing key: `FallaDeConfiguracion` (WAV gets the email, Coni sees the generic notice), like the other providers.
- Gemini 429 or 5xx: retried by the task; a quota or billing refusal opens a provider pause like the others
  (`pausas_de_proveedor` gains `google`). Only key reasons (401, `API_KEY_*`, a message about the API key) open the key
  pause; any other 400 or 403 (age or region restricted, an argument the video does not take, unsupported location)
  fails only the material with «Gemini no pudo leer este video. Pega la transcripción.» and emails WAV the API's full
  answer. Confirmed in the staging paid test.
- A 200 answer that cannot be used (not JSON, MAX_TOKENS, invalid segments, unexpected shape) confirms the window's
  reservation at its `usageMetadata` cost and is not retried automatically; a timeout keeps the reservation as spent.

### Not in 5c

Marking voices by hand on a pasted transcript; reprocessing the 6 symposium materials (5e); a separate daily cap on
Gemini hours (the existing budget limit already bounds the spend).

## Data (one migration)

`gastos.proveedor` and `pausas_de_proveedor.proveedor` checks gain `google` (replace each constraint with the full current
list plus `google`); `materiales.minutos_faltantes jsonb` null, written only by the service role.

## Tests (first)

Provider mocked (msw), no paid calls:

- video id parsing; Data API answers (public, private, unlisted, not found, live, duration parsing);
- windows and overlap for 5, 20, 39, 61 and 180 minutes;
- request snapshot; answer validation; out-of-window times requested again once;
- retry pays only missing windows;
- known voices passed forward;
- merge drops overlap duplicates;
- gap requested again; remaining gap saved as `minutos_faltantes`; over 25 % fails;
- pasted transcript path unchanged;
- estimate by duration and by date (2026-12-31 vs 2027-01-01);
- parts feed the voices step with Gemini hints.

Manual, paid, with Federico's OK before merging: one real public symposium video through staging, checking speakers,
names, minutes against the video, coverage and real cost.

## Rollout

`supabase db push` (one migration) → merge → Trigger prod + staging deploy, after Federico loads the two keys in Trigger.
