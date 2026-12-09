# Change 5b-2: voices and author per claim (design)

Issue #20 (change 5). Parts: 5a (live: speakers and minutes), 5b-1 (live: events), **5b-2 (this: voices and author per
claim)**, 5c (Gemini for YouTube), 5d (authors, «Escuchar», «Fuente:» line, weekly confirmations), 5e (reprocess the 6
symposium materials). Source: `docs/pedido-coni-2026-10-31/pedido-original.md`, change 5, points 1, 3, 4, 5.

## Decisions (Federico, 2026-12-09)

- Covers only materials whose transcription already carries speakers (uploaded audio and video through ElevenLabs
  today; Gemini YouTube joins in 5c). A pasted YouTube transcript has no speakers and keeps today's behaviour; marking its
  voice changes by hand (path B of point 8) comes after 5c.
- Claude assigns what it is sure of; only doubtful voices wait for Coni (her words: «solo me pide confirmar las
  dudosas»).
- Roles: expositor, moderador (presenter included), público, Coni. The audience is never an author. Coni's claims are her
  stance («mi postura»).

## Today

- `afirmaciones.autor_id uuid not null` copied from `materiales.autor_id`; trigger `afirmaciones_siguen_autor`
  (`20261003000345`) rewrites every claim of a material when its author changes.
- Claims are extracted per chunk (`lib/ingesta/afirmar.ts`); since 5a each voice location carries `hablante`, and
  `ubicacionDeCita` takes the location of the piece where the quote starts, so a claim's speaker is
  `ubicacion.hablante`.
- The engine, the backing (`respaldo`), themes and hooks read authors with `join public.autores`: a claim with a null
  author drops out of all of them without touching those queries.

## Design

### Data (one migration)

- `public.voces`: `id uuid pk`, `material_id uuid not null references materiales on delete cascade`, `etiqueta text not
  null` (the provider's speaker id, e.g. `speaker_0`), `unique (material_id, etiqueta)`, `rol text not null check (rol in
  ('expositor','moderador','publico','coni'))`, `nombre_propuesto text not null`, `nombre_de_claude boolean` (the name was heard, or it is Coni; false for the
  «Expositor N de …» placeholders), `ideas_descartadas boolean` (Claude marked it as the audience in the last run, so its
  claims were not saved), `frase text` (where she or he was
  introduced), `frase_segundo integer`, `certeza text not null check (certeza in ('alta','media','baja'))`,
  `autor_id uuid references autores on delete set null`, `estado text not null check (estado in
  ('propuesta','confirmada'))`, `afirmaciones integer not null default 0`, `creada_en`, `confirmada_en`. Check:
  `estado = 'confirmada'` requires `autor_id is not null or rol = 'publico'`. RLS: select for Coni and maintainer; writes
  only through functions and the service role. Audited (`auditar`).
- `afirmaciones.autor_id` drops `not null`; new `afirmaciones.voz_id uuid references voces on delete set null`, indexed.
  A claim with `voz_id` and null `autor_id` is «autor por confirmar».
- `afirmaciones_siguen_autor` updates only claims with `voz_id is null`.
- `confirmar_voz(p_voz uuid, p_autor uuid, p_rol text)` (Coni only, security definer): sets the voice confirmed with that
  author and role and copies the author to its claims (`público`: keeps its claims with a null author, so they stay out of everything and take the author again if Coni later names a person for the voice). `p_autor` null with a
  non-public role is refused (`autor_requerido`).
- `guardar_voces` (service role) matches a typed name only against authors not marked for deletion, exact name before
  alias, then oldest; a name held only by a marked author leaves the voice proposed.
- `contar_afirmaciones_de_voces` (service role, end of the claim step and of every retry) first gives every claim with
  a voice the author its voice holds now (null while proposed or for the audience), so a confirmation made while the
  material processes is never overwritten by the stale author the run read.
- `biblioteca_de_ganchos` and `taller_comun` (same bodies) leave out claims with a null author.
- `fusionar_autores` and `borrar_autor` keep working: `voces.autor_id` follows a merge (update added) and a deleted author
  turns its voices back to `propuesta`.

### Processing (Trigger)

- After transcription, `voces` of the material are rebuilt only when the transcription has two or more distinct
  speakers. With one speaker (or none) nothing changes: claims take the material author as today.
- New paid step `voces` (Claude, `MODELO_POR_TAREA.proponerVoces`, cached by a fingerprint of the input like the other
  steps, estimate `estimarVoces(hablantes, autores)`: worst case per speaker and per author sent, capped at 300 authors;
  the estimate shown before processing takes the full cap, the reservation the authors actually sent): input per speaker, its first ~3 minutes of text and every segment that contains
  an introduction cue, plus the event (5b-1), the author chosen at upload, the existing authors (name and aliases) and the
  speaker share of time. Output per speaker: `rol`, `nombre` (or null), `frase`, `frase_segundo`, `certeza`, and
  `autor_existente` (id from the list or null). Structured output validated with Zod. A sure name (or a sure existing
  author, by name or alias) must appear, accent and case insensitive, in the voice's introduction phrase, its own start
  or an introduction cue of the recording; otherwise its certainty drops to `media`.
- Assignment (`lib/dominio/biblioteca/voces.ts`, pure):
  - `coni`: Coni's author; confirmed only with `alta` certainty, otherwise proposed with her author as the suggestion.
  - `publico`: confirmed, no author; its claims are dropped before embeddings and not saved (only for voices Claude
    marks as público; a voice Coni turns into público keeps its claims without author).
  - `alta` certainty and (`autor_existente` or a name said in the talk): confirmed; a new name creates the author
    (`crear_autor` semantics, tipo `persona`).
  - Anything else: `propuesta`, `autor_id` null. Without a name, `nombre_propuesto` is «Expositor N de <evento>» (or «de
    este material» without event), N counting expositores in order of first appearance.
- Claims: `voz_id` from `ubicacion.hablante`; `autor_id` from a confirmed voice, else null. Claims of a public voice are
  dropped before insert. Claims without `hablante` (none expected) take the material author.
- A reprocess that hears a single speaker deletes the material's old voices.
- Reprocessing keeps Coni's confirmations: a voice already `confirmada` by Coni (`confirmada_en` set by `confirmar_voz`)
  keeps its author and role when the new run proposes the same `etiqueta`.

### Material detail (`app/(app)/biblioteca/materiales/[id]/`)

Section «Voces» (only when the material has voices): one row per voice, ordered by first appearance: proposed name or
author, role, introduction phrase with its minute, number of claims, state. A proposed voice with a heard name shows «Confirmar» (one tap:
creates or reuses the author with the proposed name and keeps the role) and «Cambiar» (`SelectorDeAutor` plus a role
choice); one with a placeholder name shows only «Elegir quién habla», which opens the same editor (the action never
creates an author from a placeholder). A confirmed voice shows «Cambiar». A voice Claude took for the audience that Coni
turned into a person shows «Sus ideas no se guardaron. Reprocesa el material para recuperarlas.» Same placement on phone and in the desktop column; the desktop side panel of
the library shows «N voces por confirmar». The library list marks materials with «N voces por confirmar».

### Not in 5b-2

Weekly confirmations on Inicio, the multi-author «Fuente:» line and «Escuchar» (5d); Gemini (5c); pasted-transcript
voices (after 5c); reprocessing old materials (5e).

## Errors

Spanish `Falla` messages: «Elige quién habla en esta voz.», «Esa voz ya no está. Recarga la página.», «Ese autor ya no
existe. Elígelo de nuevo.». A Claude answer that fails validation fails the step like the other paid steps (retry pays
only what is missing).

## Tests (first)

- Integration: only Coni confirms; the author trigger no longer touches claims with a voice; a claim with null author is
  absent from the engine data, the backing and themes; confirming a voice brings its claims in; confirming as public
  keeps its claims without author and naming a person later gives them the author; merging authors moves voices; deleting an author returns its voices to `propuesta`; reprocessing
  keeps a confirmed voice.
- Unit: assignment table (each role and certainty, name or not, with and without event); Claude request snapshot and
  answer validation; single-speaker material keeps today's path; claims dropped for public.
- E2E (phone + desktop, axe): a seeded material with three voices (one confirmed, one proposed, one public); confirm the
  proposed one and see the count drop; change a voice's author.

## Rollout

`supabase db push` (one migration: new table, nullable column, trigger change) → merge → Trigger prod + staging deploy.
