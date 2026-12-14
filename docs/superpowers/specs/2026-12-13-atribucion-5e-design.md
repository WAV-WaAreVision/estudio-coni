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
