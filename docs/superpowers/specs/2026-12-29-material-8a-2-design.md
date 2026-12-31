# Change 8a-2: follow a folder (issue #27)

Second part of change 8. 8a-1 (`2026-12-28-material-8a-1-design.md`) uploads a folder; this one follows it. Coni's
request: `docs/pedido-coni-2026-10-31/pedido-original.md`, change 8, points 5, 7 and 8. Design approved by Federico on
29-12-2026, including that cancelling deletes what did not finish.

Out: debates in the summary (2b and 2c are on hold), the half-price mode, and processing only the PDFs first.

## What exists today (read in the code, 29-12-2026)

- A `lotes` row keeps the answers, the estimate and two counts. It has no state and no screen: when the upload ends,
  «Ver mi Biblioteca» leads to the general list.
- Every paid step goes through `pagarPaso`, which calls `verificar` first and stores its result, so a run that stops
  between two steps loses nothing it paid.
- The spend of a material is found only by its key, `material:<id>:<step>:<uuid>`. Once the material is deleted,
  nothing links that spend to its folder.
- A material `procesando` with a `motivo_fallo` already reads «En pausa», is skipped by the rescues and offers
  «Reintentar».
- Topics are formed by the ten-minute maintenance, not only at night as the 8a-1 spec says. The production test of
  29-12 showed it: a topic was born two minutes after the upload.

## Decisions

1. **The state lives in the database** and the tasks ask before each paid step. Pausing the Trigger.dev queue was
   discarded: it would stop every folder at once.
2. **Pause** stops before the next paid step. **Seguir** reuses what was paid.
3. **Cancel** keeps what is ready and deletes the rest, failed ones included, with «Deshacer». Otherwise the same
   folder could not be uploaded again: the app would answer «Ya lo subiste». The question says how many go, and that
   what was already spent on them is lost.
4. **Brake:** when the confirmed spend goes over 1.2 times the maximum of the estimate, the folder pauses and Coni is
   told. **Seguir** raises the ceiling to what is spent plus the larger of 20% of the maximum and US$ 1.
5. The brake may be exceeded by the steps already running (two materials at a time). The monthly limit is untouched.
6. The summary is worked out when it is read, never stored, so it is right after a retry or a new topic.

## States

Dates in `lotes`, and one pure function that reads them (`estadoDeLote`):

| State | When |
|---|---|
| `cancelado` | `cancelado_en` |
| `pausado` | `pausado_en`, with `motivo_pausa` `coni` or `desvio` |
| `terminado` | `terminado_en` |
| `subiendo` | the upload was not closed |
| `procesando` | anything else |

A folder ends when its upload is closed and no material is working or waiting: each one is ready, failed or stopped
with a reason. Retrying opens it again.

**The upload is closed** by the screen when its loop ends, with how many could not go up. If the tab was closed, the
ten-minute maintenance closes it: no unconfirmed material left and nothing new for 30 minutes. A material registered
later opens it again.

## Database

One additive migration.

- **`lotes`:** `subida_cerrada_en`, `sin_subir`, `pausado_en`, `motivo_pausa`, `cancelado_en`, `terminado_en`,
  `tope_usd` (1.2 times the maximum by default). Existing rows are closed and finished.
- **`gastos.lote_id`:** set by a trigger on insert from the key, only while the folder has not ended or been cancelled.
  It survives the deletion of the material. Reprocessing a material of a finished folder does not count for it.
- **Coni's functions:** `cerrar_subida_de_lote`, `pausar_lote`, `seguir_lote`, `cancelar_lote`,
  `deshacer_cancelacion_de_lote`, `reintentar_lote`. `seguir_lote` and `reintentar_lote` answer the materials to start.
- **The task's functions** (`service_role`): `revisar_lote(material)` says whether it may go on and applies the brake;
  `soltar_material_de_lote(material, corrida)` releases it; `terminar_lote(lote)`.
- **Changed:** `registrar_material` and `poner_material_en_cola` refuse a cancelled folder, and the second one stamps the
  pause on a material confirmed while paused; `reintentar_material` refuses while its folder is paused and opens a
  finished one. Signatures stay, since Ingesta calls two of them.
- **`avisos`:** the kind `lote_en_pausa`.

**Lock order, always:** the duplicates' advisory lock, the folder, its materials. A trigger that ended the folder from
a material's update would take them backwards and could deadlock with a pause, so the task ends the folder in its own
call after the material is saved, and the maintenance does it again as a net.

**A race to hold:** Coni taps Seguir while a run is stopping. `soltar_material_de_lote` looks at the folder again under
its lock; if it is no longer paused, it releases the material without a reason and the task starts a chained run.

**Undoing a cancellation** brings back the materials marked by it and leaves the folder paused: nothing is spent until
she taps Seguir. It works while the rows exist (the maintenance deletes a minute after the mark).

## Processing

- `procesarMaterial` asks before taking a material, and `verificar` before each paid step.
- A run that finds the folder paused ends without error, spend or email. The runs still queued do the same, for free.
- Seguir and Reintentar start one run per material in the folder's queue, in one batch call, each with a new attempt.
  A run left from before and the new one cannot both work: the claim on the material is still taken once.
- Those that could not be started get a reason and offer «Reintentar».
- **The brake's notice** is sent by the ten-minute maintenance only, once per pause. One sender and no race, at the cost
  of up to ten minutes.

## Screens

- **`/biblioteca/carpetas/[id]`**, the folder. Title: «Carpeta de {autor}» and its date (no file name is stored).
  - Counts: listos, en proceso, en espera, con problemas. Spent against the estimated range.
  - Buttons by state: Pausar or Seguir, Cancelar, «Reintentar los que fallaron».
  - Materials with their state and reason, each one linking to its page.
  - When it ends, the summary first: ideas by topic and by author, topics born since the upload, ideas without a topic
    yet, real cost against the estimate, how many were already there, how many could not go up, and those with problems.
- **`/biblioteca/carpetas`**, the list, newest first. A folder with no materials left is not shown. The notice leads here.
- **Biblioteca:** one line while a folder is working or paused, leading to it.
- **Upload:** «Ver cómo va» replaces «Ver mi Biblioteca» when it ends. Cancelling from another tab stops the loop.
- **A material of a paused folder** says so and links to the folder instead of offering «Reintentar».
- «en tu computador» becomes «en tu dispositivo».

It refreshes every 10 seconds while something works, like the Biblioteca. Desktop uses the full width, measured at 768,
1024 and 1280.

## Tests

- **Unit:** the state, the brake's text, the counts, the summary's grouping, the buttons by state.
- **Database:** permissions; the spend's folder, also after deleting the material; the brake at exactly 1.2 times and just
  over; two runs reaching the brake together; pausing while confirming; Seguir while a run stops; cancel, undo and
  uploading the same folder again; retrying with an unconfirmed duplicate; the closed tab.
- **Task:** a folder paused between two paid steps pays neither twice; a queued run of a paused folder spends nothing; a
  cancelled one leaves no email.
- **E2E, phone and desktop:** pause and continue, cancel and undo, retry, the brake, the summary.
- **Staging, paid in cents and with Federico's OK:** pause a small folder halfway, continue, and compare `gastos`.

## Rollout

Migration, Trigger, app: the buttons must not exist before the task that obeys them. The old task works with the new
database. Migration, merge and Trigger wait for Federico's OK.

## Risks

1. **A pause is not immediate.** A long transcription already sent ends and is charged. The screen says «Terminando lo
   que ya empezó».
2. **A low maximum trips the brake.** A video with almost no speech has its screen read, which the estimate leaves out on
   purpose. The pause explains the figures and Seguir is one tap.
3. **Reprocessing one material while its folder still works** counts for the folder. Rare, and at worst it asks early.

## Deviations while building it (29-12-2026)

1. **A definitive failure does not end the folder at once.** The maintenance does it within ten minutes.
2. **If the new runs cannot start**, the folder goes back to paused and says so, instead of giving each material a
   reason: one state she already knows and one button.
3. **The cost of a folder leaves out grouping its ideas into topics** (about US$ 0.007 in the production test). That
   step works for the whole Biblioteca and belongs to no material.
4. **The materials with problems come first**, in their own list, whatever the state of the folder.
5. **Technical reasons are replaced** by «No pude procesar el material. WAV ya está revisando.»; the original stays
   under «Detalle para WAV» of the material.
6. **«Ver mi Biblioteca» stays** when every file was already there: that folder has nothing to follow.
7. **The Biblioteca has a link to the folders**, so a finished one can be opened again.
8. **A confirmation that arrives after the deletion of a cancelled folder** may answer «No encontré ese material» for that
   file; the loop stops at the next one.
9. **A material she reprocesses leaves its folder's rules** (`materiales.reprocesado_en`): the pause, the brake and the
   cancellation no longer reach it, and its spend is not the folder's. Found in review: without it, reprocessing in a
   cancelled folder dropped the ideas and left the material stuck.
10. **A run that arrives after its folder ended opens it again**, so its spend, the brake and «Pausar» still hold.
11. **An upload the maintenance had to close says so**: «La subida se cortó: puede que falten archivos.»
12. **Rollout:** migration, Trigger and merge back to back, with no folder open. In between, a brake would store a kind
    of notice the old app does not know, and Inicio would fail.
13. **Ideas without a topic promise nothing**: «Un tema se forma cuando varias ideas hablan de lo mismo.» The paid
    staging test left 5 of 9 loose after the grouping, so «en unos minutos» was not always true.
