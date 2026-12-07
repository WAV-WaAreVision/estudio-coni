# Change 28b · Signing that retries, the next piece after signing, and the signing acceptance criteria

Part of change 28 (#41) of Coni's request of 2026-10-31 (`docs/pedido-coni-2026-10-31/pedido-original.md`, change 28,
items 1, 3 and 4). 28a (system pages, fixed bars, «Volver», two design rules) is live since 2026-12-07 (PR #142).
Still to come: 28c (cost next to each spending button, spend indicator) and 28d (autosave of long fields).

Decided with Federico on 2026-12-07. No migration, no Trigger change.

## What exists today

- The four signing screens sign with `DeslizarParaAprobar` inside `BarraDeFirma`, through `useAccion().ejecutar`:
  `pantalla-guion.tsx` (`aprobarGuionAccion`), `pantalla-carrusel.tsx` (`firmarCarruselAccion`),
  `puerta-2-carrusel.tsx` (`aprobarCarruselAccion`) and `video/[id]/pantalla-video.tsx` (`aprobarVideoAccion`), all in
  `app/(app)/piezas/acciones.ts`, domain in `lib/acciones/piezas.ts`.
- `useAccion` only handles `Resultado` `{ ok: false }`. A network failure makes the Server Action reject inside the
  transition, so Coni lands on the generic «No pude cargar esta pantalla.» page. Nothing retries.
- A repeated call after the signature did commit is refused by `exigirVersion` with «Esto cambió mientras lo revisabas
  y no quedó aprobado.», which is false in that case.
- After signing Coni stays on the piece: reel gate 1 replaces to `/guion/<id>?firmada=<version>` (with the 8 s
  «Deshacer»); the carousel gates redraw; the video gate re-renders as «Programado para …».
- The pieces waiting for a signature are already built for Inicio (`construirInicio`, `ESPERAN_FIRMA` in
  `lib/inicio/modelo.ts`).
- There is no deadline after which a piece asks for a signature again.

## 1. Signing twice is harmless (server)

Each of the four sign functions in `lib/acciones/piezas.ts` treats a repeated call as success when the signature it
would make is already there: the stored version is the one Coni saw plus one, the piece is in the state that gate's
signature leaves it in, and the gate's stored hash (`puerta1_hash`, or `puerta2_hash_texto` with its video and date)
equals the hash of what this call signs. Then it returns `{ ok: true }` with the same shape as a first signature
(`version` = stored version). Anything else keeps today's refusal, so a real change by someone else is still caught.
No audit read and no new column: the piece row already holds what was signed, and `proteger_pieza` records who.

## 2. The signature retries by itself (client)

- `lib/dominio/firma-con-reintento.ts` (pure, no React): `INTENTOS_DE_FIRMA = 3`, waits of 1, 2 and 4 s,
  `textoDeReintento(n)` → «Reintentando solo · n de 3», `TEXTO_FIRMA_CAIDA` = «No se pudo guardar tu firma. Todavía no
  se publicó nada y tu texto está intacto.», and `firmarConReintento(firmar, avisar, esperar)`. Only a thrown error is
  retried (the request never got an answer); a `Resultado` `{ ok: false }` is an answer and is returned at once.
- `components/use-firma.ts`: the signing screens' hook, built on the same contract as `useAccion` (pending state,
  error, session ended → `/ingreso`). It runs the action through `firmarConReintento`, announces each retry in an
  `aria-live="polite"` region inside the sign bar, and after the last failed attempt exposes `caida: true`.
- When `caida`, the sign bar's `arriba` shows a block with `TEXTO_FIRMA_CAIDA`, «Reintentar ahora» (runs the same
  signature again, three attempts again) and «Volver a la pieza» (closes the block and moves focus to the piece's
  title). The slider is back in place, so signing again by sliding also works.
- No deadline line: there is no rule today that makes a piece ask for a signature again. It comes with the flexible
  date of change 23.

## 3. Next piece to sign

- Every signing screen, on success, replaces its URL with `?firmada=<version>` (the reel's gate 1 already does). The
  page shows the post-signature view when the param matches the stored version and the state is the one the signature
  left; a stale or foreign param is ignored.
- The post-signature view: the confirmation first (it keeps the weight and gets the focus), then the primary button
  «Siguiente: …» to that piece, and «Listo por ahora», quiet, to Inicio. With nothing left: «No queda nada por
  firmar.» and only «Ir a Inicio». The reel's 8 s «Deshacer» stays where it is.
- `lib/dominio/siguiente-por-firmar.ts` (pure): `siguientePorFirmar(piezas, firmadaId)` takes the pieces waiting for
  a signature (the same `ESPERAN_FIRMA` states as Inicio), leaves out the one just signed, and orders the one that
  goes out first, then the oldest. `etiquetaDeSiguiente(pieza, fecha)`:
  - carousel → «Siguiente: carrusel de LinkedIn · jueves 8» (carousels are always LinkedIn);
  - reel at gate 1 → «Siguiente: guion del reel · jueves 8»; at gate 2 → «Siguiente: video del reel · jueves 8» (a
    reel's network is only chosen at gate 2, so it is not named);
  - the date is `fechas_propuestas.publicar_en`; without one, the label ends before « · ».
- A small data reader (next to `leerDatosDeInicio`) brings the waiting pieces with their proposed date; Inicio's own
  list is not changed.
- «Guarda dónde quedé» waits for the guided session of change 25.

## 4. Acceptance criteria document

`docs/diseno/criterios-de-aceptacion-firma.md`: reading, signing, after signing, signature dropped, network error,
discarding, spending and accessibility. Each criterion names the test that covers it, or says «solo en el iPhone»; a
closing list gathers what only the real iPhone can confirm (VoiceOver reading the retry, the external keyboard, safe
areas with the sign bar and the post-signature view).

## Testing

- **Unit:** `firmarConReintento` with fake timers (succeeds on the 2nd attempt; three network failures → caída; an
  `{ ok: false }` never retried; the announced texts); `siguientePorFirmar` order and exclusion; `etiquetaDeSiguiente`
  per type and without date; `useFirma` states; each screen shows the dropped-signature block and the post-signature
  view.
- **Integration (`pnpm test:db`):** for each of the four gates, a second call with the same seen version after a
  successful signature returns ok and leaves one signature; a call after a real change by someone else still fails.
- **e2e (phone and desktop):** abort the sign request with Playwright → the retry text, then the dropped block; let the
  next attempt through → signed once; sign and go to the next piece with one tap; nothing left → «No queda nada por
  firmar.»; axe on the post-signature view and the dropped block.

## Rollout

App only: PR, CI, merge with the usual conditions. No migration, no Trigger.
