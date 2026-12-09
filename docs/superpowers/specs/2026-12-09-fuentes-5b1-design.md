# Change 5b-1: the event a material comes from (design)

Issue #20 (change 5). Parts: 5a (live, speakers and minutes), **5b-1 (this: events)**, 5b-2 (voices and author per
claim), 5c (Gemini for YouTube), 5d (authors, «Escuchar», «Fuente:» line), 5e (reprocess the 6 symposium materials).
Source: `docs/pedido-coni-2026-10-31/pedido-original.md`, change 5, point 1 («Al subir indico la fuente o evento»).

## Decisions (Federico, 2026-12-09)

- The event is **optional and only for events** (symposium, congress, talk, course, panel). A book or article stays as
  today (title, author, year): the work is its own source. Instagram posts come with change 8.
- The event keeps **only its year** (optional). Name is required; organiser and link are optional.
- Several materials share one event (the 6 symposium videos are one event).

## Today

- `materiales` has `autor_id`, `rol` and `anio` (`20261017000110`); column grants allow Coni to insert and update only
  `autor_id` and `rol` (`20261003000300_autores.sql`).
- Authors follow a pattern this design copies: table with a unique normalised name, read by Coni and WAV, written only
  through `security definer` functions (`crear_autor` answers the existing row on a repeated name), every change logged
  by `registrar_evento`, a selector that searches or creates (`app/(app)/biblioteca/selector-de-autor.tsx`).

## Design

### Data (one migration)

- `public.fuentes`: `id uuid pk`, `nombre text not null` (trimmed, not empty), `nombre_normalizado` generated with
  `unaccent_inmutable(lower(btrim(nombre)))` **unique**, `anio smallint check (anio between 1900 and 2100)` null,
  `organizador text` null, `enlace text` null `check (enlace ~ '^https?://')`, `creado_por uuid default auth.uid()`,
  `creado_en timestamptz default now()`. RLS on; select for `es_coni() or es_mantenedor()`; no direct insert, update or
  delete grants. Trigger `registrar_evento`.
- `materiales.fuente_id uuid null references public.fuentes (id) on delete restrict`, indexed. Not in the column grants:
  only the functions below write it.
- Trigger `materiales_anio_del_evento` (before insert or update of `fuente_id`): when the new `fuente_id` is not null,
  `anio` is null and the event has a year, the material takes it. It never overwrites a year.
- Functions (security definer, `search_path = ''`, Coni only: `es_coni()` else `42501 solo_coni`; granted to
  `authenticated`):
  - `crear_fuente(p_nombre, p_anio, p_organizador, p_enlace) returns uuid`: empty name `22023 fuente_vacia`; a repeated
    normalised name returns the existing id unchanged.
  - `editar_fuente(p_id, p_nombre, p_anio, p_organizador, p_enlace) returns void`: unknown id `P0002 fuente_no_existe`; a
    name that collides with another event `23505 fuente_repetida`. Materials keep their own year (no backfill on edit).
  - `asignar_fuente(p_material uuid, p_fuente uuid) returns void`: null removes it; the material must exist and not be
    marked for deletion (`borrar_desde is null`), else `P0002 material_no_existe`.
  - `materiales_de_fuente(p_id) returns int`: how many visible materials use it (for the edit warning).

### Upload (`app/(app)/biblioteca/subir/formulario-de-subida.tsx`)

Below the author: «¿Es parte de un evento? (opcional)» with a `SelectorDeFuente` built on the same pattern as
`SelectorDeAutor`: search existing events by name, or «Evento nuevo» with name, year, organiser, link. `crearMaterial`
receives `fuenteId` (optional) and, after inserting the row, calls `asignar_fuente` (so the year rule applies); a failure
there deletes the row like the other post-insert failures.

### Material detail (`app/(app)/biblioteca/materiales/[id]/`)

Next to author and role: «Evento: Simposio de Salud Digital (2025)» or «Sin evento», with «Cambiar» (pick another, create
one, «Quitar evento») and «Editar evento» (name, year, organiser, link; warning «Cambia en los N materiales de este
evento.» when N > 1). Same placement on phone and desktop side panel.

### Not in 5b-1

The «Fuente:» line and the backing keep today's format (5d). No list screen of events. No automatic backfill: Coni can
set the event on the 6 symposium materials from their detail.

## Errors

Spanish messages through `Falla`: «Escribe el nombre del evento.», «Ya existe otro evento con ese nombre.», «El enlace
tiene que empezar con http:// o https://.», «El año tiene que estar entre 1900 y 2100.», «Ese evento ya no existe.
Elígelo de nuevo.», «Ese material ya no está.».

## Tests (first)

- Integration: only Coni creates, edits and assigns (WAV and anon refused); a repeated name returns the same id; the year
  passes to a material without year and never overwrites one; removing the event keeps the year; editing to a taken name
  fails; an event in use cannot be deleted (direct delete as service role fails on the foreign key); every change lands
  in `eventos`; `materiales_de_fuente` counts only visible materials.
- Unit: `SelectorDeFuente` (search, create, validation messages); upload form sends `fuenteId`; detail shows and edits.
- E2E (phone + desktop, axe): upload with a new event; change and edit the event from the detail. Desktop snapshots of
  Subir and detail are updated and shown to Federico.

## Rollout

`supabase db push` (one additive migration) → merge. No Trigger deploy (processing does not read the event).
