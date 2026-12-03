# Change 6d · Edit the closed lists

Part of change 6 (#21) of Coni's request of 2026-10-31 (`docs/pedido-coni-2026-10-31/pedido-original.md`, change 6,
point 5: «Listas editables y con versión: agrego, fusiono o retiro valores con fecha. Cada término sugerido que acepto o
descarto entrena el vocabulario»; and the general rule «nada se aplica solo: la app propone y yo apruebo»). 6a (lists as
data in `versiones_de_vocabulario`), 6b, 6c-1, 6c-2, 6c-4 and 7a are in production. 6c-3 waits for real corrections.

Decisions taken with Federico on 2026-12-03:

- **Fusing** a value moves every existing mark, hook type, `tipo` or `evidencia` that has it to the target value.
- **Retiring** a value leaves the existing marks as they are, shown as «retirado», and sends them to Coni's weekly batch
  (6c-2) to reclassify. New extractions no longer see the value.
- **Only Coni publishes.** WAV (maintainer) can prepare a draft.
- **«Lo que no calzó»** (the `otro` / `otra` marks with their phrase and reason) is the suggested-terms inbox: Coni can
  create a value from them, assign them to an existing value, or accept «otro» as right.

Production on 2026-12-03 (read only): 8 list versions, all `vigente`, never edited. 88 marks are `otro` / `otra`, each with
a reason (for example problema Instagram «Depresión posparto y ansiedad de crianza», reason «ningún dolor de Instagram
cubre la salud mental materna»). 0 corrections.

## Data (one migration)

- `versiones_de_vocabulario.cambios jsonb not null default '[]'`: the operations of a draft, in order, each
  `{ "accion": "agrega" | "edita" | "retira" | "fusiona", "valor": text, "destino": text | null }`. `valores` keeps
  holding the whole resulting list (6a shape, with `"retirado": true` for retired values), so readers do not change.
- A value's `valor` key never changes once it exists; editing touches `etiqueta`, `descripcion` and, for emotions,
  `grupo` and `activacion`. A new `valor` is a slug made from the label and unique in the list.
- Draft: at most one `propuesta` per (lista, red) (partial unique index), created from the vigente version on first edit.
- Functions (security definer, `search_path = ''`):
  - `guardar_borrador_de_lista(p_lista, p_red, p_valores jsonb, p_cambios jsonb, p_motivo)`: Coni or maintainer. Creates
    or replaces the draft. Validates: shape (6a check), fused value and target both in the list, target not retired,
    no fusion chains, `otro` / `otra` / `sin_clasificar` / `informativa` cannot be retired or fused.
  - `descartar_borrador_de_lista(p_lista, p_red)`: Coni or maintainer; deletes the draft.
  - `publicar_lista(p_lista, p_red)`: Coni only (`42501 solo_coni_publica`). In one transaction: the vigente version
    becomes `anterior`, the draft becomes `vigente` with `aprobada_en = now()`; for each `fusiona` it updates every
    `afirmacion_marcas` row of that list and network (`valor`, `version_id` new), `ganchos.tipo` (gancho list),
    `afirmaciones.tipo` or `afirmaciones.evidencia` (tipo / evidencia lists), and writes one `correcciones_de_etiqueta`
    row per changed tag with `accion = 'corrige'` and `por_que = 'Fusión al publicar la lista <nombre>'`. Returns how
    many tags each operation moved.
  - `volver_a_version(p_version_id)`: Coni only. Approves an older version again (the current one becomes `anterior`).
    Marks moved by a fusion stay moved (written in the confirmation text).
  - `asignar_otro(p_marca_id, p_valor)`: Coni only. Moves an `otro` / `otra` mark to a vigente value, same as
    `corregir_etiqueta` (6c-1 log, `origen = 'coni'`). «Otro está bien» reuses `confirmar_etiqueta`.
  - A value created from «Lo que no calzó» is an `agrega` in the draft plus the list of mark ids to assign; on
    publication those marks move to the new value through the same path as `asignar_otro`.
- 6c-2 batch: new motive `retirado` (check constraint and selection): a mark whose value is retired in the vigente list,
  not Coni's, on a visible claim. Order: after `otro`, before `gancho`.
- 6c-1 functions keep rejecting retired values as a correction target.

## Screens

- **Ajustes › Listas** (`/ajustes/listas`): the 8 lists (tipo, evidencia, público, dolor, emoción, gancho; público and
  dolor per network). Each list page shows its values with label, description and how many tags use each; emotions
  grouped by grupo with activation. Actions per value: Editar, Retirar, Fusionar con…, and «Agregar valor». Retired
  values appear at the end, muted, with «retirado».
- A pending draft shows a banner «Cambios sin publicar» with the diff (added, edited, retired, fused, and how many tags
  each moves), a «Motivo» field, «Publicar» (Coni only; WAV sees «Coni publica») and «Descartar».
- **Historial** per list: versions with date, motivo, who published, and «Volver a esta versión» (Coni only, with
  confirmation that names what changes).
- **Lo que no calzó** (`/ajustes/listas/no-calzo`): `otro` / `otra` marks not yet decided by Coni, grouped by list and
  network, with phrase, reason and a link to the claim. Select one or several and: «Crear valor» (prefills the label from
  the phrase, goes to the draft), «Asignar a…» (an existing value, applied at once), «Otro está bien» (confirm).
  Inicio shows nothing new; the weekly batch keeps its 5 items.
- Labels come from the vocabulary, never code constants. Desktop uses the width (list and detail side by side), phone
  one column. Every action confirms what it changes before writing.

## Out of 6d

Monthly report and learning (6c-3), manuals per network (18), re-extraction (7b), suggestions by embedding similarity
(clustering the phrases is left for when there are more), Ingesta.

## Testing

- **Integration (local Supabase):** only Coni publishes, goes back or assigns; WAV can save and discard a draft; one draft
  per list; validation errors (fusion into retired, chain, protected values, bad shape); publish moves fused marks, hook
  types, tipo and evidencia and logs each one; retired marks stay and appear in the batch with motive `retirado`; going
  back keeps fused tags moved; `asignar_otro` and creating a value from «no calzó» move the chosen marks and log them;
  6c-1 rejects retired targets; extraction reads only the vigente non-retired values.
- **Unit:** diff building and counts, slug of a new value, grouping of «no calzó», validation messages.
- **e2e:** Coni adds a value, fuses two, retires one and publishes; WAV prepares a draft and cannot publish; create a value
  from «no calzó» and see the marks move; go back to the previous version.
- **Visual:** captures at 375, 768, 1024 and 1280 px of the lists page, a list with a draft, history and «no calzó».

## Rollout

Migration to staging via MCP, check there. Production `db push`, then merge (app). No Trigger change: extraction already
reads the vigente list at run time. With Federico's OK.
