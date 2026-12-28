# Change 8a-1: upload a folder (issue #27)

First part of change 8 (Coni's request, `docs/pedido-coni-2026-10-31/pedido-original.md`, from L.3575; card in
`fichas.md`). The draft there is a source of requirements, not code to copy.

- **8a-1 (this spec):** choose a folder, review it on Coni's computer, see the cost, upload it. Its own queue.
- **8a-2:** follow the batch: progress, pause, cancel, retry what failed, stop at 20% over the estimate, final summary.
- **8b / 8c:** audio links and podcasts / Instagram Reposts. Keys, the classification card and `destino` belong there.

Left for later, with Federico's OK (28-12-2026): the half-price mode (fits 7b), the order by interest, and detecting
the author of each file.

## What exists today (read in the code and in production, 28-12-2026)

- One upload is one material. Images are capped at 20 by the form, the database and `claveMaterial`.
- The production library has 6 materials, all YouTube links: US$ 1.32 in total, US$ 0.58 of it for claims. That second
  figure is what 7b would pay again, about US$ 0.10 per material, so 8a does not wait for 7b.
- One claims request costs US$ 0.037 on average (156 paid, 0.011 to 0.074). Claims take one request per 12,000
  characters.
- `barrerMaterialesAbandonados` deletes any material queued for over 6 hours that no run took. It cannot tell an
  unconfirmed upload from a confirmed one that is waiting its turn.
- `procesar-material` runs two at a time on the default machine: **0.5 GB of memory**. It loads the whole file in
  memory, although the form accepts 2 GB. Two short videos have been paid in production; no long one has.
- `extraerVideo` reads one frame per second, without a cap after removing repeated ones. Twenty frames cost about
  US$ 0.13, so an hour of video in constant motion could reach about US$ 23.
- `extraerImagenes` downloads and converts every image before reading the first group of 20.
- `asignarATemas` reads a topic's centroid, moves it and writes it back. Two materials finishing together can lose one
  of the moves. New topics are only formed by the nightly maintenance, one run at a time, so they are not duplicated.

## Decisions

1. The review runs in the browser, before anything is uploaded. A document that looks like a patient's never leaves
   the computer unless Coni says it is not one.
2. Coni picks the author, for the batch and for any group of files.
3. Images of one subfolder are one material, up to 200. Every other file is its own material.
4. Duplicates are found by file fingerprint and normalized link, for single uploads too, with «Subir igual».
5. A folder uses its own task and queue. Single uploads never wait behind it.
6. **New, to confirm when this spec is reviewed:** at most 200 different screens are read per video, spread evenly over
   its length. That caps the screen reading at about US$ 1.27 per video. It also applies to single uploads.

## The flow

Route `/biblioteca/subir/carpeta`, linked from «Subir material» as «Subir una carpeta». It is a separate screen; the
existing form is already 632 lines and only gains the link, the duplicate notice and the higher image cap.

1. **Choose.** A directory input. Where the browser has none, the same button picks several files.
2. **Answer once.** Role, author, event and the no-patients declaration, with the existing selectors.
3. **Review.** Four groups, each with its count:
   - «Listos para subir».
   - «Ya los subiste»: with the date, out by default, «Subir igual». A failed one links to its material to retry it.
   - «Revisa estos»: out until Coni opens each one and chooses «No es de pacientes».
   - «No los voy a subir»: with the reason.
4. **Correct.** Select files and change author, event or role together.
5. **Cost.** A range, split in audio and video, documents, and images. If the maximum exceeds what is left this month,
   it says so. The monthly limit still stops the processing; what is missing waits with «Reintentar».
6. **Upload.** Two materials at a time. Each one starts processing as soon as it is confirmed.

While uploading, the screen asks to stay open and the browser warns before leaving. One failed file does not stop the
others; they are listed at the end with «Reintentar los que fallaron». An expired session or a Biblioteca pause stops
the loop and says why. Choosing the same folder again continues: what was confirmed appears as already uploaded, and an
unconfirmed half-upload does not count.

### Review rules

| File | Result |
|---|---|
| Hidden, `Thumbs.db`, `desktop.ini`, empty, unknown extension | Not uploaded |
| Over 2 GB, or a PDF over 300 pages | Not uploaded; it says to split it |
| PDF without text (scanned) | Not uploaded; the app cannot read it today either |
| PDF, Word or text file that cannot be opened (damaged, password) | Not uploaded |
| Same content twice in the folder | One goes in; the other is listed as repeated |
| Patient signal | «Revisa estos» |

The title of each material is its file name without extension, or the subfolder's name for images. Images follow the
natural order of their names («2» before «10»). A subfolder with more than 200 is split in parts of 200.

### Patient signals

- **Always held:** a RUT with a valid check digit, in the text or the file name.
- **Held only next to a person's data** (within 300 characters): «ficha clínica», «anamnesis», «epicrisis», «motivo de
  consulta», «informe psicológico». Person's data: a «Nombre:» or «Paciente:» label followed by a name, a birth date, a
  phone number or an email.
- **File name:** those same terms, or «paciente», are enough.

The reason and the page are shown on screen only. The fragment is never stored, logged or sent. The screen states that
audio, video and images are checked by name only, so there the protection is her declaration. This is a help, not a
guarantee, and the text must not promise more.

## Browser pieces

Pure modules in `lib/dominio/material-de-lote/`, each with its own unit tests: `clasificar`, `agrupar`,
`senales-de-paciente`, `estimar`, `enlace-normalizado`.

- **Fingerprint:** SHA-256 in a Web Worker, reading the file in pieces. `crypto.subtle` needs the whole file in memory,
  so an incremental library is needed. Candidates: `@noble/hashes` (no WebAssembly) and `hash-wasm`. The first task
  measures both with a 2 GB file; the page must stay responsive.
- **Text:** `unpdf` and `mammoth`, loaded only on this screen, one document at a time. The 300-page rule is shared
  with the server.
- **Duration:** the metadata of a media element. When the browser cannot read it, the cost line says «sin duración» and
  the range uses the size.

### Estimate

| Part | Minimum | Maximum |
|---|---|---|
| Transcription | hours x price in `ajustes` | the same |
| Screens of a video | 1 group of 20 | 200 screens |
| Images | `estimarLectura` per group of 20 | the same |
| Claims, per 12,000 characters | US$ 0.011 | US$ 0.074 |
| Voices, audio and video | 0 | `estimarVoces` for its largest case |

The two claims figures are the lowest and highest real charges so far. The characters of an audio come from its duration
with one constant, measured in the plan from the stored transcripts. `estrategia` uses `estimarFicha` instead of claims.

## Database

One additive migration.

- **`lotes`:** role, author, event, declaration time, minimum and maximum estimate, breakdown, number of files and of
  duplicates, who and when. RLS: Coni reads; it is written only through a function.
- **`materiales`:** `lote_id`, `huella`, `enlace_normalizado`, `confirmado_en`, `repetido_aceptado_en`,
  `aviso_pacientes_revisado_en`.
- **`materiales_archivos`:** `huella`; `orden` up to 200, and the key pattern to match, in the database and in
  `claveMaterial`.
- **`buscar_repetidos(huellas, enlaces)`:** the matches with their material, title, date and state. Called in groups of
  500.
- **`registrar_material(...)`:** the one door for single uploads, links and folders. In one transaction it requires
  Coni and the declaration, refuses a duplicate unless accepted, and creates the material, its files and its event.
- **`poner_material_en_cola`:** also stamps `confirmado_en`, and checks duplicates again.

**What counts as a duplicate:** a confirmed material that is not marked to delete, failed ones included. For images the
check is per photo: with 3 new photos in a known folder, only those 3 go in. Two partial unique indexes (fingerprint and
link) back this for single files; photos are checked inside the functions under one advisory lock, which also covers two
tabs. A duplicate found at confirmation deletes the new material and its files and is reported as already uploaded.

**«Deshacer» of a deletion** after uploading the same file again would break the index: the restored material gets
`repetido_aceptado_en`.

**Backfill:** `confirmado_en` for every material a run already took or that has a reason; `enlace_normalizado` for
YouTube links. Staging holds copies, so only the oldest of each link stays unmarked and the rest get
`repetido_aceptado_en`; otherwise the index would not build.

**Ingesta** still inserts directly and confirms through `poner_material_en_cola`. Its grants stay and its materials have
no fingerprint, so they are not compared by file.

## Processing

- **`procesar-material-de-lote`:** a second task with the same work, its own queue of two, and its own chained run. A
  separate task instead of a queue override: Trigger.dev leaves a run pending when no deployed task declares the queue.
  «Reintentar» on one material uses the normal queue, because Coni is waiting for it.
- **Files on disk:** the original is streamed from R2 to the machine's disk, and `ffmpeg` and `ffprobe` read it there.
  An uploaded audio is converted to the same small MP3 a video already uses. Both tasks move to `medium-1x` (2 GB of
  memory, 10 GB of disk).
- **Images:** 20 at a time: download, convert, read, release. The time left is checked before each group.
- **Video frames:** the cap of 200, applied after removing repeated ones. Frames stay on disk until they are read.
- **Topics:** after assigning, each touched topic is recalculated in the database, locking its row first.

## Sweep and rescue

- The sweep deletes only materials with `confirmado_en` null, plus its current conditions.
- A confirmed material with no run for 24 hours is not deleted: it gets a reason and offers «Reintentar». If its run
  starts later, the claim is still taken once, and taking it clears the reason.

## Tests

- **Unit:** the five modules; the RUT check digit; a psychology book that says «anamnesis» and is not held; a clinical
  record that is.
- **Database:** duplicates (file, photo, link, accepted, unconfirmed, deleted, restored, two at once), permissions, the
  declaration, the backfill with repeated links, the sweep and the rescue, two topic assignments at once.
- **Task:** a file larger than the memory given to the test, 45 images read in 3 groups, a video over the cap.
- **E2E, phone and desktop:** Coni's example (45 images and 3 videos), a held file, a repeated folder, a failed file and
  its retry. Desktop measured at 768, 1024 and 1280, using the full width.
- **Staging, real and paid in cents:** a small folder; then one long video of about 1.5 GB to prove the disk change.
  Its cost is estimated and reported before running it.

## Rollout

1. Migration, after a dry-run that shows only this one.
2. Merge, then check the Vercel deploy.
3. Trigger production deploy, with Federico's OK. Until then a folder's runs wait in «Pending version», and the old
   sweep could still delete them after 6 hours, so the deploy goes the same day and the link to the new screen stays
   hidden behind a constant until it is done.
4. The data register (change 26) gets the fingerprint and the batch, if its text does not already cover them.

## Risks

1. **Hashing 2 GB in the browser.** Measured first. If it is too slow, files over a size use a fingerprint of their size
   and several pieces, stored as a different kind so it is never compared with a full one.
2. **False patient alarms.** Tuned with real public books and papers before the screens are built.
3. **Phones.** Locking the screen can cut an upload. The screen says so, and choosing the files again continues.
