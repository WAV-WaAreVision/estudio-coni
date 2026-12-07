# Change 28a · System pages, fixed bars, smart «Volver» and two design rules

Part of change 28 (#41) of Coni's request of 2026-10-31 (`docs/pedido-coni-2026-10-31/pedido-original.md`, change 28,
items 7, 8, 9, 15 and 16). Change 28 is split by what can be built now:

- **28a (this spec):** Spanish system pages, fixed bars that never cover focus, «Volver» that goes back to where Coni
  was, and the no-countdown and light-theme rules in `docs/DESIGN.md`.
- 28b signing (auto-retry, next piece after signing, acceptance criteria doc), 28c spending (cost next to each spending
  button, spend indicator), 28d autosave of long fields: later, each with its own spec.
- Waiting: carousel reading stored in the database (change 23), time estimate per type, resume and «Semana lista»
  (change 25), «Ver sugerencias» (change 21); app badge, «Recuérdamelo mañana» and quiet hours wait for Coni's answers
  (whether urgent notices respect quiet hours, which notices sound).

Decided with Federico on 2026-12-07. No migration, no Trigger change.

## 1. System pages in Spanish

Today `app/(app)/error.tsx` exists («No pude cargar esta pantalla.», «Intentar de nuevo»), but there is no
`not-found.tsx` outside the Biblioteca: `notFound()` in `guion/[id]` and `video/[id]` shows Next's default English 404,
which is what Coni sees when a notice points to a discarded piece.

- `app/(app)/not-found.tsx` (inside the app layout, with the navigation): title «No encontré esta página.», detail
  «Puede que la pieza se haya descartado.», primary «Ir a Inicio» (`/`).
- `app/not-found.tsx` (outside the session, e.g. an unknown top-level path): same text and «Ir a Inicio».
- `app/global-error.tsx` (the root layout itself failed; renders its own `<html>` and `<body>` with
  `lang="es"`): «No pude cargar Conidolly.», «Intentar de nuevo» and «Ir a Inicio». Plain markup and the app's CSS
  tokens only, since providers may be what failed.
- `app/(app)/error.tsx` keeps «Intentar de nuevo» and its notice to WAV; adds the line «No se perdió nada de lo que ya
  firmaste.» and a secondary «Ir a Inicio». The Biblioteca's own `not-found` and `error` stay as they are.
- Texts live in one domain module (e.g. `lib/dominio/pantallas-de-sistema.ts`), never inline in components.
- Known: with `loading.tsx` streaming, a `notFound()` page answers HTTP 200; tests assert the text, not the status.

## 2. Fixed bars never cover the focused control

Today only the sign bar reserves its height (`html:has([data-barra-de-firma]) { scroll-padding-bottom }`, issue #78,
test `tests/e2e/firma-no-tapa-foco.escritorio.ts`). The bottom navigation (sticky, `--alto-nav`) and the batch bar
(`.barra-de-lote`) do not, and the buttons of the idea card are cut by the bottom navigation.

- On the phone (below `md`, where the navigation is at the bottom): `scroll-padding-bottom` equal to `--alto-nav`, plus
  the batch bar's height and offset on the screens that show it. From `md` the navigation is at the top: there it is
  `scroll-padding-top` of its height. The sign-bar rule keeps priority on signing screens.
- Fix the idea card so its buttons are never under the navigation (cause found by measuring, not guessed).
- Test (`tests/e2e/barras-no-tapan-foco.ts`, phone and desktop projects): on `/`, `/ideas`, `/ajustes` and a screen
  with the batch bar, press Tab through every control and check each focused element's box is fully inside the
  viewport and does not intersect any fixed or sticky bar (WCAG 2.2, 2.4.11).

## 3. «Volver» goes back to where Coni was

Today `components/ui/volver.tsx` is a link with a fixed `href` (29 uses). For most screens that is right: the
destination is the parent (Ajustes, Temas, Listas). It is wrong on screens reached from several places: a piece opened
from the calendar goes back to Inicio.

- New mode on the same component (e.g. `<Volver inicio />` or a separate `VolverInteligente`): used only on the piece
  screens (`guion/[id]`: script, carousel gate 1 and gate 2; `video/[id]`), `calendario` and the ideas bank. The other
  screens keep their fixed parent.
- A small client tracker in the app layout remembers, per tab (`sessionStorage`), that the current page was reached by
  navigating inside the app.
- Rule (pure function, unit-tested): arrived from a notice (`?desde=aviso`) → Inicio, labelled «Inicio»; arrived by
  navigating inside the app → `router.back()`, labelled «Volver»; opened directly (link, new tab, reload with no
  in-app history) → Inicio, labelled «Inicio». The server renders the Inicio form; the client switches after mount, so
  there is no hydration mismatch.
- `rutaDeAviso` (`lib/avisos/tipos.ts`) adds `?desde=aviso` to every route it returns, so both the push and the
  in-app notices on Inicio carry it. Check while doing it that a carousel notice (`/video/<id>`) lands on the right
  screen.

## 4. Two rules in `docs/DESIGN.md`

- **No countdown that requires acting in time.** If there is a window, it is to undo what was already done. The 8 s
  «Deshacer» after signing or spending stays: it undoes, it does not ask her to act. (Protects changes 22 and 23; PostIA's
  10 s delayed approval was discarded by Coni on 2026-10-31.)
- **Always the light theme** (Coni, 2026-10-31): Conidolly and the Biblioteca keep `color-scheme: light` and do not
  follow the iPhone's dark mode. A unit test scans `app/`, `components/` and the CSS for `dark:` classes and
  `prefers-color-scheme: dark` and fails if any appears.

## Out of 28a

Whether the bottom navigation stays on Guion and Video (today hidden so the sign bar owns the bottom; Coni's text can be
read either way): asked to Coni, not changed. Everything listed above as 28b, 28c, 28d or waiting.

## Testing

- **Unit:** the «Volver» rule (notice, in-app, direct); `rutaDeAviso` adds `desde=aviso` for every notice type; system
  page texts come from the domain module; the no-dark-theme scan.
- **e2e (phone and desktop):** a missing `/guion/<random uuid>` shows «No encontré esta página.» with «Ir a Inicio»
  inside the app; an unknown top-level path shows the root page; open a piece from the calendar and «Volver» returns
  to the calendar; open it with `?desde=aviso` and «Volver» goes to Inicio; the Tab test of section 2; axe on the new
  pages.
- **Visual:** captures at 375, 768, 1024 and 1280 px of the in-app 404, the error page (forced) and the idea card at
  the bottom of `/ideas`.

## Rollout

App only: PR, CI, merge with the usual conditions. No staging step needed beyond the preview (no migration, no Trigger).
