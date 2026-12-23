# Change 1-C: collections («Guardar en colección») and the step to the Taller (issue #28)

Third and last part of change 1 (Coni's request, `docs/pedido-coni-2026-10-31/pedido-original.md`, change 1; SQL sketch
L.7463-7494, domain sketch L.7613 and L.7843-7855, screen L.7866-7871). 1-A («Buscar», PR #183) and 1-B («Conexiones
nuevas» and the slider, PR #185) are in production since 21-12-2026. 1c (#29, calibration) and 1b (#30, history, which
adds `colecciones.grupo_id` and `grupoComoColeccionAccion`) stay apart. `proponerAjuste` (sketch L.7623-7643) belongs to
1c, not here.

## Decisions taken with Federico (22-12-2026)

1. **Own tables**, not saves read back from the search log: collections do not expire with the 12-month log.
2. **A saved idea remembers its bridge topic** when it came from a connection, so the collection can still open the Taller
   with the two topics after the search is gone.
3. **The step to the Taller is in 1-C** (option A): a plain «Combinar en el Taller» link that opens the Taller with the
   bridge topic and the idea's topic. Nothing is paid until Coni confirms in the Taller, as today.
4. **A «Colecciones» screen inside Biblioteca**: list, detail, remove an idea, rename, delete.
5. **Only ideas with a confirmed author** can be saved (the sketch's rule), enforced by the database.

## Database (one migration)

### `colecciones`

- `id uuid pk default gen_random_uuid()`, `nombre text not null check (char_length(btrim(nombre)) between 1 and 120)`,
  `creada_en timestamptz not null default now()`, `actualizada_en timestamptz not null default now()`.
- Unique on `lower(btrim(nombre))`: «Sueño» and «sueño » are the same collection. Error from the server action on a
  clash: «Ya tienes una colección con ese nombre.».
- `actualizada_en` moves on rename and whenever an idea is added or removed (trigger on `coleccion_afirmaciones`), so the
  list can sort by last change.

### `coleccion_afirmaciones`

- `coleccion_id uuid not null references colecciones on delete cascade`,
  `afirmacion_id uuid not null references afirmaciones on delete cascade`,
  `tema_puente_id uuid references temas on delete set null`, `agregada_en timestamptz not null default now()`.
- Primary key `(coleccion_id, afirmacion_id)`: one idea once per collection. Index on `afirmacion_id`.
- Trigger `coleccion_sin_por_confirmar` (before insert): raises `autor_por_confirmar` when the claim's `autor_id is null`
  (a claim from a voice Coni has not confirmed, migration `20261210000100_voces.sql`). Only on insert: if an author is
  later unset, the saved idea stays.
- No update of rows: moving an idea is remove + add.

### Permissions

- RLS on both tables. `authenticated` gets select, insert, update (`colecciones.nombre` only), delete; every policy is
  `public.es_coni()`. WAV (`es_mantenedor`) sees nothing: this is Coni's working material. Insert grants only the columns
  the client sets (`nombre`; `coleccion_id`, `afirmacion_id`, `tema_puente_id`), the dates are the database's.
- `service_role` all.

### Search log

- `busqueda_eventos.tipo` check becomes `in ('abierto', 'guardado')`. Same composite FK, so a `guardado` event needs the
  idea to be a logged result of that search (both blocks are logged since 1-B).

### Register of data

- `inventario_de_datos` row `('colecciones', 13, 'Las ideas que guardas en colecciones', 'Tenerlas a mano para tus
  piezas y combinarlas en el Taller.', 'Supabase', 'Estados Unidos', 'Se borran cuando borras la colección o la idea, o
  cuando se borra su material. El respaldo nocturno guarda una copia hasta 30 días.', null, null)`. No automatic
  deletion rule, so `regla_de_borrado` is null and `REGLAS_DE_BORRADO` does not change.

### Taller entry

- `combinaciones.entrada` already allows `'buscador'` (`20261208000100_taller.sql`). No database change.

## Server

### Result cards know whether the author is confirmed

- `ResultadoDeBusqueda` (and the connection type) gains `autorConfirmado: boolean`, read from `afirmaciones.autor_id is
  not null`, not from `autorNombre === null` (a hidden author also has no name). If `buscar_ideas` /
  `conexiones_nuevas` do not return it, they are recreated to add the column, same behaviour otherwise; every 1-A and
  1-B integration test must pass unchanged.
- The page also reads Coni's collections (id, name) once, for the picker, and which of the shown ideas are already in
  which collection.

### `lib/dominio/colecciones.ts` (pure)

- `RUTA_DE_COLECCIONES = "/biblioteca/colecciones"`, `rutaDeColeccion(id)`.
- `NombreDeColeccion` zod: trimmed, 1-120 characters.
- `rutaParaCombinar({ temaPuenteId, temaId })`: `null` unless both exist and differ; otherwise
  `rutaDelTaller([temaPuenteId, temaId], { entrada: "buscador", ideaOrigen: null })`.
- `TEXTOS_DE_COLECCIONES`: every string of the feature (below), in one place.

### Taller accepts `buscador`

- `ENTRADAS_DEL_TALLER` gains `"buscador"`; the Taller action's zod `entrada` follows it.
- `rutaDelTaller` writes `&desde=buscador` for that entry; `origenDeLaDireccion` reads it back. The combination is
  stored with `entrada = 'buscador'`.

### Actions (`app/(app)/biblioteca/colecciones/acciones.ts`)

All return `{ ok: true, ... } | { ok: false, error: string }` like the rest of the app; none throws to the client.

- `agregarAColeccionAccion({ coleccionId? , nombreNuevo?, afirmacionId, temaPuenteId?, busquedaId? })`: exactly one of
  `coleccionId` / `nombreNuevo`. A new name creates the collection first.
  - Duplicate idea (pk clash): `{ ok: true, yaEstaba: true }`, shown as «Ya estaba en esta colección».
  - `autor_por_confirmar`: «Confirma el autor antes de guardarla en una colección.».
  - Name clash: «Ya tienes una colección con ese nombre.».
  - With `busquedaId`, inserts `busqueda_eventos (tipo 'guardado')` after the save. If that insert fails the save stands
    and the error is logged (`console.error` with the search and claim ids, no phrase), like `anotarApertura`.
- `quitarDeColeccionAccion({ coleccionId, afirmacionId })`.
- `renombrarColeccionAccion({ coleccionId, nombre })`.
- `borrarColeccionAccion({ coleccionId })`.
- Each revalidates `/biblioteca/colecciones` (and the detail) and `/biblioteca/buscar`.

## Screens

### «Guardar en colección» on search cards

- On every card of «Lo más cercano» and «Conexiones nuevas» (`TarjetaDeResultado`).
- `autorConfirmado` false: no button; the card shows «Confirma el autor para guardarla» (plain text, the screen to
  confirm voices already exists in the material).
- The button opens an inline picker under the card (not a modal): existing collections as options, plus «Nueva
  colección» with a name field. Keyboard: the picker is a listbox; Escape closes it and returns focus to the button.
- After saving, the card shows «Guardada en <nombre>»; the button stays to save it in another one. A connection card
  passes its bridge topic.
- Connection cards also get «Combinar en el Taller» (`rutaParaCombinar` with the bridge and the idea's topic; hidden when
  null).

### `/biblioteca/colecciones`

- New Biblioteca section «Colecciones» between Buscar and Taller (`nav-de-biblioteca.tsx`; eight sections, the phone
  menu already handles more than fit a row). Icon from Phosphor (`BookmarkSimple`).
- List: name, number of ideas, last change; newest change first. Empty: «Guarda ideas desde Buscar» with a link to Buscar.
- Detail `/biblioteca/colecciones/[id]`: the ideas, newest first, drawn like a search card (text, author, material,
  topic). Only claims whose material is visible (`materiales_visibles`); a claim of a material deleted with «Deshacer»
  disappears from the collection while hidden and comes back if restored.
  - Per idea: «Quitar» and, when saved from a connection with a bridge that still exists and the idea has a topic,
    «Combinar en el Taller».
  - Rename inline (field + save). Delete with an inline confirmation on the same row («¿Borrar “<nombre>”? Las ideas
    siguen en tu biblioteca.» + «Borrar» / «Cancelar»).
  - Unknown or deleted id: `notFound()`.
- Desktop (lg and up): list on the left, detail on the right on the same screen (`/biblioteca/colecciones/[id]` renders
  both), so the width is used; phone shows one at a time. Check at 768, 1024 and 1280.

## Copy (TEXTOS_DE_COLECCIONES)

«Guardar en colección», «Nueva colección», «Nombre de la colección», «Guardar», «Guardada en {nombre}», «Ya estaba en
esta colección», «Confirma el autor para guardarla», «Confirma el autor antes de guardarla en una colección.», «Ya tienes
una colección con ese nombre.», «Colecciones», «Guarda ideas desde Buscar», «{n} idea / {n} ideas», «Quitar»,
«Renombrar», «Borrar», «Cancelar», «¿Borrar “{nombre}”? Las ideas siguen en tu biblioteca.», «Combinar en el Taller»,
«No se pudo guardar. Intenta de nuevo.». No em dashes.

## Tests

- **Integration** (`tests/integration/colecciones.test.ts`, run alone): create, unique name ignoring case and spaces,
  name length; save; duplicate idea; `autor_por_confirmar`; cascade on collection delete, claim delete and material
  delete; `tema_puente_id` set null on topic delete; `actualizada_en` moves; WAV and anon see and write nothing;
  `guardado` event accepted only for a logged result; the register row exists. Plus the recreated search functions
  return `autor_confirmado` (existing 1-A/1-B files unchanged and green).
- **Unit**: `colecciones.ts` (name, routes, `rutaParaCombinar` cases), the four actions (mocked Supabase at the boundary:
  each error mapping, `yaEstaba`, event logged only with `busquedaId`, event failure does not fail the save), Taller
  `entrada` round trip (`rutaDelTaller` ↔ `origenDeLaDireccion`), the card (button vs «Confirma el autor», picker,
  saved state, Combinar link).
- **E2E** (`app` and `escritorio`): save from a result into a new collection, from a connection into an existing one;
  unconfirmed author shows the text; the collection lists both; remove, rename, delete; «Combinar en el Taller» lands on
  the Taller with both topics and `desde=buscador`; desktop shows list and detail side by side.

## Rollout

One migration, no Trigger change, nothing paid. db push (dry-run shows only this migration) → merge → check the Vercel
deploy. Manual check with Coni's session: save from a search, open the collection, combine in the Taller (stop before
paying).

## Out of scope

Sharing or exporting collections, ordering ideas by hand, notes per idea, collections in Inicio, 1b's groups as
collections, 1c's calibration.

## Deviations (plan 2026-12-22)

1. **`autorConfirmado` comes from a second read, not from the SQL functions.** `buscar_ideas` and `conexiones_nuevas` return `autor_nombre` from `coalesce(ficha, material)`, not `afirmaciones.autor_id`. Recreating both long functions (drop, create, grants) to add one column is a large risky diff. Instead `leerEstadoDeGuardado(db, ids)` reads `afirmaciones.autor_id` and the collections each claim is already in, under Coni's RLS, in parallel with the badges. Results gain `autorConfirmado: boolean` and `guardadaEn: { id, nombre }[]`. 1-A and 1-B integration tests keep passing (they use `toMatchObject`).
2. **Writes are integration-tested through `lib/acciones/colecciones.ts`, actions are unit-tested by mocking that module.** The repo has no fake Supabase client in unit tests: the data layer runs against local Supabase (`tests/integration/acciones-colecciones.test.ts`, `datos-colecciones.test.ts`) and `app/(app)/biblioteca/colecciones/acciones.ts` is tested the way `tests/unit/buscar-acciones.test.ts` tests 1-A's actions. The spec's single `tests/integration/colecciones.test.ts` keeps the schema, RLS and trigger cases.
3. **`actualizada_en` is kept by triggers.** A before-update trigger on `colecciones` moves it when `nombre` changes; an after insert/delete trigger on `coleccion_afirmaciones` moves the parent's (security definer, `set search_path = ''`, because Coni may only update `nombre`). A claim removed by a cascade (its material or the claim deleted) also moves it.
4. **The «autor por confirmar» refusal is `raise exception 'autor_por_confirmar' using errcode = '22023'`**, matched by message as `unirAutores` does; a claim that does not exist still fails on its foreign key, not on this rule.
5. **The picker is a list of buttons, not `role="listbox"`.** A listbox needs arrow-key management to be accessible; plain buttons in a `ul` labelled «Colecciones» get keyboard and screen reader behaviour for free. Escape still closes it and returns focus to «Guardar en colección».
6. **Saving with a new name creates the collection first and removes it if the idea cannot go in.** PostgREST cannot run both inserts in one transaction without a new RPC; the compensation deletes the empty collection and logs if even that fails.
7. **`guardado` is recorded only when the idea really went in** (not when it was already there) and only with a `busquedaId`. Its failure is logged with the two ids and the error code, never the phrase, and the save stands.
8. **Rename and delete of a collection that no longer exists answer ok** (idempotent, like `marcarFavorito`), and the list simply no longer shows it.
9. **Hidden claims (`excluida`) stay in a collection** with the «Oculta» chip: she saved them on purpose. Claims of a material on its way out (`borrar_desde`) are left out of the detail and of the count, as the spec says.
10. **The list and the detail share one layout.** `/biblioteca/colecciones` shows the list; `/biblioteca/colecciones/[id]` shows the list on the left from `lg` and the detail on the right; below `lg` only the detail, with a «Colecciones» link back. A malformed id is `notFound()` before any read.
11. **Revalidation uses `revalidatePath(RUTA_DE_COLECCIONES, "layout")` plus `revalidatePath(RUTA_DE_BUSCAR)`**: the layout form covers the list and every detail.
12. **E2E has no connections** (`VOYAGE_API_KEY: ""`, words only, as in 1-A and 1-B). Saving from a connection card and its «Combinar en el Taller» are covered by unit and integration tests; the E2E seeds a saved idea with a bridge topic directly and clicks «Combinar en el Taller» in the collection.
13. **Copy not listed in the spec:** «Hasta 120 caracteres.» (`largoMaximo`) is the help under both name fields, the picker's new name and the rename. The picker's list is labelled with «Colecciones»; the new-name block is headed «Nueva colección».
14. **A merged bridge topic resolves to its winner.** `fusionar_par_de_temas` keeps the loser row with `fusionado_en = <ganador>` and moves its claims, so «Combinar en el Taller» uses `fusionado_en ?? id`. Add an integration case to `datos-colecciones.test.ts` in Task 4: merge the bridge into another topic and expect `temaPuente.id` to be the winner.
15. **`autorConfirmado` is `boolean | null`.** `null` means the save state could not be read: the card shows neither «Guardar en colección» nor «Confirma el autor para guardarla», and the search itself never fails because of it.
16. **If the Buscar page cannot read the collections, the picker offers only «Nueva colección»** and the failure is logged. The picker reads only id and name (`listarColeccionesBreves`), not the list that counts saved ideas.
17. **Layout.** The list page alone is a grid of raised tiles across the width from `md`; beside an open collection (`lg` and up) the list is a narrow sticky column; the ideas sit in two columns from `xl`. Measured: the eight Biblioteca tabs need 939 px, fit at 1024 (45 px spare) and slide at 768.
18. **Rename and delete live in the open collection's header**, one panel at a time. Delete's inline confirmation replaces the «Borrar» button; after deleting she lands on `/biblioteca/colecciones`.
19. **An empty collection's detail also shows the «Guarda ideas desde Buscar» link.**
20. **A card saved in several collections shows «Guardada en» with the first by name**; right after a save it shows the collection just used, or «Ya estaba en esta colección».
21. **Focus.** After «Quitar» it moves to the collection title; opening rename focuses the field; the picker returns focus to «Guardar en colección» after a save and on Escape.
22. **«Combinar en el Taller» on a Buscar connection card uses the bridge as given**; resolving a merged bridge to its winner applies to saved ideas.
23. **Saving the same idea into a second collection from the same search records a second `guardado`.** 1c (#29) must count distinct (busqueda, afirmacion) pairs.
24. **Library write functions parse their own input (`z.input`).** A deleted bridge topic retries the save with no bridge; errors in the save flow show «No se pudo guardar. Intenta de nuevo.».
25. **Logs never carry the search phrase or the typed collection name**, only ids and error codes. A failed rename, removal or delete logs the collection id and the Postgres code and throws without the raw error, because a check violation quotes the row.
