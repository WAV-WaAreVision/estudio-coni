# Change 5d: «Escuchar», the «Fuente:» line with the event, and one weekly review batch (design)

Issue #20 (change 5). Parts: 5a (live: speakers and minutes), 5b-1 (live: events), 5b-2 (live: voices and author per
claim), 5c (retired by #166: YouTube from the pasted transcript), 5e (live: the 189 symposium claims attributed),
**5d (this: the last part)**. Source: `docs/pedido-coni-2026-10-31/pedido-original.md`, change 5, points 5, 7 and 11.
TRASPASO, section 5b-2, «Fuera de 5b-2», lists exactly these three pieces.

## Decisions (Federico, 2026-12-16)

- One spec, three PRs in this order: **5d-1 «Escuchar»**, **5d-2 «Fuente:» with the event**, **5d-3 one weekly batch**.
  5d-3 uses 5d-1's player; 5d-2 is independent of both.
- «Escuchar» covers both cases now: YouTube opens at the second; an uploaded audio or video plays the exact fragment
  inside the app.
- One weekly batch of **at most 5 items in total**, voices first, then tags, on the existing review page, with one line
  in Inicio. Not two batches, not a plain counter.
- At rollout of 5d-2, Claude creates the symposium's `fuentes` row and assigns it to the 6 materials, with Federico's OK
  at that moment (a production write).

## Today (production, 2026-12-16)

- 189 claims, all from the 6 AI4MH symposium videos (YouTube, pasted transcripts). All 189 have `voz_id`, an author
  and `ubicacion.segundo`.
- 32 voices: 26 confirmed, **6 proposed** (moderators, certainty low or medium). Claims of a proposed voice keep the
  institution «Stanford AI for Mental Health» as author (5e apply rule); `confirmar_voz` moves them to the confirmed
  person (`20261210000100_voces.sql:101-103`) or nulls them for «público» (`:90-92`).
- `fuentes` is **empty**; no material has `fuente_id`. The 6 materials have `anio` null; their titles end in
  «- AI4MH Symposium 2026».
- No uploaded audio or video material exists yet.
- The «Fuente:» line: `lineaDeFuente` (`lib/dominio/fuente.ts:42`) names up to 2 sources as «Autor · Título (año)»,
  then «y N más». `respaldo_de_idea` (latest `20261208000500_respaldo_taller.sql`) builds
  `fuente = {autor, titulo: materiales.titulo, anio: materiales.anio}` with an inner join on `autores`.
- Hashes: gate 1 formula 3 hashes `huellaDeRespaldo` (`lib/dominio/respaldo.ts:49`), which appends the `fuente` fields
  only when present. Gate 2 hashes the caption, which already contains the line baked at production
  (`lib/produccion/producir.ts:91`, `lib/produccion/carrusel.ts:65`). Signed pieces hash their own frozen
  `piezas.respaldo` / `carruseles.respaldo`.
- Weekly batch (6c-2, `20261114000900_lote_de_etiquetas.sql`, refilled by `20261203000100_listas_editables.sql:581`):
  `lotes_de_etiquetas (semana unique)` and `lote_de_etiquetas_items (posicion 1..5)`; Coni's first read of the week
  builds it through `lote_de_la_semana()`. Inicio shows `lineaDeEtiquetasPorRevisar`
  (`lib/dominio/biblioteca/lote-de-etiquetas.ts:71`); the page is `/biblioteca/etiquetas/revisar`.

## 5d-1 «Escuchar» at gate 1

### Data (no migration)

- New reader `momentosDelRespaldo(db, ids)` in `lib/datos/`: given the claim ids of the frozen backing, returns one
  `Momento` per claim that has a time, in the backing's order:
  `{ afirmacionId, autor, desde, hasta | null, origen }`, where `origen` is
  `{ tipo: "youtube", enlace }` when `materiales.origen_url` is a YouTube address (`idDeVideo` not null), or
  `{ tipo: "archivo", materialId }` when the material is `audio` or `video` with `archivo_clave`.
- `desde` is `ubicacion.segundo`; `hasta` is `ubicacion.hasta` when present. A claim with `{ pagina }`, `{ imagen }` or
  no readable location yields no `Momento`. `autor` is the frozen backing's `autor` (what Coni signs), not a fresh read.
- Audio and video materials have one file, and their seconds count from its start (`lib/ingesta/procesar.ts:487-503`):
  no offset.
- The frozen backing is read only: no column, hash or signature changes.

### Action

- `urlDelFragmento(materialId)` in `lib/acciones/`: Coni only, `exigirMaterialVisible`, then
  `Almacen.urlFirmada(archivo_clave, 600)`. Same checks as «Descargar el texto original» (`pedirTextoOriginal`,
  `lib/acciones/biblioteca.ts:404`). A missing object or a deleted material returns the error
  «Este fragmento ya no está disponible».

### Screen

- Reel gate 1 (`app/(app)/guion/[id]/pantalla-guion.tsx`) and carousel gate 1 (`pantalla-carrusel.tsx`): under the
  «Fuente:» line, a block «Escuchar antes de firmar» with one row per `Momento`: «▶ Kilian M. Pohl · 10:21»
  (minutes:seconds; hours as h:mm:ss).
- YouTube row: a link to `enlaceAlSegundo(enlace, desde)` in a new tab.
- File row: a button; on tap it asks for the signed URL, plays from `desde` and pauses at `hasta`, or 30 s after
  `desde` when there is no `hasta` (a segment's maximum length, 5a). A video file plays the same way, sound only. One row
  plays at a time.
- No backing (an idea of her own) or no `Momento`: no block.

### Not in 5d-1

- «Escuchar» on the idea card and in the Biblioteca: Coni asked for it at gate 1 only.

## 5d-2 the «Fuente:» line with the event

### Data (one migration)

- `Fuente` gains an optional `evento?: { nombre: string; anio: number | null }`.
- `respaldo_de_idea` is replaced: `left join public.fuentes fu on fu.id = m.fuente_id`; when present, each claim's
  `fuente` carries `evento = {nombre: fu.nombre, anio: fu.anio}`. Everything else stays as it is.
- The live idea card (`lib/datos/banco.ts:63`) reads the event with the same join.
- `huellaDeRespaldo` appends `evento.nombre` and `evento.anio` after the existing `fuente` fields **only when
  `evento` is present**. A backing without it hashes exactly as before, so every signed piece keeps its hash.

### Format (`lineaDeFuente`)

1. Group the third-party sources: claims whose `fuente` has an `evento` group by event; a source without an event is
   its own group, keyed as today (autor, título, año).
2. Describe each group:
   - Event with person authors (`esPersona`), in order of first appearance: 1 → «María Pérez, en el Simposio X (2025)»;
     2 → «María Pérez y Juan Soto, en el Simposio X (2025)»; more → «María Pérez, Juan Soto y 2 más, en el Simposio X
     (2025)».
   - Event with no person author (only an institution): «Simposio X (2025)».
   - No event: «Autor · Título (año)», as today.
   - Year: the event's, else the material's; none → no parentheses (never guessed).
3. Join groups as today: up to 2 named with «; », then «y N más»; «Fuente:» for one group, «Fuentes:» for several.
4. Coni's own stance: unchanged («De Coni» on screen, no line in the caption).

- The LinkedIn writer receives the same per-group descriptions (`fuentesCitadas`), so the text never contradicts the
  line.
- Old signed pieces have no `evento` and keep their old line, hash and baked caption.

### Production data at rollout (Federico's OK at that moment)

- Insert into `fuentes`: nombre «AI for Mental Health Symposium», organizador «Stanford Medicine», anio 2026.
- Set `materiales.fuente_id` on the 6 AI4MH materials.
- Expected lines: «Fuente: Kilian M. Pohl, en el AI for Mental Health Symposium (2026)»; with three speakers
  «Fuente: Kilian M. Pohl, Jane P. Kim y 1 más, en el AI for Mental Health Symposium (2026)»; with only the
  institution (claims of a still-proposed voice) «Fuente: AI for Mental Health Symposium (2026)».

### Not in 5d-2

- Instagram-post sources (change 8) and «texts never name authors» (change 18).

## 5d-3 one weekly review batch

### Data (one migration)

- New table `lote_de_voces_items (lote_id references lotes_de_etiquetas on delete cascade, posicion smallint 1..5,
  voz_id references voces on delete cascade, primary key (lote_id, posicion), unique (lote_id, voz_id))`, RLS read for
  Coni and WAV like `lote_de_etiquetas_items`.
- `llenar_lote_de_etiquetas(p_lote, p_semana)` is replaced: first it inserts up to 5 voices into
  `lote_de_voces_items` (positions 1..k), then up to `5 - k` tags into `lote_de_etiquetas_items` (positions k+1..5).
  Positions are unique across both tables for a batch.
- Voices that enter: `estado = 'propuesta'`, material visible; ordered by `afirmaciones` desc, then `creada_en`, then
  id.
- New `voces_de_la_semana()` returns `(posicion, voz_id, hecha)` for the current week, with `lote_de_la_semana`'s
  permissions (Coni or WAV; anyone else `solo_coni`); it reads the batch, never builds it. `hecha` = the voice is
  `confirmada` now, whichever screen confirmed it. `lote_de_la_semana()` keeps its signature and still builds the
  batch on Coni's first read; the page calls it first.

### Screen

- Inicio: one line counting the batch's pending items (voices plus tags): «Tienes 5 cosas para revisar» /
  «Tienes 1 cosa para revisar»; it replaces «Tienes n etiquetas para revisar». Nothing pending: no line, as today.
- `/biblioteca/etiquetas/revisar`, titled «Para revisar esta semana»: a section «Quién habla» first, one card per
  voice with the proposed name, the material's title, the phrase where they were introduced with «Escuchar» at
  `frase_segundo` (5d-1's row), and Confirmar / Cambiar, the same controls as the material's «Voces»
  (`voces-del-material.tsx`, `confirmarVoz`). The tags follow, as today. Progress and «Listo por esta semana. El
  próximo lote llega el lunes.» count both.
- Confirming needs no rerun: `confirmar_voz` already moves the voice's claims to the author, or out of the backing for
  «público».

### Production effect

- Next Monday's batch holds 5 of the 6 proposed voices; the sixth comes the week after. Tags fill any free slot.

## Errors

- Signed URL fails (deleted material, missing object, R2 down): the row says «Este fragmento ya no está disponible»;
  gate 1 keeps working.
- A claim id of the frozen backing no longer exists (claim deleted): no row for it.
- `voces_de_la_semana` called by neither Coni nor WAV: `42501 solo_coni`.
- A voice confirmed or deleted between the batch build and the tap: the card shows it done or disappears; `confirmar_voz`
  already refuses a confirmed voice.

## Tests (first)

- Unit:
  - `momentosDelRespaldo`: YouTube, file, claims without a second and a missing claim.
  - The fragment's end at `hasta` or 30 s, and the minute format (including h:mm:ss).
  - `lineaDeFuente`: 1, 2 and 3+ speakers with an event, an institution only, no event, no year, several groups and
    «y N más».
  - `huellaDeRespaldo` without `evento` equals the pre-5d hash, using a signed-piece fixture.
  - The Inicio line, singular and plural.
- Integration:
  - `urlDelFragmento` refuses non-Coni users and deleted materials.
  - `respaldo_de_idea` with and without `fuente_id`.
  - The batch: voices first, never more than 5 in total, positions unique, a voice confirmed elsewhere counts as done,
    an empty week stays empty, and the permissions.
- E2E:
  - A reel's gate 1 shows «Escuchar» with the YouTube link at the second.
  - Coni confirms a voice from the batch and Inicio's number drops.

## Rollout

- 5d-1: merge (no migration, no Trigger).
- 5d-2: `db push` (the `respaldo_de_idea` migration), merge, Trigger deploy with Federico's OK (production and the
  carousel freeze the backing in Trigger, whose deployed zod strips the unknown `evento`), then the `fuentes` insert
  and the 6 `fuente_id` updates with Federico's OK.
- 5d-3: `db push`, merge. No Trigger.
- After 5d-3, #20 closes.
