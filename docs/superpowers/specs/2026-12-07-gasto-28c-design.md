# 28c: cost on every spending button and a spend indicator

Change 28 (#41), items 5 and 6 of `docs/pedido-coni-2026-10-31/pedido-original.md`. Approved by Federico on
2026-12-07 (approach A, cost on every button that spends, including the tiny ones).

## Goal

Coni sees what an action costs before she taps it, with no extra step, and always knows where the month stands.

- Every button that spends money shows its price next to the label: «Hacer los guiones (3) · cerca de US$ 0,90».
- Inicio always shows the month: «US$ 33 de 40», linking to the breakdown in `/ajustes/presupuesto`.
- Every other screen shows the month only from 80% of the cap, with icon and words: «Va en el 80% · US$ 33 de 40».

Out of scope: the weekly session screen (waits for change 25) and «Ver sugerencias» (waits for change 21). No
migration, no Trigger change.

## 1. One module computes every price

New file `lib/dominio/costo-de-accion.ts`, pure, no I/O.

```ts
export type Accion =
  | { tipo: "guiones"; cantidad: number }        // «Hacer los guiones (N)», «Escribir N guiones»
  | { tipo: "carrusel" }                          // «Hacer el carrusel», carousel gate 1 sign (armar)
  | { tipo: "clasificar" }                        // «Proponer pilar y alertas»
  | { tipo: "pedir-cambios-guion" }               // reel «Pedir cambios»
  | { tipo: "pedir-cambios-carrusel" }            // carousel «Pedir cambios» (gate 1 and gate 2)
  | { tipo: "rehacer-diseno" }                    // «Rehacer el diseño»
  | { tipo: "revisar-edicion" }                   // editor «Guardar»
  | { tipo: "reintentar-guion" }                  // «Reintentar» on a failed script
  | { tipo: "reintentar-video"; estimadoUsd: number } // «Reintentar» on a failed video
  | { tipo: "material"; estimadoUsd: number }     // Biblioteca «Reprocesar» / «Reintentar»

export function costoDeAccion(accion: Accion): number          // dollars, never negative
export function textoDePrecio(usd: number): string             // "cerca de US$ 0,90"
export function etiquetaDePrecio(usd: number): string          // "cuesta cerca de US$ 0,90" (aria)
```

- Each `tipo` maps to the constant that the matching server action reserves today. The module imports them; it never
  copies a number. Where the constant is private to a server-action file today (`ESTIMADO_REVISION_USD` in
  `lib/acciones/guion.ts`, `ESTIMADO_CLASIFICAR_USD` in `lib/acciones/ideas.ts`, and any other found while wiring),
  it moves to `lib/produccion/comun.ts` and the action imports it from there. Same value, one home.
- `guiones`: `cantidad × ESTIMADO_POR_GUION_USD`. Zero ideas gives zero.
- `carrusel` sign at gate 1: `ESTIMADO_CARRUSEL_CLAUDE_USD`. When the sign may also shorten, the price adds
  `ESTIMADO_ACORTAR_CLAUDE_USD` only if the action reserves both in the same call; otherwise the carousel estimate
  alone. The plan confirms which by reading `armar`.
- `reintentar-video` and `material` carry the stored estimate (the video estimate the screen already has, or
  `materiales.costo_estimado_usd`).
- `textoDePrecio` rounds to cents with `dolares()` and always says «cerca de»: every figure is an estimate.
- A test pins each `tipo` to its constant, so a changed reservation that forgets the button fails.

## 2. Buttons show it

Every spending button passes `precio={textoDePrecio(costoDeAccion(...))}` to `Boton` (`components/ui/boton.tsx`,
prop `precio` already renders on the right). `Boton` adds `aria-label` text from `etiquetaDePrecio` so a screen reader
hears «Hacer los guiones (3), cuesta cerca de US$ 0,90». If `Boton` cannot take that without breaking other uses, it
gets a visually hidden span instead; the plan decides after reading it.

| Screen / file | Button | Price |
|---|---|---|
| `app/(app)/ideas/eleccion-de-ideas.tsx` | «Hacer los guiones (N)» | `guiones`, N = selected ideas, live as she marks |
| `app/(app)/ideas-semana.tsx` (Inicio) | «Escribir N guiones» | `guiones` |
| `app/(app)/ideas/banco-de-ideas.tsx` | «Hacer el carrusel» | `carrusel` |
| `app/(app)/ideas/idea-propia.tsx` | «Proponer pilar y alertas» | `clasificar` |
| `pantalla-guion.tsx` | «Pedir cambios» | `pedir-cambios-guion` |
| carousel gate 1 and `puerta-2-carrusel.tsx` | «Pedir cambios» | `pedir-cambios-carrusel` |
| carousel gate 1 sign | consequence line «Arma el carrusel · cerca de US$ X» | `carrusel` |
| `cambio-de-diseno.tsx` | «Rehacer el diseño» | `rehacer-diseno` |
| `components/editor-de-guion.tsx` | «Guardar» | `revisar-edicion` |
| `app/(app)/estado-de-pieza.tsx` | «Reintentar» | `reintentar-guion` or `reintentar-video`; carousel keeps «Reintentar (no se cobra)» |
| Biblioteca `boton-reprocesar.tsx`, `boton-reintentar.tsx` | «Reprocesar», «Reintentar» | `material` (replaces «cuesta más o menos lo mismo») |
| Biblioteca upload | the step that confirms processing | `material`, only where the estimate exists; no price before it is known |

Buttons that already show a price move to the same wording without changing their numbers: reel gate 1 `lineaDeFirma`
(`lib/dominio/saldos.ts`), «Preparar mi voz» (`voz-para-firmar.tsx`), «Regrabar video» (`pantalla-video.tsx`),
«Proponer ahora» (`textoDeCosto` in `lib/dominio/biblioteca/semana.ts`). The «8 s para deshacer» part of the reel line
stays.

A button with no known estimate shows no price rather than a guess.

## 3. Spend indicator

### Data

`app/(app)/layout.tsx` calls `leerPresupuesto(db, Date.now())` (already in `lib/datos/pantallas.ts`, four light
queries) next to `leerSesion()`, wrapped in React `cache` so a page that also reads it pays once per request. If the
read fails the layout renders without the indicator and logs the error; the screen must not break over a status line.

### Logic

New pure function in `lib/presupuesto/indicador.ts`:

```ts
export interface Indicador {
  texto: string                 // "US$ 33 de 40" / "Va en el 80% · US$ 33 de 40" / ...
  tono: "tinta" | "aviso" | "pasado"
  fueraDeInicio: boolean        // shown on screens other than Inicio
}
export function indicadorDeGasto(p: Presupuesto): Indicador
```

- Amount reuses `filaDePresupuesto`'s rounding (down under the cap, up past it), without the «Presupuesto ·» prefix.
  The two share one helper.
- Tone uses the same rule as `presentarPresupuesto`: «tinta» under 80% of the cap, «aviso» from 80%, «pasado» past
  the cap. That rule moves to one exported `tonoDelGasto(usado, tope)` that both call.
- Texts:
  - under 80%: «US$ 33 de 40», `fueraDeInicio: false`;
  - from 80%: «Va en el 80% · US$ 33 de 40» (the real percent, floored, e.g. «Va en el 92%»), `fueraDeInicio: true`;
  - past the cap: «Pasaste el tope · US$ 41 de 40», `fueraDeInicio: true`;
  - at the hard limit (`usado + ESTIMADO_POR_GUION_USD > limite`, the rule the panel uses): `TEXTO_LIMITE`,
    `fueraDeInicio: true`.
- Cap of zero: no indicator (nothing to measure against).

### Component

`components/indicador-de-gasto.tsx`: one line, a link to `/ajustes/presupuesto`, icon for «aviso» and «pasado»
(the same warning icon the panel uses), text in the tone's token. Never color alone. `role="status"` is not used: it
is not news, it is the page's state.

- Inicio (`app/(app)/page.tsx`) renders it always, in the header block under the greeting.
- The layout renders it above the content on every other `(app)` screen when `fueraDeInicio`, after
  `BarraSinConexion`.
- Not shown on `/ajustes/presupuesto` (the panel says more) nor on screens that already show the limit text in their
  own body (the plan lists them after a grep for `TEXTO_LIMITE` and `textoEnElLimite`).
- Phone and desktop: full width of the content column, one line, wraps on narrow phones. No sticky, no banner chrome.

## 4. Tests

- Unit, `costo-de-accion`: each `tipo` equals its constant; `guiones` at 0, 1 and 5; `textoDePrecio` formats
  «cerca de US$ 0,90» and cents; no negative price.
- Unit, `indicador`: 0%, 79%, 80%, 100%, past the cap, at the hard limit, cap 0; rounding matches
  `filaDePresupuesto`; `tonoDelGasto` gives the panel the same tone as before (the panel's existing tests stay green).
- Component, one per screen in the table: its button shows the price, and the ideas button's price follows the
  selection.
- E2E (`tests/e2e/gasto.spec.ts`, phone and desktop, local only like the other suites): Inicio shows «US$ x de y»;
  Ideas shows no indicator with spend under 80%; after seeding spend to 85% Ideas shows «Va en el 85%» with a link that
  opens the panel; a spending button shows its price; axe clean on both.
- Run the full unit suite and the touched e2e suites before the PR.

## 5. Rollout

App only: PR, CI green, local e2e, merge, Vercel smoke on Inicio and Ideas. No `db push`, no Trigger deploy.

## Risks

- A constant moved out of a server-action file changes an import path only; the reservation tests guard the value.
- Layout read adds four queries per navigation. They are indexed and small; `cache` avoids repeats. If Vercel shows a
  measurable cost, the indicator moves to a client fetch later.
- «cerca de» on every button is long on phones. Long labels wrap the price under the label; the plan checks 375 px.
