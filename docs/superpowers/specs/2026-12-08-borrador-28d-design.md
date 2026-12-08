# 28d: autosaved drafts of long text fields

Change 28 (#41), item 14 of `docs/pedido-coni-2026-10-31/pedido-original.md`: «borrador automático en los campos de
texto largos, para que una interrupción no lo borre». Approved by Federico on 2026-12-08 (approach A: drafts on the
device, in localStorage).

## Goal

If Coni is interrupted while writing (a call, switching apps, the phone locking, a reload, a dropped connection), the
text she wrote comes back when she returns to the same field, and she decides whether to use it.

Out of scope: drafts across devices (would need a table, RLS and network writes while typing); single-line inputs; the
network manual of change 18 (does not exist yet; it gets drafts when it is built).

## 1. Pure logic

`lib/dominio/borrador.ts`, no I/O:

```ts
export const VIGENCIA_DEL_BORRADOR_MS = 7 * 24 * 3_600_000
export const ESPERA_DEL_BORRADOR_MS = 1_000

export interface Borrador {
  texto: string
  en: number        // epoch ms of the last write
  base: string      // the saved text when she started this draft
}

export function claveDeBorrador(campo: string, id: string): string   // "borrador:<campo>:<id>"
export function leerBorrador(crudo: string | null): Borrador | null   // parses; malformed → null
export function borradorVigente(b: Borrador | null, guardado: string, ahora: number):
  { texto: string; desactualizado: boolean } | null
```

- `borradorVigente` returns null when there is no draft, it is older than 7 days, or its text equals what is saved
  now. Otherwise it returns the text, and `desactualizado: true` when `base !== guardado` (the saved text changed after
  she started, from another device or a new version by Claude).
- Comparisons trim trailing whitespace only; a draft that differs only by trailing spaces counts as equal.

## 2. Hook

`components/use-borrador.ts`, client:

```ts
export function useBorrador(opciones: {
  campo: string     // stable name per field, e.g. "guion-texto", "idea-propia-nota"
  id: string        // piece, material, idea or setting id; "nuevo" for create forms
  valor: string     // the field's current value
  guardado: string  // the saved value ("" for create forms)
}): {
  recuperado: { texto: string; desactualizado: boolean } | null
  usar: () => string         // returns the draft text and hides the notice; the caller sets its field
  descartar: () => void      // deletes the draft and hides the notice
  limpiar: () => void        // call after a successful save; deletes the draft
}
```

- On mount it reads the key once and computes `recuperado` with `borradorVigente`. While a notice is showing, the 1 s
  wait does not overwrite the stored draft (she has not decided yet). Her latest work wins on leaving: on `pagehide`,
  `visibilitychange` to hidden or unmount, if the box differs from `guardado` and from what it showed when the notice
  appeared, that text is written to the key, keeping the `base` of the draft that was read. Once she uses or discards
  it, writing resumes as usual.
- Writes `ESPERA_DEL_BORRADOR_MS` after the last change, and immediately on `pagehide` and on `visibilitychange` to
  hidden (iPhone app switch). When `valor` equals `guardado` it deletes the key instead of writing.
- `base` is the `guardado` at the moment the first write of this draft happens; later writes keep it.
- Every localStorage call is wrapped: on failure (private mode, quota, SSR) the field keeps working and the error goes
  to `console.error` once per mount. Never thrown to the UI.
- On mount it also sweeps keys with the `borrador:` prefix older than 7 days (cheap, bounded).

## 3. Notice

`components/borrador-recuperado.tsx`: inline above the field, no modal, soft UI tokens.

- Text: «Recuperé lo que estabas escribiendo.» plus, when `desactualizado`, «Es de una versión anterior del texto.»
- Buttons: [Usarlo] (secondary, replaces the field's value; does not save) and [Descartar] (quiet).
- `aria-live="polite"` region; focus does not move. After [Usarlo] focus goes to the field, cursor at the end.
- «Usarlo» never saves, signs or spends: she saves as she always does.

## 4. Fields

Every long text field that exists today (each gets a stable `campo` name and the owning record's id):

| Screen | File | Field(s) |
|---|---|---|
| Script editor | `components/editor-de-guion.tsx` | script, text |
| Instagram text | `components/texto-de-instagram.tsx` | text |
| LinkedIn text | `app/(app)/video/[id]/texto-linkedin.tsx` | text |
| Carousel change, gate 1 | `app/(app)/guion/[id]/pantalla-carrusel.tsx` | «Pedir este cambio» |
| Carousel change, gate 2 | `app/(app)/guion/[id]/puerta-2-carrusel.tsx` | «Pedir este cambio» |
| Own idea | `app/(app)/ideas/idea-propia.tsx` | both text areas (`id: "nuevo"`) |
| Biblioteca upload | `app/(app)/biblioteca/subir/formulario-de-subida.tsx` | both text areas (`id: "nuevo"`) |
| Material card | `app/(app)/biblioteca/materiales/[id]/ficha-editable.tsx` | its text areas |
| Pillar form | `app/(app)/biblioteca/temas/formulario-de-pilar.tsx` | its text area |
| Network form | `app/(app)/biblioteca/temas/formulario-de-red.tsx` | its text area |
| List value | `app/(app)/ajustes/listas/formulario-de-valor.tsx` | its text area |
| AI page | `app/(app)/ajustes/pagina-de-ia/editor-de-pagina-de-ia.tsx` | its text area |

Each screen calls `limpiar()` only after its save action returns `ok: true`; a failed save keeps the draft. A create
form with `id: "nuevo"` clears on success, so the next new item starts empty.

## 5. Tests

- Unit, `borrador.ts`: key format; malformed JSON → null; expiry at 7 days; equal to saved → null; trailing spaces;
  `desactualizado` when base differs.
- Unit, hook (fake timers, jsdom localStorage): writes after 1 s, not before; `pagehide` writes now; equal to saved
  deletes; `limpiar` deletes; notice blocks the wait's overwrite until decided, leaving while deciding keeps what she typed; localStorage throwing does not break and logs;
  sweep removes old keys only.
- Component, one per screen in the table: type, unmount, mount again → notice; [Usarlo] fills the field without
  calling the save action; [Descartar] removes it; a failed save keeps the draft, a successful one clears it.
- E2E (`tests/e2e/borrador.spec.ts` phone, `borrador.escritorio.ts` desktop): type in the script editor, reload, see the
  notice, use it, save, reload, no notice. Same for the own idea form. Axe clean.
- Full unit suite, `pnpm test:db` on anything whose copy changed, and the touched Playwright suites before the PR.

## 6. Rollout

App only. No migration, no Trigger.

## Risks

- Text stays on her phone up to 7 days after she stops editing. It is her own device and her own content about
  public posts; acceptable, and swept after 7 days.
- A screen that remounts its field with a new key mid-edit (version change) would show the notice for the old version:
  covered by `desactualizado`.
- Writing on every keystroke would be slow on long scripts: the 1 s wait avoids it.
