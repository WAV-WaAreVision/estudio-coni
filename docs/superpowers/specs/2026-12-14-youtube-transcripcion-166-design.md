# Issue #166: YouTube from the pasted transcript, with named speakers (design)

Issue #166 (Gemini condenses YouTube transcriptions, about 30% of the speech is lost; change 5c). Follows 5e (#20,
live 2026-12-14), whose turns step and voices step this reuses.

## Decisions (Federico, 2026-12-14)

- **The pasted transcript is the only source for a YouTube video.** Trigger.dev cannot reach YouTube: a probe from
  staging (Trigger `20261214.6`) got «Sign in to confirm you're not a bot» on the watch page, `LOGIN_REQUIRED` from the
  innertube player API, and no transcript panel in Chromium, for 3 of 3 videos. Paid caption services were rejected
  (another provider, built on getting around YouTube's blocking).
- **Gemini leaves the YouTube path.** It condensed the speech; prod never used it (the 6 YouTube materials in prod all
  have `texto_pegado`).
- **Speakers are split and named, with names spelled right.** Names come from the video's title and description,
  read with the YouTube Data API (googleapis.com, reachable from Trigger, key `YOUTUBE_API_KEY` already in use).

## Evidence (probe `sonda-voces`, staging, Trigger `20261214.8`, US$ 0.7546)

The 6 symposium videos, the committed auto-captions (`lib/atribucion/subtitulos/`), `separarTurnos` + `proponerVoces`
with the description added, scored claim by claim against the 189 authors confirmed in prod on 2026-12-14:

- 187/189 claims get the right person; the 2 misses are turn boundaries in the Q&A (Keynote 51:47, Academic 45:42),
  not names. No voice got a wrong person.
- Every name is written as in the description, including the three that needed a human in 5e (Schwartz, Stirman,
  Jane Kim). Claude copied degrees («Kilian M. Pohl, PhD», «Laura Roberts, MD, MA»): the final version strips them.
- Cost per video 0.03 to 0.18 (mean 0.126).

Not covered by the probe: it read the auto-captions, not the text pasted from «Mostrar transcripción». Same words, other
format. The plan tests the real pasted transcripts of the 6 materials.

## Design

### 1. Upload form (`lib/dominio/biblioteca/subir.ts`, `formulario-de-subida.tsx`, `youtube.ts`)

- A `link` to YouTube requires `textoPegado`: «Falta la transcripción del video.» (schema, so client and server agree).
- **The transcript must carry its clocks** (Federico, 2026-12-14): at least two timed lines, read with the same parser
  the processing uses. Otherwise: «Copia la transcripción con las marcas de tiempo (0:00) para que cada idea quede con
  su minuto y su orador.» Reason: 5 of the 6 transcripts pasted in prod have no clocks, and without clocks there is
  neither minute nor speaker.
- A YouTube link must carry a video id (today only when there is no transcript): «No reconozco ese enlace de YouTube.»
  The id is what reads the description.
- `PASOS_DE_YOUTUBE` becomes: «Abre el video, toca «…más» y luego «Mostrar transcripción». Cópiala con las marcas de tiempo (0:00) y pégala aquí.»

### 2. Extraction of a YouTube link (`lib/ingesta/procesar.ts`, `extraerLink`)

- No `texto_pegado` (only a material created before this change, none in prod): `MaterialNoProcesable` with
  «Este video llegó sin transcripción. Bórralo y súbelo de nuevo pegando la transcripción.» Nothing is paid.
- Otherwise:
  1. **Description.** `leerVideo` asks for `snippet` already; it also returns `descripcion` and `canal`. A transient
     failure (network, 5xx, 429, quota reasons it already classifies) throws and the run retries. A configuration
     failure (no key, bad key) or a video the API does not return (private, deleted) goes on without description, with
     a warning in the log: the speakers are then named only from what was said, as 5e did.
  2. **Lines.** The pasted transcript becomes caption lines `[segundo, hasta, texto]` with the subtitle parser that
     `partesDeTranscripcionDeYoutube` already uses (`hasta` = next line's second; the last line's own second). Text
     before the first clock stays a part without minute and without speaker. A transcript without clocks (only one
     uploaded before this change could have one) keeps today's single part: no lines, no turns, no voices.
  3. **Turns.** `turnosDelMaterial` (5e: Claude `separarTurnos`, paid through `pagar`, kept in
     `materiales/<id>/atribucion/turnos.json` with its fingerprint) on those lines. One speaker only (Claude marks no
     change) means no voices, as today.
  4. **Stanzas with speaker.** The lines group into stanzas as `partesDeTranscripcionDeYoutube` does today (close at a
     sentence end or 30 s), and also close at a speaker change; each part carries `hablante`. The claims step keeps
     reading stanzas, never single caption lines.
  5. **Extraction** = `{ titulo, partes, descripcion }`. `titulo` is the video's title (today null on this path).
     `descripcion` is a new optional field of `Extraccion` (title, channel, description text), stored with the
     original parts so a retry does not ask YouTube again; extractions stored before this change lack it.
- The turns step is paid inside the extraction, like Scribe; the estimate written after the extraction
  (`anotarEstimado`) stays what the rest costs, and already counts the voices step for two or more speakers.

### 3. Voices (`lib/ingesta/voces.ts`, `lib/proveedores/anthropic/voces.ts`)

- `proponerVocesDelMaterial` / `proponerVoces` take the optional `descripcion`. It goes to Claude as
  `descripcionDelVideo` and into the fingerprint only when present (fingerprints stored before still match).
- Guide rule, as probed: use the description to know who takes part; when a voice matches a person of the description
  by what it says (topic, position, institution) or how it is introduced, write that person's name exactly as the
  description does; certainty «alta» only if the person is in the description and the match is clear, «media» when
  unsure between two. **Plus: the name without degrees or titles** (no «PhD», «MD», «MA», «Dr.», «Prof.»), keeping
  middle initials.
- Code, not only the prompt: `sinTitulos(nombre)` drops trailing comma-separated credentials and leading «Dr.»,
  «Dra.», «Prof.», «Profa.» from every name Claude returns.
- The «a sure name has to have been said» check (`seDijo`) also accepts the description, so a name from the
  description can stay «alta» (confirmed) even when the captions garble it.
- `origen_del_nombre` gains `descripcion`: when the voice has no introduction phrase and its name is in the
  description. Migration: the column's check becomes `('dicho', 'pantalla', 'descripcion')`. The voice row in the
  material detail shows «Nombre tomado de la descripción del video.» under the name, while the name is still the
  proposed one (as «pantalla» does).

### 4. Gemini removed

The transcription goes: `lib/ingesta/gemini.ts`, `lib/ingesta/gemini-tramos.ts`, `extraerConGemini`,
`estimarAntesDeGemini`, `SEGUNDOS_MAXIMOS_DE_VIDEO` / `MOTIVO_VIDEO_LARGO`, `leerVideo` and its Gemini-only reasons,
everything in `lib/proveedores/gemini.ts` except `probarGemini`, the Gemini class in `lib/produccion/reintentos.ts`, the
`RechazoDeVideoDeGemini` notice in `procesarMaterial`, `llaveGemini` in `DepsProcesar`, and their tests.

What stays, dormant (found while planning: «google» is a provider across spend, pauses and budget, with database
checks and staging spend rows): the provider «google» in `gastos`, pauses, the budget screen and the provider check
(`probarGemini`, read only when a «google» pause exists, which nothing opens any more), `minutos_faltantes` (null for
every new material), and the `pistas` plumbing (`PistaDeHablante`, «pantalla»), so 5c transcriptions stored in staging
still read. Removing the provider entirely is a later cleanup with its own migration; `GEMINI_API_KEY` stays until
then.

### What does not change

The 6 prod materials (already processed; a reprocess would now pay about US$ 0.13 each and give them voices).
Audio and video files (Scribe). Other links. 5e's manual tasks.

## Errors

- No transcript: stopped with the message above, before any spend.
- YouTube Data API: transient → retry; configuration or missing video → go on without description (warning).
- Claude turns or voices fail: as 5e and 5b-2 (retry, budget limit pauses the material).
- Turn labels Claude invents or lines out of range: `separarTurnos` already drops them with a warning.

## Testing

- Unit: form schema (YouTube without transcript, without id); pasted transcript → lines; stanzas close at a speaker
  change; `sinTitulos`; `origenDelNombre` → «descripcion»; voices request carries the description and the fingerprint
  ignores its absence; `seDijo` accepts the description.
- Integration (`procesar`): YouTube with transcript → Data API (mocked) → turns → voices with names confirmed; Data API
  configuration failure → goes on, names only from speech; no transcript → not processable, no `gastos` row; Gemini
  never imported (the module is gone).
- `test:db`: the new `origen_del_nombre` value through `guardar_voces`.
- Real data, before prod: 5 of the 6 prod transcripts have no clocks, so the check builds each video's transcript in
  the desktop «Mostrar transcripción» format (`0:000 segundos…`, as the Opening's real paste) from the committed
  captions, creates the 6 materials in staging with it, processes them and scores against the 189 prod authors with
  the probe's metric. Pass: at least
  185/189 right, no voice confirmed with a wrong person, no degree in a name.

## Rollout

Migration (`db push`) → merge → Trigger deploy, each with Federico's OK for prod. Then remove `GEMINI_API_KEY` if he
wants. Staging back to `main` after the real-data check (it runs the probe task `20261214.8` until then).
