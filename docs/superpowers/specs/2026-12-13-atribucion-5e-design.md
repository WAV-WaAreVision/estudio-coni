# Change 5e: attribute the symposium claims without reprocessing (design)

Issue #20 (change 5). Parts: 5a, 5b-1, 5b-2 and 5c (live), 5d (authors, «Escuchar», «Fuente:» line, weekly
confirmations), **5e (this: author and minute for the 6 AI4MH symposium materials)**. Source:
`docs/pedido-coni-2026-10-31/pedido-original.md`, change 5; spec of 5a (row 5e); spec of 5c.

## Decisions (Federico, 2026-12-13)

- **Attribute, do not reprocess.** `reprocesar_material` deletes every claim of the material, the topics it empties and
  the ficha. The 6 materials hold all 189 claims, and 13 topics, 92 hooks, 122 theory links, 44 ideas and 7 signed
  pieces hang from them. 5e keeps every claim id and only adds voice, author and minute.
- **Federico approves with samples.** Coni does not review the report; she confirms doubtful voices later in each
  material's ficha, as in the normal flow.
- **Keep the current author when unsure.** A claim that does not match safely, or matches a voice without a confirmed
  person (the unnamed host, the audience, a doubtful voice), keeps «Stanford AI for Mental Health» and is listed in the
  report. Nothing Coni sees today disappears.
- **Match by code, not by Claude.** Free and repeatable. Claude matching only if the code leaves many unplaced.
- **Same shape as 7a:** three manual Trigger tasks (`probar`, `aplicar`, `revertir`), each prod run with Federico's OK.

## Today

- The 6 materials (`tipo` link, `texto_pegado`, created 2026-10-08) were processed from YouTube's pasted transcript
  before 5a. Their 189 claims have `ubicacion {"pagina": null}`, `voz_id` null, `autor_id` = the account «Stanford AI
  for Mental Health», Spanish `texto` and an English `cita` copied from the auto-caption (fillers included, «uh», «um»,
  repeated words; 87 to 183 characters, 133 on average, none under 20).
- 5c can transcribe a YouTube link with Gemini (`transcribirConGemini`) and name its voices with Claude
  (`vocesDelMaterial` → `proponerVoces` + `guardar_voces`). Named voices («dicho» / «pantalla») are confirmed with an
  author; the rest stay `propuesta`. Paid steps go through `pagar` / `pagadoAntes`, so a rerun pays only what is missing.
- `contar_afirmaciones_de_voces` sets each claim with a voice to its voice's author **only if the voice is confirmed
  and not the audience, else null**. `confirmar_voz` moves the claims of a voice to the confirmed author (or null for
  the audience).
- A signed piece stores its own snapshot of the backing (`piezas.respaldo`) and the signature hashes that snapshot
  (`huellaDeRespaldo`), so changing a claim's author does not touch it. Unsigned ideas read the claims live.

## Design

### The rule that keeps authors (adjustment found in the code)

Setting `voz_id` on a claim whose voice is not confirmed would hand its author to `contar_afirmaciones_de_voces` and
`confirmar_voz`, which set it to null until Coni confirms: the claim would leave Temas, Ganchos and the Taller. So:

| Match | Voice | What `aplicar` writes |
|---|---|---|
| safe | confirmed, a person (not the audience) | `voz_id`, `autor_id` = voice's author, `ubicacion` with minute and speaker |
| safe | proposed, the audience, or no author | `ubicacion` with minute and speaker only; `voz_id` and `autor_id` unchanged |
| doubtful / none | any | nothing |

When Coni later confirms a voice in the ficha, `aplicar` is run again (it pays nothing) and the claims of that voice
take the author then. This replaces «they take it on confirm» from the conversation: same result, one manual rerun,
no change to `confirmar_voz`.

### Matching a claim to the transcript (pure code, `lib/atribucion/calce.ts`)

1. **Normalize** both sides: lowercase, strip accents and punctuation, drop fillers (`uh`, `um`, `uh-huh`, `mm`, `er`,
   `ah`), collapse an immediately repeated word or pair («a high a high» → «a high»).
2. **Candidates:** the transcript's words in order, each word carrying its segment's second and speaker. Prefilter
   positions that share at least two word trigrams with the cita.
3. **Score** each candidate window (cita length ± 30 %) with LCS ratio = longest common word subsequence ÷ cita words.
4. **Class:** `seguro` if score ≥ 0.80, the runner-up that does not overlap the best is at least 0.15 lower, and one
   speaker holds ≥ 80 % of the aligned (matched) words; `dudoso` if score ≥ 0.50 and not `seguro`; `sin_calce` below
   0.50. A transcript without speaker labels never reaches `seguro`: an accepted limit, since Gemini always diarizes
   in this flow.
5. Output per claim: class, score, runner-up score, speaker label, first and last second.

Thresholds are constants in that file; the plan's tests pin them with real citas from the staging test material.

### Tasks (`trigger/atribuir-simposio.ts`, maintenance queue, no retries, 1 h)

Input of all three: the list of material ids (the 6, fixed in a constant, overridable for staging).

1. **`probar-atribucion`** (paid). Per material: Gemini transcription and Claude's voice proposal, reusing 5c's paid
   steps and their storage files; voices are **proposed, not saved** (`guardar_voces` waits for `aplicar`). Then
   matches every claim and writes one row per claim to `atribuciones` (below) with `aplicada_en` null. Returns the
   report, per material: per-person summary (voice, name, origin, confirmed or not, claims by class); every doubtful
   and unmatched claim (id, class, score, quote cut at 200 characters, minute link when placed); 20 safe samples
   chosen by a hash of the claim id (a rerun shows the same ones), each with quote, speaker, proposed person, voice
   state and YouTube minute link; and real cost. The full rows stay in `atribuciones`. Writes nothing in
   `afirmaciones`, `voces` or `autores`.
   Refuses to start if the estimate is above an input `tope_usd` (default 5). The estimate per video is only what
   `probar` pays: Gemini's worst case plus the voice request for two speakers (`estimarTranscripcionYVoces`, the same
   assumptions as 5c's `estimarAntesDeGemini` without its claim or card cost).
2. **`aplicar-atribucion`** (free). Saves each material's voices (`guardar_voces`, which creates the named authors as
   5c does), then applies the table above in one transaction per material, storing the claim's previous `voz_id`,
   `autor_id` and `ubicacion` in its row and stamping `aplicada_en`. Idempotent: a rerun only touches rows whose
   result changed (a voice Coni confirmed since). Does not call `contar_afirmaciones_de_voces` on claims without voice.
3. **`revertir-atribucion`** (free). Restores the three fields from the rows, deletes the voices `aplicar` saved for
   those materials, deletes authors it created that end up with no claim, voice or material, and clears the rows.

### Data

New table `atribuciones` (one migration, RLS on, maintainer-only read, written by security definer functions):
`afirmacion_id` (pk, fk cascade), `material_id`, `clase`, `puntaje`, `segundo_puntaje`, `etiqueta`, `segundo`, `hasta`,
`voz_anterior`, `autor_anterior`, `ubicacion_anterior`, `aplicada_en`, `creada_en`. Functions `aplicar_atribucion`
and `revertir_atribucion` do the writes so each material is one transaction.

### What does not change

Claim ids, texts, citas, topics, hooks, marks, theories; signed pieces (own backing snapshot); the materials' own
author, pasted transcript and event; `confirmar_voz` and `reprocesar_material`.

## Rollout

1. Staging: copy one symposium material with its claims (a staging seed script), `probar` + `aplicar` + `revertir`,
   check the round trip leaves the claims byte-equal.
2. Prod `probar` with Federico's OK (paid, about US$ 0.45 per hour of video; estimate shown first).
3. Federico reviews the summary and the 20 samples; prod `aplicar` with his OK.
4. Coni confirms doubtful voices in each ficha; rerun `aplicar`.
5. The real cost calibrates the Gemini estimate (shown 2.01 vs real 0.45 in 5c).

## Tests

- Unit: normalization, LCS score, the three classes, speaker majority, runner-up margin, with real citas.
- Unit: the apply table (four rows) as a pure function.
- DB (`test:db`): `aplicar_atribucion` / `revertir_atribucion` round trip leaves claims equal; a claim of a proposed
  voice keeps its author; a rerun after `confirmar_voz` moves it; a signed piece's `huellaDeRespaldo` and gate stay
  valid after apply.
- Integration: `probar` with Gemini and Claude faked writes no claim, voice or author.

## Risks

- **Gemini merges two people in one voice.** 5c's carried-forward voice context reduces it; the per-person summary
  shows it before applying.
- **Wrong person matched.** Strict thresholds; doubtful never applied; Federico's samples.
- **The cap counts cached work.** The estimate behind `tope_usd` prices every material as new (Gemini plus the
  voices), because whether 5c's stored windows still match their fingerprints is only known while transcribing. A
  rerun after a partial `probar` may need a higher `topeUsd` even though it pays little.
- **A video over 4 h** is rejected by 5c; `probar` reports it and that material keeps today's author.
- **Claims from the opening/closing remarks with one speaker** get no voices (`tieneVoces` false): they keep the
  account author and only gain the minute.

## Amendment 2026-12-14: YouTube captions instead of Gemini

Approved by Federico on 2026-12-14 («Si, rediseña 5e con subtítulos y abre el issue»).

### Why

The staging round trip matched 27 of 41 claims, and 14 found no place. Gemini **condenses** the speech: about 100 words
per minute against roughly 145 in the real talk, in an even grid of ~30 s segments, with timestamps that drift minutes
between overlapping windows. A 5-minute window gave the same 103 words per minute, so window length is not the cause
(issue #166). YouTube's automatic captions of the same video have 8,089 words against Gemini's 5,321, and **all 41
citas are in them**. That is expected: Coni pasted YouTube's transcript, so the citas *are* caption text.

### What changes

- **Text and minute come from the captions.** The English automatic captions (`en-orig`) of the 6 videos are fetched
  once from Federico's machine with `yt-dlp` (YouTube rate-limits and often blocks datacenter IPs, so Trigger does not
  fetch them). `scripts/subtitulos-5e.ts` turns each `json3` file into a compact file committed under
  `lib/atribucion/subtitulos/<videoId>.json`: one line per caption event, `[segundo, hasta, texto]`. About 300 KB for
  the 6 videos. The task finds a material's captions by the video id of its `origen_url`, so the staging copy uses the
  same file as prod.
- **Speakers come from Claude reading the captions.** The captions have no speakers. A new paid request,
  `separarTurnos` (Opus 5.5, effort medium), reads the numbered caption lines with their minute and returns the lines
  where a new speaker starts, with a stable label per person (`Hablante 1`, `Hablante 2`, ...). The answer is held to
  what was sent: lines out of range or out of order are dropped, and the first line always opens a turn. Each caption
  line becomes a voice `Parte` with its speaker. It is paid through `pagar` / `pagadoAntes` with a fingerprint, stored
  at `materiales/<id>/atribucion/turnos.json`, so a rerun does not pay again.
- **Voices as before.** Those parts go to the existing `proponerVocesDelMaterial` (5b-2's Claude request), with no
  Gemini hints. Without on-screen names, a name is «dicho» only when it was spoken (introductions), which is how
  panels work; a voice with no spoken name stays `propuesta` and its claims keep today's author.
- **Gemini and the YouTube Data API leave the flow.** `probar` needs neither key. A material without a captions file
  is skipped with a reason, and keeps today's author.
- **Estimate:** the turns request from the captions' length plus the voices request for up to 8 speakers. About
  US$ 0.30 per hour of video, against US$ 1.64 with Gemini.

### What stays

Matching (`calce.ts`), the apply table (`decidir.ts`), the base (`atribuciones` and its three functions), the report,
`aplicar` and `revertir`. The matching rules were written for the auto-caption already (fillers, stutters, hyphens).

### New risk

- **Claude splits or merges speakers from text alone.** A panel's turns are marked by the host's hand-offs, which the
  captions keep; a speaker change inside one caption line goes to that line's majority. The per-person summary and
  Federico's samples show a bad split before `aplicar`, and a claim whose words fall across two speakers is `dudoso`,
  never applied.
- **Captions are a snapshot.** If the owner edits or removes a video's captions, the committed file still holds what
  the citas were taken from, which is what the match needs.

## Amendment: confirm voices by list

The staging run showed that the captions garble names («Val Wright», «Brendan Stangland», «Dr. Adelli»), so
`proponerVoces` leaves every named voice at certainty `media`, the voice stays `propuesta` and `aplicar` gives no author.
Federico approves the names himself after reading the report.

- `aplicar-atribucion` takes an optional `confirmar: { materialId, etiqueta, nombre }[]` (empty by default). Each entry
  turns one voice stored by `probar` into `confirmada`, certainty `alta`, with that name (`nombre_de_claude` false,
  `origen_del_nombre` null: the name was neither said with a phrase nor read on screen). Its author is an existing one
  whose name or alias is that name, accents and case aside, or a new person author; `guardar_voces` resolves it as it
  already did for proposed names.
- The whole list is checked before anything is written: the material must be in `materiales` and have voices stored by
  `probar`, the label must exist and not be the audience or Coni, the name must not be empty or carry an em dash, and a
  voice may appear only once.
- A voice confirmed in the base (by a list on an earlier `aplicar`, or by Coni in the app) stays confirmed with its
  author on a later `aplicar`, with or without the list. Nothing new is stored in R2.
- Also refused up front: a voice Coni confirmed in the app (`confirmada_en` set), a material with confirmations but no
  record or stored transcription, and a name that resolves to an author that is not a person or is marked for deletion
  (`autor_de_nombre` reproduces how `guardar_voces` resolves a name). `aplicar` returns `confirmadas`, one row per entry
  with the author it got, its name, whether this run created it and the voice's final estado.
- `revertir-atribucion` undoes it like the rest: the claims go back and the voices go. Migration `20261214000100` makes
  `aplicar` save voices through `guardar_voces_de_atribucion`, which records in `atribucion_autores` the person authors
  created in its own transaction; only those are deleted, and only once nothing uses them
  (`borrar_autores_sueltos_de_atribucion`, run by `revertir` and at the end of every `aplicar`, so the author of a name
  a later list corrected goes right away). An author made by hand is never deleted.
