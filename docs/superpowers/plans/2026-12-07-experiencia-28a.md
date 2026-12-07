# Change 28a · System pages, fixed bars, smart «Volver» and two design rules Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Coni sees system pages in Spanish (not found, a screen that failed, the app that failed), no pinned bar ever
covers the control the keyboard focuses or the idea card's buttons, «Volver» on the piece screens, Calendario and the
ideas bank goes back to where she was, and `docs/DESIGN.md` carries the no-countdown and always-light rules.

**Architecture:** One domain module holds the system pages' words (`lib/dominio/pantallas-de-sistema.ts`); two
not-found pages and a `global-error` use it, and the shared `ErrorDePantalla` gains an optional calm line and «Ir a
Inicio». The «Volver» rule is a pure function (`lib/dominio/volver.ts`) fed by a per-tab trail in `sessionStorage`
that a small client tracker in the app layout writes on every path change; a separate client component
`VolverInteligente` reads it after mount (the server always draws «Inicio»). Notices carry `?desde=aviso` from
`rutaDeAviso`. Pinned bars reserve their room with `scroll-padding` on `html`, and a sibling of `HuecoDeFirma`
(`HuecoFlotante`) measures the bars that float above the bottom nav (batch bar, the idea's two actions).

**Tech Stack:** Next.js 16.4.5 App Router, React 19 (`useSyncExternalStore`), Tailwind v4 tokens and `app/globals.css`,
Zod 4, Vitest (jsdom unit, node for source scans, integration against local Supabase), Playwright (projects `app` for
the phone and `escritorio` for a computer), axe.

Spec: `docs/superpowers/specs/2026-12-07-experiencia-28a-design.md` (decided with Federico on 2026-12-07).

## Ajustes a la spec

Places where the code does not match the spec, or the spec leaves something open. The plan follows the code and says
so here; nothing is changed silently.

1. **«Intentar de nuevo» is broken today.** Next 16.4.5 passes `retry` to `error.tsx` and `global-error.tsx`
   (`node_modules/next/dist/client/components/error-boundary.js`: `{ error, reset, retry }`; the docs' version table:
   `retry` stable in 16.3, `unstable_retry` added in 16.2). Both `app/(app)/error.tsx` and
   `app/(app)/biblioteca/error.tsx` read `unstable_retry`, which is now `undefined`: the button does nothing since the
   upgrade to 16.4.5 (#71). Task 2 fixes both (the only change to the Biblioteca's error page) with regression tests,
   and an e2e in Task 7 proves the retry loads the screen again.
2. **The Tab test is two files.** Playwright picks files by suffix (`app`: `*.spec.ts`, `escritorio`:
   `*.escritorio.ts`); the spec's `tests/e2e/barras-no-tapan-foco.ts` would run in no project. It becomes
   `barras-no-tapan-foco.spec.ts` (phone) and `barras-no-tapan-foco.escritorio.ts` (1280 x 900), sharing
   `barras-no-tapan-foco-comun.ts`. The desktop file also walks backwards (Shift+Tab), where the top nav is the one
   that could cover.
3. **`?desde=aviso` on every notice route except Inicio.** Inicio has no «Volver», so `/` stays bare (the daily
   summary push and `pausa_cerrada` keep `url: "/"`). The ajustes and Temas routes get the mark too; it is harmless
   there.
4. **The mark survives the two piece redirects.** `/video/<id>` of a carousel redirects to `/guion/<id>`, and
   `/guion/<id>` of a reel past gate 1 redirects to `/video/<id>`; both dropped the query. Both keep the mark
   (`seguirMarcaDeAviso`, Task 8; redirects in Task 12, with the e2e the spec asks for: a carousel notice on
   `/video/<id>` lands on its screen).
5. **Pushes from Trigger runs get the mark at the next Trigger deploy, not with this change.** `mensajePush` runs in
   the tasks too. No Trigger change is needed: a tapped push opens the app with a full load (`sw.js` calls
   `navigate`), which the rule already treats as «opened directly» and sends to Inicio. The mark matters for the
   in-app notices on Inicio, which the app renders.
6. **Smart «Volver» is its own client component**, `components/ui/volver-inteligente.tsx`, so `Volver` stays a
   server-safe link for its other 22 uses. It goes back with `window.history.back()` (what `router.back()` does) and
   reads the path from `window.location`, so it needs no router hook: the unit tests of the seven screens that render
   it need no new mocks. In its «Volver» form it is still a link whose `href` is the previous screen's path (open in a
   new tab works); a click with a modifier key is left to the browser.
7. **`EstadoSencillo` gets the smart «Volver» too.** It is the piece screen of `guion/[id]` and `video/[id]` in the
   states with nothing to sign (programado, en render...), reached from the calendar like the gates.
8. **Arriving with the browser's back or forward button counts as «opened directly» (Inicio).** The tracker cannot
   know what sits behind that history entry, and a history back could leave the app. A reload is «opened directly»,
   as the spec says.
9. **«Ir a Inicio» on the error pages is a plain `<a href="/">`** (a full load, so whatever broke the screen does not
   come along), in the quiet variant under the secondary «Intentar de nuevo» (one action weighs more). On the two
   not-found pages it is the primary button, a `Link`.
10. **`global-error`:** `lang="es-CL"` like the root layout (the spec said `es`), the app's `globals.css` imported, no
    Geist font loader (the stack falls back to `-apple-system`), a `<title>`, and exactly the spec's words: title,
    «Intentar de nuevo», «Ir a Inicio». Covered by unit tests only: making the root layout fail in an e2e would need
    production code for tests.
11. **Scroll padding only where the nav is shown and pinned:** `html:not([data-letra="grande"]):has(.nav-inferior)`.
    The detail screens hide the nav, so the sign bar's rule (#78) is the only one there. 8 px more than each bar so
    the focus ring clears it too. The batch bar's height changes with its content, so it is measured (`HuecoFlotante`)
    and not a token.
12. **Idea card: cause decided by measuring (Task 14).** Static reading says the rows above the buttons (pillar, hook,
    source, angle, format) end below the top of the bottom nav on a phone. The fix floats the two actions 8 px above
    the nav while the card scrolls under them (the batch bar's pattern, decision 23), in the card from md and at large
    text. If the measurement says otherwise, the implementer stops and reports (Task 14 Step 3). Known limit: a card
    with no «Por qué» ends with its actions, so they cannot float past the card's end.
13. **Desktop:** the new pages sit in the app's 560 px column, like the Biblioteca's not-found and the current error
    page; from md the not-found button keeps its label's width (issue 103).
14. **Forced error for the e2e and the captures:** `revoke select on public.consultas from authenticated`, then
    `/metricas` (its reader throws on that error), and `grant select ... to authenticated` in a `finally`.
15. **The light-theme scan** extends the existing «is light only» test in `tests/unit/diseno-reglas.test.ts` to every
    file of `app/` and `components/` (`dark:` classes) and every stylesheet under `app/`.

## Conventions for every task

- Worktree: `/Users/fede/Projects/estudio-coni/.worktrees/experiencia-28a`, branch `feat/experiencia-28a`. Work only
  there. Never push, deploy, touch staging or production, run SQL against a remote database, or deploy Trigger.
- First time in the worktree: `pnpm install --frozen-lockfile` (it has no `node_modules`).
- Local database for `test:db` and e2e: `colima start` and `pnpm exec supabase start` if they are not running. No
  migration in this change. Never `supabase db reset`.
- Unit: `pnpm exec vitest run --exclude '.worktrees/**' --exclude 'tests/e2e/**' --exclude 'tests/integration/**' <file>`.
- Integration: `pnpm exec vitest run --config vitest.integration.config.ts <file>`.
- e2e: `pnpm exec playwright test <file> --project=app` (phone) or `--project=escritorio` (computer). It builds the
  app first. Never run two Playwright runs at the same time.
- Format with `pnpm exec biome check --write <files>` (safe only, never `--unsafe`). After it, check line 1 of every
  client file you touched is still `"use client"`.
- Stage files by explicit path. Every commit message is English and ends with a blank line and
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- TypeScript strict: no `any`, no `as any`, no `@ts-expect-error`, no non-null assertions, no silent `catch`.
- No em dashes anywhere (code strings, comments, docs, test data). Spanish domain names; comments in English and only
  for the why. Texts for Coni: Chilean Spanish, «tú». Texts of the system pages only in
  `lib/dominio/pantallas-de-sistema.ts`; the «Volver» labels only in `lib/dominio/volver.ts`.
- Colors and type only through the existing tokens; no hex outside `app/globals.css`.
- Never read or print `.env*` or any key.

## File structure

| File | Responsibility |
|---|---|
| `lib/dominio/pantallas-de-sistema.ts` | the words of the system pages |
| `components/error-de-pantalla.tsx` | `PropiedadesDeError` with `retry`; optional calm line and «Ir a Inicio» |
| `app/(app)/error.tsx`, `app/(app)/biblioteca/error.tsx` | read `retry`; the app's adds the calm line and «Ir a Inicio» |
| `components/pagina-no-encontrada.tsx` | the not-found content, shared by the two not-found pages |
| `app/(app)/not-found.tsx` | `notFound()` of any app screen outside the Biblioteca |
| `app/not-found.tsx` | an address outside every route |
| `components/fallo-de-la-app.tsx` | what `global-error` shows |
| `app/global-error.tsx` | the root layout failed: own document |
| `docs/DESIGN.md` | The Always Light Rule, The Undo Window Rule, focus and «Volver» lines |
| `lib/avisos/tipos.ts` | `MARCA_DE_AVISO`, `conMarcaDeAviso`, `vieneDeAviso`, `seguirMarcaDeAviso`; `rutaDeAviso` marks |
| `lib/dominio/volver.ts` | `Rastro`, `rastroAlLlegar`, `leerRastro`, `destinoDeVolver`, labels |
| `components/rastro-de-la-pestana.ts` | read, write and listen to the tab's trail in `sessionStorage` |
| `components/rastro-de-navegacion.tsx` | client tracker, mounted in the app layout |
| `app/(app)/layout.tsx` | mounts the tracker |
| `components/ui/volver-inteligente.tsx` | the smart «Volver» |
| `app/(app)/guion/[id]/pantalla-guion.tsx`, `pantalla-carrusel.tsx`, `puerta-2-carrusel.tsx`, `app/(app)/video/[id]/pantalla-video.tsx`, `components/estado-sencillo.tsx`, `app/(app)/calendario/page.tsx`, `app/(app)/ideas/banco-de-ideas.tsx` | use `VolverInteligente` |
| `app/(app)/video/[id]/page.tsx`, `app/(app)/guion/[id]/page.tsx` | redirects keep the notice's mark |
| `components/ui/hueco-flotante.tsx` | `huecoDeBarra` and `HuecoFlotante` |
| `components/barra-de-lote.tsx` | `data-barra-flotante` and `HuecoFlotante` |
| `app/globals.css` | `--alto-nav-arriba`, the scroll padding rules, `.acciones-de-idea` |
| `tests/unit/pantallas-de-sistema.test.tsx` | the module, the two not-found pages, `global-error` |
| `tests/unit/error-de-pantalla.test.tsx`, `tests/unit/biblioteca-pantallas-propias.test.tsx` | `retry`; calm line and «Ir a Inicio» |
| `tests/unit/diseno-reglas.test.ts` | light-theme scan, the two rules in DESIGN.md |
| `tests/unit/avisos.test.ts`, `tests/unit/service-worker.test.ts` | the notice's mark |
| `tests/integration/avisos-push.test.ts`, `tests/integration/avisar-limite.test.ts` | the marked route |
| `tests/unit/volver.test.ts` | the rule |
| `tests/unit/rastro-de-navegacion.test.tsx` | the tracker and its place in the layout |
| `tests/unit/biblioteca-armazon.test.tsx` | mocks the tracker for its static render |
| `tests/unit/volver-inteligente.test.tsx`, `tests/unit/volver-en-pantallas.test.ts` | the component and where it is used |
| `tests/unit/hueco-flotante.test.tsx`, `tests/unit/barra-de-lote.test.tsx`, `tests/unit/banco-de-ideas.test.tsx` | the room of the floating bars, the CSS rules, the idea's actions |
| `tests/e2e/pantallas-de-sistema.spec.ts` | phone: not found, root not found, forced error and retry, axe |
| `tests/e2e/volver.spec.ts`, `tests/e2e/volver.escritorio.ts` | calendar, ideas, notice, direct, reload, redirects |
| `tests/e2e/avisos.spec.ts` | the notice's URL now carries the mark |
| `tests/e2e/barras-no-tapan-foco-comun.ts`, `.spec.ts`, `.escritorio.ts` | the Tab walk |
| `tests/e2e/carta-de-idea.spec.ts` | the idea's actions never under the nav; diagnostic measurement |
| `tests/e2e/pantallas-de-sistema.escritorio.ts` | widths, axe and captures |
| `docs/TRASPASO.md` | 28a section |

## Batches

| Batch | Tasks | Needs |
|---|---|---|
| Lote 1 · System pages and design rules | 1, 2, 3, 4, 5, 6, 7 | nothing |
| Lote 2 · «Volver» | 8, 9, 10, 11, 12 | nothing (Lote 1 only for a green full suite) |
| Lote 3 · Bars, idea card, desktop, captures, handover, verification | 13, 14, 15, 16, 17, 18 | Lotes 1 and 2 (captures and the full verification) |

Each batch is one implementer. Read «Ajustes a la spec» and «Conventions for every task» before starting.

---

# Lote 1 · System pages and design rules (one implementer)

### Task 1: The words of the system pages

**Files:**
- Create: `lib/dominio/pantallas-de-sistema.ts`
- Create: `tests/unit/pantallas-de-sistema.test.tsx`

- [ ] **Step 1: Write the failing test**

`tests/unit/pantallas-de-sistema.test.tsx`:

```tsx
import { describe, expect, it } from "vitest"
import { TEXTOS_DE_SISTEMA } from "@/lib/dominio/pantallas-de-sistema"

describe("the words of the system pages (change 28a)", () => {
  it("says it plainly, in Chilean Spanish, with no em dash", () => {
    expect(TEXTOS_DE_SISTEMA).toEqual({
      noEncontrada: "No encontré esta página.",
      quizasDescartada: "Puede que la pieza se haya descartado.",
      pantallaFallida: "No pude cargar esta pantalla.",
      nadaPerdido: "No se perdió nada de lo que ya firmaste.",
      appFallida: "No pude cargar Conidolly.",
      puedeSerLaConexion: "Puede ser la conexión.",
      intentarDeNuevo: "Intentar de nuevo",
      irAInicio: "Ir a Inicio",
    })
    for (const texto of Object.values(TEXTOS_DE_SISTEMA)) expect(texto).not.toContain("\u2014")
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm exec vitest run --exclude '.worktrees/**' --exclude 'tests/e2e/**' --exclude 'tests/integration/**' tests/unit/pantallas-de-sistema.test.tsx`
Expected: FAIL, `Failed to resolve import "@/lib/dominio/pantallas-de-sistema"`.

- [ ] **Step 3: Write the module**

`lib/dominio/pantallas-de-sistema.ts`:

```ts
import { NOMBRE_DE_LA_APP } from "@/lib/diseno/marca"

/**
 * The words of the system pages (change 28a): a page that is not there, a screen that could not load and the app
 * that could not load. The pages and ErrorDePantalla read them from here, never inline.
 */
export const TEXTOS_DE_SISTEMA = {
  noEncontrada: "No encontré esta página.",
  quizasDescartada: "Puede que la pieza se haya descartado.",
  pantallaFallida: "No pude cargar esta pantalla.",
  nadaPerdido: "No se perdió nada de lo que ya firmaste.",
  appFallida: `No pude cargar ${NOMBRE_DE_LA_APP}.`,
  puedeSerLaConexion: "Puede ser la conexión.",
  intentarDeNuevo: "Intentar de nuevo",
  irAInicio: "Ir a Inicio",
} as const
```

- [ ] **Step 4: Run it to verify it passes**

Run: the command of Step 2.
Expected: PASS (1 test).

- [ ] **Step 5: Commit**

```bash
pnpm exec biome check --write lib/dominio/pantallas-de-sistema.ts tests/unit/pantallas-de-sistema.test.tsx
git add lib/dominio/pantallas-de-sistema.ts tests/unit/pantallas-de-sistema.test.tsx
git commit -m "Keep the system pages' words in one domain module

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 2: «Intentar de nuevo» calls Next 16.4's `retry`

**Files:**
- Modify: `components/error-de-pantalla.tsx`
- Modify: `app/(app)/error.tsx`
- Modify: `app/(app)/biblioteca/error.tsx`
- Modify: `tests/unit/error-de-pantalla.test.tsx`
- Modify: `tests/unit/biblioteca-pantallas-propias.test.tsx`

- [ ] **Step 1: Turn the existing tests into the regression tests**

In `tests/unit/error-de-pantalla.test.tsx`, first test: rename the spy and the prop.

```tsx
    const reset = vi.fn()
    const retry = vi.fn()
    render(<ErrorDePantalla error={new Error("boom")} reset={reset} retry={retry} />)
```

and the assertions after the click:

```tsx
    // Next 16.4 passes `retry` (stable since 16.3); reset() alone re-renders without fetching again.
    expect(retry).toHaveBeenCalledTimes(1)
    expect(reset).not.toHaveBeenCalled()
```

In the other three tests of that file, replace every `unstable_retry={vi.fn()}` with `retry={vi.fn()}`.

In `tests/unit/biblioteca-pantallas-propias.test.tsx`, test «says it could not load, logs why for WAV and lets her try
again»:

```tsx
    const reset = vi.fn()
    const retry = vi.fn()
    render(<ErrorDeLaBiblioteca error={new Error("boom")} reset={reset} retry={retry} />)
    expect(screen.getByText("No pude cargar la Biblioteca.")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Intentar de nuevo" }))
    expect(retry).toHaveBeenCalledTimes(1)
```

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm exec vitest run --exclude '.worktrees/**' --exclude 'tests/e2e/**' --exclude 'tests/integration/**' tests/unit/error-de-pantalla.test.tsx tests/unit/biblioteca-pantallas-propias.test.tsx`
Expected: FAIL in both «Intentar de nuevo» tests: `expected "spy" to be called 1 times, but got 0 times` (the pages
read `unstable_retry`, which Next no longer passes).

- [ ] **Step 3: Read `retry`**

In `components/error-de-pantalla.tsx`, replace the interface and the comment above `ErrorDePantalla`:

```tsx
/** What an error.tsx receives from Next 16.4: `retry` became stable in 16.3 and `unstable_retry` is no longer passed. */
export interface PropiedadesDeError {
  error: Error & { digest?: string }
  reset: () => void
  retry: () => void
}
```

```tsx
// A screen that could not load says why in one sentence and offers the way forward (brandkit 9.6). "Intentar de
// nuevo" uses retry, which fetches the segment again: reset() alone re-renders the same failed server read.
```

`app/(app)/error.tsx`:

```tsx
"use client"

import { ErrorDePantalla, type PropiedadesDeError } from "@/components/error-de-pantalla"

export default function ErrorDeLaApp({ error, retry }: PropiedadesDeError) {
  return (
    <ErrorDePantalla
      error={error}
      titulo="No pude cargar esta pantalla."
      registro="Una pantalla no pudo cargar"
      reintentar={retry}
    />
  )
}
```

`app/(app)/biblioteca/error.tsx`: same change, `({ error, retry }: PropiedadesDeError)` and `reintentar={retry}`.

- [ ] **Step 4: Run them to verify they pass**

Run: the command of Step 2.
Expected: PASS.

Run: `grep -rn "unstable_retry" app components tests`
Expected: no output.

- [ ] **Step 5: Commit**

```bash
pnpm exec biome check --write components/error-de-pantalla.tsx "app/(app)/error.tsx" "app/(app)/biblioteca/error.tsx" tests/unit/error-de-pantalla.test.tsx tests/unit/biblioteca-pantallas-propias.test.tsx
git add components/error-de-pantalla.tsx "app/(app)/error.tsx" "app/(app)/biblioteca/error.tsx" tests/unit/error-de-pantalla.test.tsx tests/unit/biblioteca-pantallas-propias.test.tsx
git commit -m "Call Next 16.4's retry from the error pages: unstable_retry is no longer passed

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 3: The app's error page says nothing signed was lost and offers «Ir a Inicio»

**Files:**
- Modify: `components/error-de-pantalla.tsx`
- Modify: `app/(app)/error.tsx`
- Modify: `tests/unit/error-de-pantalla.test.tsx`
- Modify: `tests/unit/biblioteca-pantallas-propias.test.tsx`

- [ ] **Step 1: Write the failing tests**

Append to the `describe` of `tests/unit/error-de-pantalla.test.tsx`:

```tsx
  it("says nothing she signed was lost and offers Inicio as a full load, under the retry (change 28a)", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    avisar.mockResolvedValue({ ok: true })
    render(<ErrorDePantalla error={new Error("boom")} reset={vi.fn()} retry={vi.fn()} />)

    expect(screen.getByText("No se perdió nada de lo que ya firmaste.")).toBeInTheDocument()
    const inicio = screen.getByRole("link", { name: "Ir a Inicio" })
    expect(inicio).toHaveAttribute("href", "/")
    expect(inicio).not.toHaveAttribute("data-next-link")
    const reintentar = screen.getByRole("button", { name: "Intentar de nuevo" })
    expect(reintentar.compareDocumentPosition(inicio) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it("takes its words from the domain module, never inline", async () => {
    const { readFileSync } = await import("node:fs")
    const fuente = readFileSync("app/(app)/error.tsx", "utf-8")
    expect(fuente).toContain("TEXTOS_DE_SISTEMA.pantallaFallida")
    expect(fuente).not.toContain("No pude cargar esta pantalla.")
  })
```

Append to the `describe` of `tests/unit/biblioteca-pantallas-propias.test.tsx`:

```tsx
  it("keeps the Biblioteca's error page as it was: no calm line and no Ir a Inicio", () => {
    const registro = vi.spyOn(console, "error").mockImplementation(() => {})
    render(<ErrorDeLaBiblioteca error={new Error("boom")} reset={vi.fn()} retry={vi.fn()} />)
    expect(screen.queryByText("No se perdió nada de lo que ya firmaste.")).not.toBeInTheDocument()
    expect(screen.queryByRole("link", { name: "Ir a Inicio" })).not.toBeInTheDocument()
    registro.mockRestore()
  })
```

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm exec vitest run --exclude '.worktrees/**' --exclude 'tests/e2e/**' --exclude 'tests/integration/**' tests/unit/error-de-pantalla.test.tsx tests/unit/biblioteca-pantallas-propias.test.tsx`
Expected: FAIL in the two new tests of `error-de-pantalla.test.tsx` (`Unable to find an element with the text: No se
perdió...`, and the source still inlines the title). The Biblioteca test passes already (it guards the next step).

- [ ] **Step 3: Implement**

`components/error-de-pantalla.tsx`, the whole file after the change:

```tsx
"use client"

import { type ReactNode, useEffect, useState } from "react"
import { avisarErrorDePantallaAccion } from "@/app/(app)/acciones-avisar"
import { Boton } from "@/components/ui/boton"
import { clasesDeBoton } from "@/components/ui/clases-de-boton"
import { LineaDeEstado } from "@/components/ui/linea-de-estado"
import { TEXTO_LE_AVISE } from "@/lib/dominio/avisar-a-federico"
import { TEXTOS_DE_SISTEMA } from "@/lib/dominio/pantallas-de-sistema"

/** What an error.tsx receives from Next 16.4: `retry` became stable in 16.3 and `unstable_retry` is no longer passed. */
export interface PropiedadesDeError {
  error: Error & { digest?: string }
  reset: () => void
  retry: () => void
}

interface Propiedades {
  error: Error & { digest?: string }
  titulo: ReactNode
  /** The line WAV reads in the console, next to the error. */
  registro: string
  reintentar: () => void
  /** What is safe despite the error, said under it (change 28a). */
  calma?: string
  /** «Ir a Inicio» under the retry (change 28a). */
  irAInicio?: boolean
}

// A screen that could not load says why in one sentence and offers the way forward (brandkit 9.6). "Intentar de
// nuevo" uses retry, which fetches the segment again: reset() alone re-renders the same failed server read.
export function ErrorDePantalla({ error, titulo, registro, reintentar, calma, irAInicio = false }: Propiedades) {
  // The error WAV's email went out for: a retry that fails again brings a new error, told (or not) on its own.
  const [avisadoDe, setAvisadoDe] = useState<Error | null>(null)
  const avisado = avisadoDe === error

  useEffect(() => {
    console.error(registro, error)
  }, [registro, error])

  // Issue 111: WAV hears about it without her doing anything; the screen says so only once the email went out. When it
  // cannot go out (often the same lost connection), she still has the retry and WAV still has the log above.
  useEffect(() => {
    let vigente = true
    avisarErrorDePantallaAccion(error.digest ? { registro, digest: error.digest } : { registro })
      .then((resultado) => {
        if (!resultado.ok) console.error("No pude avisarle a WAV de esta pantalla", resultado.error)
        else if (vigente) setAvisadoDe(error)
      })
      .catch((falla: unknown) => console.error("No pude avisarle a WAV de esta pantalla", falla))
    return () => {
      vigente = false
    }
  }, [registro, error])

  return (
    <div className="grid gap-4">
      <LineaDeEstado
        tipo="error"
        titulo={<strong className="font-semibold">{titulo}</strong>}
        tituloEnTinta
        detalle={
          avisado ? `${TEXTOS_DE_SISTEMA.puedeSerLaConexion} ${TEXTO_LE_AVISE}` : TEXTOS_DE_SISTEMA.puedeSerLaConexion
        }
      />
      {calma ? <p className="text-cuerpo">{calma}</p> : null}
      <Boton variante="secundario" onClick={reintentar}>
        {TEXTOS_DE_SISTEMA.intentarDeNuevo}
      </Boton>
      {irAInicio ? (
        // A full load, not a client navigation: whatever broke this screen does not come along to Inicio.
        <a href="/" className={clasesDeBoton({ variante: "callado" })}>
          {TEXTOS_DE_SISTEMA.irAInicio}
        </a>
      ) : null}
    </div>
  )
}
```

`app/(app)/error.tsx`:

```tsx
"use client"

import { ErrorDePantalla, type PropiedadesDeError } from "@/components/error-de-pantalla"
import { TEXTOS_DE_SISTEMA } from "@/lib/dominio/pantallas-de-sistema"

// Any app screen outside the Biblioteca that could not load (change 28a: it says what is safe and the way to Inicio).
export default function ErrorDeLaApp({ error, retry }: PropiedadesDeError) {
  return (
    <ErrorDePantalla
      error={error}
      titulo={TEXTOS_DE_SISTEMA.pantallaFallida}
      registro="Una pantalla no pudo cargar"
      reintentar={retry}
      calma={TEXTOS_DE_SISTEMA.nadaPerdido}
      irAInicio
    />
  )
}
```

- [ ] **Step 4: Run them to verify they pass**

Run: the command of Step 2.
Expected: PASS (every test of both files).

- [ ] **Step 5: Commit**

```bash
pnpm exec biome check --write components/error-de-pantalla.tsx "app/(app)/error.tsx" tests/unit/error-de-pantalla.test.tsx tests/unit/biblioteca-pantallas-propias.test.tsx
git add components/error-de-pantalla.tsx "app/(app)/error.tsx" tests/unit/error-de-pantalla.test.tsx tests/unit/biblioteca-pantallas-propias.test.tsx
git commit -m "Say nothing signed was lost on the app's error page and offer Ir a Inicio

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 4: The two not-found pages

**Files:**
- Create: `components/pagina-no-encontrada.tsx`
- Create: `app/(app)/not-found.tsx`
- Create: `app/not-found.tsx`
- Modify: `tests/unit/pantallas-de-sistema.test.tsx`

- [ ] **Step 1: Write the failing tests**

Add to `tests/unit/pantallas-de-sistema.test.tsx` (merge the imports at the top of the file):

```tsx
import { readFileSync } from "node:fs"
import { render, screen } from "@testing-library/react"
import NoEncontradaEnLaApp from "@/app/(app)/not-found"
import NoEncontrada from "@/app/not-found"

describe("the not-found pages (change 28a)", () => {
  it("inside the app: says it did not find it, why it may be, and the way to Inicio as the main button", () => {
    render(<NoEncontradaEnLaApp />)
    expect(screen.getByRole("heading", { level: 1, name: "No encontré esta página." })).toBeInTheDocument()
    expect(screen.getByText("Puede que la pieza se haya descartado.")).toBeInTheDocument()
    const inicio = screen.getByRole("link", { name: "Ir a Inicio" })
    expect(inicio).toHaveAttribute("href", "/")
    expect(inicio).toHaveClass("bg-tinta", "md:w-fit")
  })

  it("outside the app's routes: the same words under the wordmark, in a column of its own", () => {
    const { container } = render(<NoEncontrada />)
    expect(screen.getByRole("img", { name: "Conidolly" })).toBeInTheDocument()
    expect(screen.getByRole("heading", { level: 1, name: "No encontré esta página." })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Ir a Inicio" })).toHaveAttribute("href", "/")
    expect(container.querySelector("main")).toHaveClass("max-w-[560px]")
  })

  it("never inlines its words", () => {
    const fuente = readFileSync("components/pagina-no-encontrada.tsx", "utf-8")
    for (const texto of ["No encontré esta página.", "Puede que la pieza", "Ir a Inicio"]) {
      expect(fuente).not.toContain(texto)
    }
  })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm exec vitest run --exclude '.worktrees/**' --exclude 'tests/e2e/**' --exclude 'tests/integration/**' tests/unit/pantallas-de-sistema.test.tsx`
Expected: FAIL, `Failed to resolve import "@/app/(app)/not-found"`.

- [ ] **Step 3: Implement**

`components/pagina-no-encontrada.tsx`:

```tsx
import Link from "next/link"
import { clasesDeBoton } from "@/components/ui/clases-de-boton"
import { TEXTOS_DE_SISTEMA } from "@/lib/dominio/pantallas-de-sistema"

/**
 * What a page that is not there says (change 28a), most often a notice whose piece was discarded: plain words and
 * the way to Inicio. On a computer the button keeps its label's width (issue 103).
 */
export function PaginaNoEncontrada() {
  return (
    <div className="grid gap-4">
      <h1 className="text-pantalla text-balance">{TEXTOS_DE_SISTEMA.noEncontrada}</h1>
      <p className="text-cuerpo text-apagado">{TEXTOS_DE_SISTEMA.quizasDescartada}</p>
      <Link href="/" className={clasesDeBoton({ className: "mt-2 md:w-fit" })}>
        {TEXTOS_DE_SISTEMA.irAInicio}
      </Link>
    </div>
  )
}
```

`app/(app)/not-found.tsx`:

```tsx
import { PaginaNoEncontrada } from "@/components/pagina-no-encontrada"

// What `notFound()` of any app screen outside the Biblioteca shows, inside the app's layout (change 28a). The
// Biblioteca keeps its own page. With loading.tsx streaming, this answers HTTP 200: tests read the words.
export default function NoEncontradaEnLaApp() {
  return <PaginaNoEncontrada />
}
```

`app/not-found.tsx`:

```tsx
import { PaginaNoEncontrada } from "@/components/pagina-no-encontrada"
import { Wordmark } from "@/components/ui/wordmark"

// An address outside every route (change 28a): no app layout here, so the page brings the sign-in screen's column.
export default function NoEncontrada() {
  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-[560px] content-start px-5 pt-[max(2rem,env(safe-area-inset-top))] pb-[var(--final-pagina)]">
      <Wordmark className="mb-16" />
      <PaginaNoEncontrada />
    </main>
  )
}
```

- [ ] **Step 4: Run them to verify they pass**

Run: the command of Step 2.
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
pnpm exec biome check --write components/pagina-no-encontrada.tsx "app/(app)/not-found.tsx" app/not-found.tsx tests/unit/pantallas-de-sistema.test.tsx
git add components/pagina-no-encontrada.tsx "app/(app)/not-found.tsx" app/not-found.tsx tests/unit/pantallas-de-sistema.test.tsx
git commit -m "Say a missing page in Spanish, inside the app and outside it, with the way to Inicio

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 5: `global-error`

**Files:**
- Create: `components/fallo-de-la-app.tsx`
- Create: `app/global-error.tsx`
- Modify: `tests/unit/pantallas-de-sistema.test.tsx`

- [ ] **Step 1: Write the failing tests**

Add to `tests/unit/pantallas-de-sistema.test.tsx` (merge imports):

```tsx
import { fireEvent } from "@testing-library/react"
import { renderToStaticMarkup } from "react-dom/server"
import { vi } from "vitest"
import ErrorGeneral from "@/app/global-error"
import { FalloDeLaApp } from "@/components/fallo-de-la-app"

describe("global-error (change 28a)", () => {
  it("brings its own light document in Chilean Spanish, since it replaces the root layout", () => {
    const html = renderToStaticMarkup(<ErrorGeneral error={new Error("boom")} reset={vi.fn()} retry={vi.fn()} />)
    expect(html).toMatch(/^<html lang="es-CL">/)
    expect(html).toContain("<body")
    expect(html).toContain("<title>Conidolly</title>")
    expect(html).toContain("No pude cargar Conidolly.")
  })

  it("tries again with retry and goes to Inicio with a full load", () => {
    const retry = vi.fn()
    render(<FalloDeLaApp reintentar={retry} />)
    expect(screen.getByRole("heading", { level: 1, name: "No pude cargar Conidolly." })).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Intentar de nuevo" }))
    expect(retry).toHaveBeenCalledTimes(1)
    expect(screen.getByRole("link", { name: "Ir a Inicio" })).toHaveAttribute("href", "/")
  })

  it("uses plain markup only: no Link, no LineaDeEstado, no font loader, no inline words", () => {
    const pagina = readFileSync("app/global-error.tsx", "utf-8")
    const contenido = readFileSync("components/fallo-de-la-app.tsx", "utf-8")
    expect(pagina).toContain('import "./globals.css"')
    expect(pagina).not.toContain("geist")
    expect(contenido).not.toContain("next/link")
    expect(contenido).not.toContain("LineaDeEstado")
    expect(contenido).not.toContain("No pude cargar")
  })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm exec vitest run --exclude '.worktrees/**' --exclude 'tests/e2e/**' --exclude 'tests/integration/**' tests/unit/pantallas-de-sistema.test.tsx`
Expected: FAIL, `Failed to resolve import "@/app/global-error"`.

- [ ] **Step 3: Implement**

`components/fallo-de-la-app.tsx`:

```tsx
import { clasesDeBoton } from "@/components/ui/clases-de-boton"
import { TEXTOS_DE_SISTEMA } from "@/lib/dominio/pantallas-de-sistema"

/**
 * What global-error shows when the root layout itself failed (change 28a). Plain markup and the app's tokens only:
 * no Link (the router may be what failed) and no status component. «Ir a Inicio» is a full load.
 */
export function FalloDeLaApp({ reintentar }: { reintentar: () => void }) {
  return (
    <div className="grid gap-4">
      <h1 className="text-pantalla text-balance">{TEXTOS_DE_SISTEMA.appFallida}</h1>
      <button type="button" onClick={reintentar} className={clasesDeBoton({ variante: "secundario" })}>
        {TEXTOS_DE_SISTEMA.intentarDeNuevo}
      </button>
      <a href="/" className={clasesDeBoton({ variante: "callado" })}>
        {TEXTOS_DE_SISTEMA.irAInicio}
      </a>
    </div>
  )
}
```

`app/global-error.tsx`:

```tsx
"use client"

import "./globals.css"
import { useEffect } from "react"
import { FalloDeLaApp } from "@/components/fallo-de-la-app"
import { NOMBRE_DE_LA_APP } from "@/lib/diseno/marca"

interface Propiedades {
  error: unknown
  reset: () => void
  retry: () => void
}

// The root layout itself failed (change 28a). This replaces it, so it brings its own document: Chilean Spanish, the
// app's stylesheet (light only, as globals.css says) and nothing else, no provider, font loader or session, since any
// of those may be what failed.
export default function ErrorGeneral({ error, retry }: Propiedades) {
  useEffect(() => {
    console.error("La app no pudo cargar", error)
  }, [error])

  return (
    <html lang="es-CL">
      <body className="min-h-dvh">
        <title>{NOMBRE_DE_LA_APP}</title>
        <main className="mx-auto grid min-h-dvh w-full max-w-[560px] content-start px-5 pt-[max(2rem,env(safe-area-inset-top))] pb-[var(--final-pagina)]">
          <FalloDeLaApp reintentar={retry} />
        </main>
      </body>
    </html>
  )
}
```

- [ ] **Step 4: Run them to verify they pass**

Run: the command of Step 2.
Expected: PASS. If Biome moved `import "./globals.css"` in Step 5, the source test still finds it; check line 1 is
still `"use client"`.

- [ ] **Step 5: Commit**

```bash
pnpm exec biome check --write components/fallo-de-la-app.tsx app/global-error.tsx tests/unit/pantallas-de-sistema.test.tsx
head -1 app/global-error.tsx
git add components/fallo-de-la-app.tsx app/global-error.tsx tests/unit/pantallas-de-sistema.test.tsx
git commit -m "Give the app a global error page of its own, in Spanish and light

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 6: The two design rules

**Files:**
- Modify: `docs/DESIGN.md`
- Modify: `tests/unit/diseno-reglas.test.ts`

- [ ] **Step 1: Write the failing tests**

In `tests/unit/diseno-reglas.test.ts`, right after the test «is light only: no dark block and no system colour-scheme
switch», add:

```ts
  it("follows the light theme only, even when the iPhone is dark: no dark: class and no dark media query", () => {
    const hojas = archivos("app", [".css"])
    expect(CODIGO.filter((ruta) => /(^|[\s"'`])dark:[a-z[]/.test(leer(ruta)))).toEqual([])
    expect(hojas.filter((ruta) => /prefers-color-scheme\s*:\s*dark/.test(leer(ruta)))).toEqual([])
    expect(hojas.length).toBeGreaterThanOrEqual(2)
  })

  it("writes down change 28a's two rules in DESIGN.md", () => {
    const diseno = leer("docs/DESIGN.md")
    expect(diseno).toContain("**The Always Light Rule.**")
    expect(diseno).toContain("**The Undo Window Rule.**")
    expect(diseno).toContain("El «Deshacer» de 8 s")
    expect(diseno).not.toContain("\u2014")
  })
```

- [ ] **Step 2: Run them to verify they fail, and that the scan bites**

Run: `pnpm exec vitest run --exclude '.worktrees/**' --exclude 'tests/e2e/**' --exclude 'tests/integration/**' tests/unit/diseno-reglas.test.ts`
Expected: FAIL only in «writes down change 28a's two rules» (`expected ... to contain "**The Always Light Rule.**"`).
The scan passes: there is no `dark:` today.

Prove the scan can fail: `printf '\nexport const PRUEBA_OSCURA = "dark:bg-tinta"\n' >> components/ui/icono.ts`, run the
same command, see «follows the light theme only» FAIL with `["components/ui/icono.ts"]`, then
`git checkout components/ui/icono.ts`.

- [ ] **Step 3: Write the rules**

In `docs/DESIGN.md`, section `## 2. Colors`, `### Named Rules`, after «The Relief Is Not A Boundary Rule» paragraph,
add:

```markdown
**The Always Light Rule.** Conidolly y la Biblioteca van siempre en tema claro (decidido por Coni el 31-10-2026):
`color-scheme: light`, sin clases `dark:` ni `prefers-color-scheme: dark`, aunque el iPhone esté en modo oscuro.
`tests/unit/diseno-reglas.test.ts` lo revisa en todo `app/`, `components/` y las hojas de estilo.
```

In section `### Navigation`, after its paragraph, add:

```markdown
Lo que el teclado enfoca nunca queda bajo una barra fija (WCAG 2.2, 2.4.11): la página reserva el alto de la barra
inferior (arriba desde md), el de la barra que flota sobre ella (la de lote o las acciones de la carta de idea) y el de
la barra de firma. «Volver» en las piezas, el Calendario y el banco de ideas vuelve a la pantalla anterior si Coni
llegó navegando en la app; si llegó desde un aviso, o abrió la pantalla directo, lleva a Inicio.
```

In section `### Avisos y estados`, after the line that ends «con "Deshacer" después de firmar o gastar.», add:

```markdown

**The Undo Window Rule.** Ninguna cuenta regresiva exige actuar a tiempo. Si hay una ventana, es para deshacer lo que
ya se hizo. El «Deshacer» de 8 s después de firmar o gastar se queda: deshace, no le pide a Coni que actúe. Protege
los cambios 22 y 23; la aprobación diferida de 10 s de PostIA la descartó Coni el 31-10-2026.
```

In section `### Don't:`, add as the last bullet:

```markdown
- **Don't** poner una cuenta regresiva que exija actuar antes de que termine, ni seguir el modo oscuro del sistema.
```

- [ ] **Step 4: Run them to verify they pass**

Run: the command of Step 2.
Expected: PASS.

Run: `perl -CSD -ne 'print "$.:$_" if /\x{2014}/' docs/DESIGN.md`
Expected: no output.

- [ ] **Step 5: Commit**

```bash
pnpm exec biome check --write tests/unit/diseno-reglas.test.ts
git add docs/DESIGN.md tests/unit/diseno-reglas.test.ts
git commit -m "Write down the always-light and undo-window rules, and scan for any dark theme

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 7: The system pages in the browser

**Files:**
- Create: `tests/e2e/pantallas-de-sistema.spec.ts`

Everything this test needs was built in Tasks 2 to 5; it may pass at once. It is the e2e the spec asks for, and it
proves `retry` end to end.

- [ ] **Step 1: Write the test**

`tests/e2e/pantallas-de-sistema.spec.ts`:

```ts
import { randomUUID } from "node:crypto"
import { expect, test } from "@playwright/test"
import { pool } from "../integration/db"
import { alerta, bloquearRedExterna, configurarServicios, revisarConAxe, tocarHastaLlegar } from "./ayudas"

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  await configurarServicios()
})

test.afterAll(async () => {
  await pool.query("grant select on public.consultas to authenticated")
})

test("a piece that is not there shows the app's own page in Spanish, with the way to Inicio", async ({ page }) => {
  await page.goto(`/guion/${randomUUID()}`)
  await expect(page.getByRole("heading", { level: 1, name: "No encontré esta página." })).toBeVisible()
  await expect(page.getByText("Puede que la pieza se haya descartado.")).toBeVisible()
  expect(await revisarConAxe(page, "no encontrada")).toEqual([])
  await tocarHastaLlegar(page, page.getByRole("link", { name: "Ir a Inicio" }), /\/$/)
})

test("an address that is not even a piece's shows the same page", async ({ page }) => {
  await page.goto("/video/no-es-un-id")
  await expect(page.getByRole("heading", { level: 1, name: "No encontré esta página." })).toBeVisible()
})

test("an address outside the app's routes shows the root page, under the wordmark", async ({ page }) => {
  await page.goto("/esta-direccion-no-existe")
  await expect(page.getByRole("img", { name: "Conidolly" })).toBeVisible()
  await expect(page.getByRole("heading", { level: 1, name: "No encontré esta página." })).toBeVisible()
  await expect(page.getByRole("link", { name: "Ir a Inicio" })).toHaveAttribute("href", "/")
  expect(await revisarConAxe(page, "raíz no encontrada")).toEqual([])
})

test("a screen that fails says nothing signed was lost, and Intentar de nuevo loads it again", async ({ page }) => {
  // Métricas throws when it cannot read the consultations: the app's error page shows. Restored in finally.
  await pool.query("revoke select on public.consultas from authenticated")
  try {
    await page.goto("/metricas")
    await expect(alerta(page, "No pude cargar esta pantalla.")).toBeVisible()
    await expect(page.getByText("No se perdió nada de lo que ya firmaste.")).toBeVisible()
    await expect(page.getByRole("link", { name: "Ir a Inicio" })).toHaveAttribute("href", "/")
    expect(await revisarConAxe(page, "pantalla con error")).toEqual([])
  } finally {
    await pool.query("grant select on public.consultas to authenticated")
  }
  await page.getByRole("button", { name: "Intentar de nuevo" }).click()
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  await expect(alerta(page, "No pude cargar esta pantalla.")).toHaveCount(0)
})
```

- [ ] **Step 2: Run it**

Run: `pnpm exec playwright test tests/e2e/pantallas-de-sistema.spec.ts --project=app`
Expected: PASS (4 tests). If the last test fails at «Intentar de nuevo», Task 2 is not in: go back to it.

- [ ] **Step 3: Commit**

```bash
pnpm exec biome check --write tests/e2e/pantallas-de-sistema.spec.ts
git add tests/e2e/pantallas-de-sistema.spec.ts
git commit -m "Check the system pages and the retry in the browser

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

# Lote 2 · «Volver» (one implementer)

### Task 8: Notices carry `?desde=aviso`

**Files:**
- Modify: `lib/avisos/tipos.ts`
- Modify: `tests/unit/avisos.test.ts`
- Modify: `tests/unit/service-worker.test.ts`
- Modify: `tests/integration/avisos-push.test.ts:74`
- Modify: `tests/integration/avisar-limite.test.ts:71`
- Modify: `tests/e2e/avisos.spec.ts:189`

- [ ] **Step 1: Write the failing tests**

In `tests/unit/avisos.test.ts`, change the import to:

```ts
import {
  conMarcaDeAviso,
  esTipoDeAviso,
  mensajePush,
  rutaDeAviso,
  seguirMarcaDeAviso,
  TIPOS_DE_AVISO,
  TITULO_DE_PUSH,
  vieneDeAviso,
} from "@/lib/avisos/tipos"
```

Update the existing expectations (the routes now carry the mark):

- «avisos de subir a mano»: `"/video/p1?desde=aviso"` in both `rutaDeAviso(aviso)` and `url`.
- «aviso de la revisión anual»: `"/ajustes/datos-personales?desde=aviso"` in both places.
- «aviso del límite del mes»: `"/ajustes/presupuesto?desde=aviso"` in both places.
- «aviso del equilibrio de un ángulo»: `"/biblioteca/temas?desde=aviso"` in both places.
- «aviso de pausa cerrada» keeps `url: "/"`.

Append:

```ts
describe("la marca de aviso (cambio 28a)", () => {
  it("marks every notice route that opens a screen, so its «Volver» goes to Inicio", () => {
    for (const tipo of TIPOS_DE_AVISO) {
      const ruta = rutaDeAviso({ tipo, piezaId: "p1" })
      expect(vieneDeAviso(new URL(ruta, "https://conidolly.test").search), `${tipo}: ${ruta}`).toBe(true)
    }
  })

  it("leaves Inicio bare: it has no «Volver»", () => {
    expect(rutaDeAviso({ tipo: "guion_listo" })).toBe("/")
    expect(conMarcaDeAviso("/")).toBe("/")
  })

  it("adds the mark after a query the route already has", () => {
    expect(conMarcaDeAviso("/guion/p1")).toBe("/guion/p1?desde=aviso")
    expect(conMarcaDeAviso("/calendario?vista=agenda")).toBe("/calendario?vista=agenda&desde=aviso")
  })

  it("reads the mark from a query, and nothing else counts", () => {
    expect(vieneDeAviso("?desde=aviso")).toBe(true)
    expect(vieneDeAviso("?vista=agenda&desde=aviso")).toBe(true)
    expect(vieneDeAviso("")).toBe(false)
    expect(vieneDeAviso("?desde=calendario")).toBe(false)
  })

  it("keeps the mark through a redirect only when the request had it", () => {
    expect(seguirMarcaDeAviso("/guion/p1", "aviso")).toBe("/guion/p1?desde=aviso")
    expect(seguirMarcaDeAviso("/guion/p1", undefined)).toBe("/guion/p1")
    expect(seguirMarcaDeAviso("/guion/p1", "otra")).toBe("/guion/p1")
  })
})
```

In `tests/unit/service-worker.test.ts`, inside the describe that holds the test using `eventoDeClic("/guion/abc")`, add
a test modelled on it (same setup lines that build the clients and dispatch the click; reuse them as they are in that
test) whose click is `eventoDeClic("/guion/abc?desde=aviso")` and whose assertion is:

```ts
    expect(navegadas).toEqual(["/guion/abc?desde=aviso"])
```

Name it `"keeps the notice's mark when it opens the piece"`. (It passes already: `rutaPropia` keeps the query. It guards
the mark from a future change of the worker.)

In `tests/integration/avisos-push.test.ts` line 74:

```ts
    expect(envios[0]?.mensaje.url).toBe("/guion/7c9e6679-7425-40de-944b-e07fc1f90ae7?desde=aviso")
```

In `tests/integration/avisar-limite.test.ts` line 71:

```ts
    expect(rutaDeAviso({ tipo: "limite_alcanzado" })).toBe("/ajustes/presupuesto?desde=aviso")
```

In `tests/e2e/avisos.spec.ts` line 189:

```ts
    await expect(page).toHaveURL(new RegExp(`/guion/${id}\\?desde=aviso$`))
```

- [ ] **Step 2: Run the unit tests to verify they fail**

Run: `pnpm exec vitest run --exclude '.worktrees/**' --exclude 'tests/e2e/**' --exclude 'tests/integration/**' tests/unit/avisos.test.ts tests/unit/service-worker.test.ts`
Expected: FAIL: `conMarcaDeAviso is not a function` (and the updated expectations).

- [ ] **Step 3: Implement**

In `lib/avisos/tipos.ts`, replace `rutaDeAviso` with:

```ts
/** The mark a notice's route carries (change 28a): on that screen «Volver» goes to Inicio, not back. */
export const MARCA_DE_AVISO = { parametro: "desde", valor: "aviso" } as const

/** `ruta` with the notice's mark. Inicio stays bare: it has no «Volver». */
export function conMarcaDeAviso(ruta: string): string {
  if (ruta === "/") return ruta
  const separador = ruta.includes("?") ? "&" : "?"
  return `${ruta}${separador}${MARCA_DE_AVISO.parametro}=${MARCA_DE_AVISO.valor}`
}

/** Whether a query (`location.search`, with or without its `?`) carries the notice's mark. */
export function vieneDeAviso(busqueda: string): boolean {
  return new URLSearchParams(busqueda).get(MARCA_DE_AVISO.parametro) === MARCA_DE_AVISO.valor
}

/** A redirect's destination keeps the mark when the request had it (`desde` is the request's own parameter). */
export function seguirMarcaDeAviso(ruta: string, desde: string | undefined): string {
  return desde === MARCA_DE_AVISO.valor ? conMarcaDeAviso(ruta) : ruta
}

function pantallaDeAviso(aviso: { tipo: TipoDeAviso; piezaId?: string | null }): string {
  if (aviso.tipo === "revision_de_inventario") return "/ajustes/datos-personales"
  if (aviso.tipo === "limite_alcanzado") return "/ajustes/presupuesto"
  if (aviso.tipo === "equilibrio_de_angulo") return "/biblioteca/temas"
  if (!aviso.piezaId) return "/"
  return aviso.tipo === "guion_listo" ? `/guion/${aviso.piezaId}` : `/video/${aviso.piezaId}`
}

/**
 * Where tapping a notice leads: the piece it is about, the register for the yearly review, the budget for the month's
 * limit, Temas for an angle that falls short, or Inicio. Never an approve action. Marked as a notice's (change 28a).
 */
export function rutaDeAviso(aviso: { tipo: TipoDeAviso; piezaId?: string | null }): string {
  return conMarcaDeAviso(pantallaDeAviso(aviso))
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: the command of Step 2.
Expected: PASS.

Run: `pnpm exec vitest run --config vitest.integration.config.ts tests/integration/avisos-push.test.ts tests/integration/avisar-limite.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
pnpm exec biome check --write lib/avisos/tipos.ts tests/unit/avisos.test.ts tests/unit/service-worker.test.ts tests/integration/avisos-push.test.ts tests/integration/avisar-limite.test.ts tests/e2e/avisos.spec.ts
git add lib/avisos/tipos.ts tests/unit/avisos.test.ts tests/unit/service-worker.test.ts tests/integration/avisos-push.test.ts tests/integration/avisar-limite.test.ts tests/e2e/avisos.spec.ts
git commit -m "Mark every notice route with desde=aviso, except Inicio

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 9: The «Volver» rule

**Files:**
- Create: `lib/dominio/volver.ts`
- Create: `tests/unit/volver.test.ts`

- [ ] **Step 1: Write the failing test**

`tests/unit/volver.test.ts`:

```ts
// @vitest-environment node
import { describe, expect, it } from "vitest"
import { destinoDeVolver, leerRastro, rastroAlLlegar, TEXTOS_DE_VOLVER } from "@/lib/dominio/volver"

const DESDE_EL_CALENDARIO = { ruta: "/guion/p1", anterior: "/calendario" }

describe("the trail of a tab", () => {
  it("remembers the screen she came from inside the app", () => {
    expect(rastroAlLlegar({ ruta: "/guion/p1", previa: "/calendario", porHistorial: false })).toEqual(
      DESDE_EL_CALENDARIO,
    )
  })

  it("has nothing behind the first screen of the tab (opened directly, a new tab, a reload)", () => {
    expect(rastroAlLlegar({ ruta: "/guion/p1", previa: null, porHistorial: false })).toEqual({
      ruta: "/guion/p1",
      anterior: null,
    })
  })

  it("forgets what is behind when the browser's back or forward button brought her", () => {
    expect(rastroAlLlegar({ ruta: "/calendario", previa: "/guion/p1", porHistorial: true }).anterior).toBeNull()
  })

  it("does not count the same screen twice (React runs a mount effect twice in development)", () => {
    expect(rastroAlLlegar({ ruta: "/guion/p1", previa: "/guion/p1", porHistorial: false }).anterior).toBeNull()
  })

  it("reads back what it wrote, and nothing it did not", () => {
    expect(leerRastro(JSON.stringify(DESDE_EL_CALENDARIO))).toEqual(DESDE_EL_CALENDARIO)
    expect(leerRastro(null)).toBeNull()
    expect(leerRastro("no es json")).toBeNull()
    expect(leerRastro(JSON.stringify({ ruta: 3 }))).toBeNull()
  })
})

describe("where «Volver» goes (change 28a)", () => {
  it("goes back, labelled Volver, when she reached this screen inside the app", () => {
    expect(destinoDeVolver({ ruta: "/guion/p1", busqueda: "", rastro: DESDE_EL_CALENDARIO })).toBe("/calendario")
    expect(TEXTOS_DE_VOLVER.volver).toBe("Volver")
  })

  it("goes to Inicio from a notice, even after navigating inside the app", () => {
    expect(destinoDeVolver({ ruta: "/guion/p1", busqueda: "?desde=aviso", rastro: DESDE_EL_CALENDARIO })).toBeNull()
    expect(TEXTOS_DE_VOLVER.inicio).toBe("Inicio")
  })

  it("goes to Inicio when the screen was opened directly", () => {
    expect(destinoDeVolver({ ruta: "/guion/p1", busqueda: "", rastro: null })).toBeNull()
    expect(destinoDeVolver({ ruta: "/guion/p1", busqueda: "", rastro: { ruta: "/guion/p1", anterior: null } })).toBeNull()
  })

  it("goes to Inicio when the trail is another screen's (not written yet for this one)", () => {
    expect(destinoDeVolver({ ruta: "/video/p2", busqueda: "", rastro: DESDE_EL_CALENDARIO })).toBeNull()
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm exec vitest run --exclude '.worktrees/**' --exclude 'tests/e2e/**' --exclude 'tests/integration/**' tests/unit/volver.test.ts`
Expected: FAIL, `Failed to resolve import "@/lib/dominio/volver"`.

- [ ] **Step 3: Write the module**

`lib/dominio/volver.ts`:

```ts
import { z } from "zod"
import { vieneDeAviso } from "@/lib/avisos/tipos"

/** Where Coni was before this screen, kept per tab (sessionStorage) by RastroDeNavegacion. */
export interface Rastro {
  ruta: string
  /** The screen she came from inside the app; null when nothing in the app is behind this one. */
  anterior: string | null
}

export const CLAVE_DEL_RASTRO = "conidolly:rastro"
export const EVENTO_DEL_RASTRO = "conidolly:rastro"
export const TEXTOS_DE_VOLVER = { inicio: "Inicio", volver: "Volver" } as const

const ESQUEMA_DEL_RASTRO = z.object({ ruta: z.string(), anterior: z.string().nullable() })

/**
 * The trail on arriving at `ruta`. Nothing is behind the tab's first screen (`previa` null), a screen the browser's
 * back or forward button brought her to (what is behind that entry is unknown, and could be outside the app), or the
 * same screen again (React runs a mount effect twice in development).
 */
export function rastroAlLlegar(entrada: { ruta: string; previa: string | null; porHistorial: boolean }): Rastro {
  const nadaDetras = entrada.porHistorial || entrada.previa === entrada.ruta
  return { ruta: entrada.ruta, anterior: nadaDetras ? null : entrada.previa }
}

/** The trail as stored; null when there is none or it is not one this module wrote. */
export function leerRastro(texto: string | null): Rastro | null {
  if (texto === null) return null
  let datos: unknown
  try {
    datos = JSON.parse(texto)
  } catch (error) {
    // Not JSON: something else wrote the key. No trail, so «Volver» goes to Inicio.
    if (error instanceof SyntaxError) return null
    throw error
  }
  const leido = ESQUEMA_DEL_RASTRO.safeParse(datos)
  return leido.success ? leido.data : null
}

/**
 * «Volver» on the piece screens, Calendario and the ideas bank (change 28a): from a notice, Inicio; reached by
 * navigating inside the app, back to the screen before (returned); opened directly, Inicio (null).
 */
export function destinoDeVolver(entrada: { ruta: string; busqueda: string; rastro: Rastro | null }): string | null {
  if (vieneDeAviso(entrada.busqueda)) return null
  if (!entrada.rastro || entrada.rastro.ruta !== entrada.ruta) return null
  return entrada.rastro.anterior
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: the command of Step 2.
Expected: PASS (9 tests).

- [ ] **Step 5: Commit**

```bash
pnpm exec biome check --write lib/dominio/volver.ts tests/unit/volver.test.ts
git add lib/dominio/volver.ts tests/unit/volver.test.ts
git commit -m "Decide where Volver goes from a notice, inside the app or opened directly

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 10: The tab's trail and its tracker in the app layout

**Files:**
- Create: `components/rastro-de-la-pestana.ts`
- Create: `components/rastro-de-navegacion.tsx`
- Modify: `app/(app)/layout.tsx`
- Create: `tests/unit/rastro-de-navegacion.test.tsx`
- Modify: `tests/unit/biblioteca-armazon.test.tsx`

- [ ] **Step 1: Write the failing tests**

`tests/unit/rastro-de-navegacion.test.tsx`:

```tsx
import { render } from "@testing-library/react"
import { renderToStaticMarkup } from "react-dom/server"
import { act } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"

const navegacion = vi.hoisted(() => ({ ruta: "/calendario" }))
vi.mock("next/navigation", () => ({ usePathname: () => navegacion.ruta, redirect: vi.fn() }))
vi.mock("@/lib/sesion/coni", () => ({ leerSesion: async () => ({ estado: "coni" }) }))
vi.mock("@/components/nav-inferior", () => ({ NavInferior: () => null }))
vi.mock("@/components/barra-sin-conexion", () => ({ BarraSinConexion: () => null }))

import DisenoDeLaApp from "@/app/(app)/layout"
import { RastroDeNavegacion } from "@/components/rastro-de-navegacion"

const rastro = () => JSON.parse(sessionStorage.getItem("conidolly:rastro") ?? "null")

beforeEach(() => {
  sessionStorage.clear()
  window.history.replaceState({}, "", "/calendario")
  navegacion.ruta = "/calendario"
})

describe("RastroDeNavegacion (change 28a)", () => {
  it("writes, per tab, the screen she came from inside the app", () => {
    const { rerender } = render(<RastroDeNavegacion />)
    expect(rastro()).toEqual({ ruta: "/calendario", anterior: null })

    navegacion.ruta = "/guion/p1"
    window.history.pushState({}, "", "/guion/p1")
    rerender(<RastroDeNavegacion />)
    expect(rastro()).toEqual({ ruta: "/guion/p1", anterior: "/calendario" })
  })

  it("tells «Volver» the trail changed", () => {
    const avisado = vi.fn()
    window.addEventListener("conidolly:rastro", avisado)
    render(<RastroDeNavegacion />)
    expect(avisado).toHaveBeenCalled()
    window.removeEventListener("conidolly:rastro", avisado)
  })

  it("forgets what is behind a screen the browser's back button brought her to", () => {
    navegacion.ruta = "/guion/p1"
    window.history.replaceState({}, "", "/guion/p1")
    const { rerender } = render(<RastroDeNavegacion />)

    navegacion.ruta = "/calendario"
    act(() => {
      window.history.pushState({}, "", "/calendario")
      window.dispatchEvent(new PopStateEvent("popstate"))
    })
    rerender(<RastroDeNavegacion />)
    expect(rastro()).toEqual({ ruta: "/calendario", anterior: null })
  })

  it("runs on every screen of the app, from its layout", async () => {
    const html = renderToStaticMarkup(await DisenoDeLaApp({ children: <p>hola</p> }))
    expect(html).toContain("hola")
    const fuente = (await import("node:fs")).readFileSync("app/(app)/layout.tsx", "utf-8")
    expect(fuente).toContain("<RastroDeNavegacion />")
  })
})
```

In `tests/unit/biblioteca-armazon.test.tsx`, add after the `NavInferior` mock (its `next/navigation` mock has no
`usePathname`):

```tsx
vi.mock("@/components/rastro-de-navegacion", () => ({ RastroDeNavegacion: () => null }))
```

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm exec vitest run --exclude '.worktrees/**' --exclude 'tests/e2e/**' --exclude 'tests/integration/**' tests/unit/rastro-de-navegacion.test.tsx tests/unit/biblioteca-armazon.test.tsx`
Expected: FAIL, `Failed to resolve import "@/components/rastro-de-navegacion"` (in both files).

- [ ] **Step 3: Implement**

`components/rastro-de-la-pestana.ts`:

```ts
import { CLAVE_DEL_RASTRO, EVENTO_DEL_RASTRO, leerRastro, type Rastro } from "@/lib/dominio/volver"

// Storage can be refused (a private window with storage turned off): then there is no trail, and «Volver» goes to
// Inicio, which is always a safe way out. Any other error is a bug and goes up.

/** The tab's trail, or null. */
export function rastroDeLaPestana(): Rastro | null {
  try {
    return leerRastro(window.sessionStorage.getItem(CLAVE_DEL_RASTRO))
  } catch (error) {
    if (error instanceof DOMException) return null
    throw error
  }
}

/** Writes the tab's trail and tells «Volver», which may have mounted before it. */
export function guardarRastroDeLaPestana(rastro: Rastro): void {
  try {
    window.sessionStorage.setItem(CLAVE_DEL_RASTRO, JSON.stringify(rastro))
  } catch (error) {
    if (error instanceof DOMException) return
    throw error
  }
  window.dispatchEvent(new Event(EVENTO_DEL_RASTRO))
}

/** Calls `avisar` when the trail or the address changes; returns the way to stop. */
export function alCambiarElRastro(avisar: () => void): () => void {
  window.addEventListener(EVENTO_DEL_RASTRO, avisar)
  window.addEventListener("popstate", avisar)
  return () => {
    window.removeEventListener(EVENTO_DEL_RASTRO, avisar)
    window.removeEventListener("popstate", avisar)
  }
}
```

`components/rastro-de-navegacion.tsx`:

```tsx
"use client"

import { usePathname } from "next/navigation"
import { useEffect, useRef } from "react"
import { rastroAlLlegar } from "@/lib/dominio/volver"
import { guardarRastroDeLaPestana } from "./rastro-de-la-pestana"

/**
 * Change 28a: remembers, per tab, the screen Coni came from inside the app, so «Volver» can go back there. Mounted
 * once in the app layout, which stays mounted while she navigates: its first path is the tab's first screen. Renders
 * nothing.
 */
export function RastroDeNavegacion() {
  const ruta = usePathname()
  const previa = useRef<string | null>(null)
  // The path the browser's back or forward button brought her to: what is behind it is unknown.
  const porHistorial = useRef<string | null>(null)

  useEffect(() => {
    const anotar = () => {
      porHistorial.current = window.location.pathname
    }
    window.addEventListener("popstate", anotar)
    return () => window.removeEventListener("popstate", anotar)
  }, [])

  useEffect(() => {
    guardarRastroDeLaPestana(
      rastroAlLlegar({ ruta, previa: previa.current, porHistorial: porHistorial.current === ruta }),
    )
    previa.current = ruta
    porHistorial.current = null
  }, [ruta])

  return null
}
```

`app/(app)/layout.tsx`: import it and mount it first inside the column div:

```tsx
import { RastroDeNavegacion } from "@/components/rastro-de-navegacion"
```

```tsx
    <div className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col md:flex-col-reverse md:justify-end md:has-[[data-ancho=biblioteca]]:max-w-[76rem] md:has-[[data-ancho=puerta]]:max-w-[70rem] md:has-[[data-ancho=inicio]]:max-w-[70rem] md:has-[[data-ancho=pagina]]:max-w-[70rem]">
      <RastroDeNavegacion />
      <BarraSinConexion />
```

- [ ] **Step 4: Run them to verify they pass**

Run: the command of Step 2.
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
pnpm exec biome check --write components/rastro-de-la-pestana.ts components/rastro-de-navegacion.tsx "app/(app)/layout.tsx" tests/unit/rastro-de-navegacion.test.tsx tests/unit/biblioteca-armazon.test.tsx
head -1 components/rastro-de-navegacion.tsx
git add components/rastro-de-la-pestana.ts components/rastro-de-navegacion.tsx "app/(app)/layout.tsx" tests/unit/rastro-de-navegacion.test.tsx tests/unit/biblioteca-armazon.test.tsx
git commit -m "Remember per tab the screen Coni came from inside the app

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 11: `VolverInteligente` on the piece screens, Calendario and the ideas bank

**Files:**
- Create: `components/ui/volver-inteligente.tsx`
- Create: `tests/unit/volver-inteligente.test.tsx`
- Create: `tests/unit/volver-en-pantallas.test.ts`
- Modify: `app/(app)/guion/[id]/pantalla-guion.tsx:28,217`
- Modify: `app/(app)/guion/[id]/pantalla-carrusel.tsx:14,92`
- Modify: `app/(app)/guion/[id]/puerta-2-carrusel.tsx:13,97`
- Modify: `app/(app)/video/[id]/pantalla-video.tsx:21,151`
- Modify: `components/estado-sencillo.tsx:5,31`
- Modify: `app/(app)/calendario/page.tsx:10,34`
- Modify: `app/(app)/ideas/banco-de-ideas.tsx:13,196`

- [ ] **Step 1: Write the failing tests**

`tests/unit/volver-inteligente.test.tsx`:

```tsx
import { act, fireEvent, render, screen } from "@testing-library/react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { VolverInteligente } from "@/components/ui/volver-inteligente"

const desde = (anterior: string | null, ruta = "/guion/p1") =>
  sessionStorage.setItem("conidolly:rastro", JSON.stringify({ ruta, anterior }))

beforeEach(() => {
  sessionStorage.clear()
  window.history.replaceState({}, "", "/guion/p1")
})
afterEach(() => vi.restoreAllMocks())

describe("VolverInteligente (change 28a)", () => {
  it("goes to Inicio when the screen was opened directly", () => {
    render(<VolverInteligente />)
    expect(screen.getByRole("link", { name: "Inicio" })).toHaveAttribute("href", "/")
  })

  it("goes back with the browser's history, labelled Volver, when she came from another screen of the app", () => {
    desde("/calendario")
    const atras = vi.spyOn(window.history, "back").mockImplementation(() => undefined)
    render(<VolverInteligente />)
    const volver = screen.getByRole("link", { name: "Volver" })
    expect(volver).toHaveAttribute("href", "/calendario")
    expect(volver).toHaveClass("shadow-relieve", "rounded-control")
    fireEvent.click(volver)
    expect(atras).toHaveBeenCalledTimes(1)
  })

  it("leaves a click with a modifier key to the browser (a new tab)", () => {
    desde("/calendario")
    const atras = vi.spyOn(window.history, "back").mockImplementation(() => undefined)
    render(<VolverInteligente />)
    fireEvent.click(screen.getByRole("link", { name: "Volver" }), { metaKey: true })
    expect(atras).not.toHaveBeenCalled()
  })

  it("goes to Inicio from a notice, even after navigating inside the app", () => {
    window.history.replaceState({}, "", "/guion/p1?desde=aviso")
    desde("/calendario")
    render(<VolverInteligente />)
    expect(screen.getByRole("link", { name: "Inicio" })).toHaveAttribute("href", "/")
  })

  it("switches to Volver once the tracker writes the trail after it mounted", () => {
    desde("/", "/calendario")
    render(<VolverInteligente />)
    expect(screen.getByRole("link", { name: "Inicio" })).toBeInTheDocument()
    act(() => {
      desde("/calendario")
      window.dispatchEvent(new Event("conidolly:rastro"))
    })
    expect(screen.getByRole("link", { name: "Volver" })).toHaveAttribute("href", "/calendario")
  })

  it("draws Inicio on the server, so hydration never mismatches", () => {
    const html = renderToStaticMarkup(<VolverInteligente />)
    expect(html).toContain('href="/"')
    expect(html).toContain("Inicio")
    expect(html).not.toContain("Volver")
  })
})
```

`tests/unit/volver-en-pantallas.test.ts`:

```ts
// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

const RAIZ = join(__dirname, "..", "..")

function archivos(carpeta: string): string[] {
  const salida: string[] = []
  for (const nombre of readdirSync(join(RAIZ, carpeta))) {
    const ruta = join(carpeta, nombre)
    if (statSync(join(RAIZ, ruta)).isDirectory()) salida.push(...archivos(ruta))
    else if (nombre.endsWith(".tsx") || nombre.endsWith(".ts")) salida.push(ruta)
  }
  return salida
}

const leer = (ruta: string) => readFileSync(join(RAIZ, ruta), "utf-8")

// Spec 28a, section 3: the screens reached from several places. Every other screen keeps its fixed parent.
const INTELIGENTES = [
  "app/(app)/guion/[id]/pantalla-guion.tsx",
  "app/(app)/guion/[id]/pantalla-carrusel.tsx",
  "app/(app)/guion/[id]/puerta-2-carrusel.tsx",
  "app/(app)/video/[id]/pantalla-video.tsx",
  "components/estado-sencillo.tsx",
  "app/(app)/calendario/page.tsx",
  "app/(app)/ideas/banco-de-ideas.tsx",
]

describe("where the smart «Volver» goes (change 28a)", () => {
  it("is on the piece screens, Calendario and the ideas bank, instead of a fixed Inicio", () => {
    for (const ruta of INTELIGENTES) {
      expect(leer(ruta), ruta).toContain("<VolverInteligente />")
      expect(leer(ruta), ruta).not.toMatch(/<Volver\b/)
    }
  })

  it("is nowhere else", () => {
    const otros = [...archivos("app"), ...archivos("components")]
      .filter((ruta) => !INTELIGENTES.includes(ruta) && ruta !== "components/ui/volver-inteligente.tsx")
      .filter((ruta) => leer(ruta).includes("VolverInteligente"))
    expect(otros).toEqual([])
  })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm exec vitest run --exclude '.worktrees/**' --exclude 'tests/e2e/**' --exclude 'tests/integration/**' tests/unit/volver-inteligente.test.tsx tests/unit/volver-en-pantallas.test.ts`
Expected: FAIL: `Failed to resolve import "@/components/ui/volver-inteligente"`, and the screens still render
`<Volver href="/">`.

- [ ] **Step 3: Write the component**

`components/ui/volver-inteligente.tsx`:

```tsx
"use client"

import { CaretLeft } from "@phosphor-icons/react"
import Link from "next/link"
import { type MouseEvent, useSyncExternalStore } from "react"
import { alCambiarElRastro, rastroDeLaPestana } from "@/components/rastro-de-la-pestana"
import { destinoDeVolver, TEXTOS_DE_VOLVER } from "@/lib/dominio/volver"
import { ICONO } from "./icono"
import { CLASES_DE_VOLVER } from "./volver"

// The server (and hydration) always draws the Inicio form: it cannot see the tab's trail.
const SIN_DESTINO = ""

function destinoAhora(): string {
  const { pathname, search } = window.location
  return destinoDeVolver({ ruta: pathname, busqueda: search, rastro: rastroDeLaPestana() }) ?? SIN_DESTINO
}

function volverAtras(evento: MouseEvent<HTMLAnchorElement>) {
  // A new tab or window is the browser's: the link's href is the screen before.
  if (evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey || evento.button !== 0) return
  evento.preventDefault()
  // What router.back() does; going through history keeps that screen's scroll and state.
  window.history.back()
}

/**
 * Change 28a: «Volver» on the screens reached from several places (the pieces, Calendario, the ideas bank). Back to
 * the screen before when Coni navigated here inside the app; Inicio when she came from a notice or opened it directly.
 * The same raised link as Volver.
 */
export function VolverInteligente() {
  const atras = useSyncExternalStore(alCambiarElRastro, destinoAhora, () => SIN_DESTINO)
  if (atras === SIN_DESTINO) {
    return (
      <Link href="/" className={CLASES_DE_VOLVER}>
        <CaretLeft aria-hidden="true" size={ICONO.medio} />
        {TEXTOS_DE_VOLVER.inicio}
      </Link>
    )
  }
  return (
    <Link href={atras} onClick={volverAtras} className={CLASES_DE_VOLVER}>
      <CaretLeft aria-hidden="true" size={ICONO.medio} />
      {TEXTOS_DE_VOLVER.volver}
    </Link>
  )
}
```

- [ ] **Step 4: Put it on the seven screens**

In each file, replace the `Volver` import with
`import { VolverInteligente } from "@/components/ui/volver-inteligente"` (in `components/estado-sencillo.tsx`:
`import { VolverInteligente } from "./ui/volver-inteligente"`) and replace `<Volver href="/">Inicio</Volver>` with
`<VolverInteligente />`:

| File | Import line | Use line |
|---|---|---|
| `app/(app)/guion/[id]/pantalla-guion.tsx` | 28 | 217 |
| `app/(app)/guion/[id]/pantalla-carrusel.tsx` | 14 | 92 |
| `app/(app)/guion/[id]/puerta-2-carrusel.tsx` | 13 | 97 |
| `app/(app)/video/[id]/pantalla-video.tsx` | 21 | 151 |
| `components/estado-sencillo.tsx` | 5 | 31 |
| `app/(app)/calendario/page.tsx` | 10 | 34 |
| `app/(app)/ideas/banco-de-ideas.tsx` | 13 | 196 |

`app/(app)/ideas/idea-propia.tsx` keeps importing `CLASES_DE_VOLVER` from `volver`: its back button returns to the
deck inside the same screen.

- [ ] **Step 5: Run them to verify they pass, and the screens' own tests**

Run: the command of Step 2.
Expected: PASS.

Run: `pnpm exec vitest run --exclude '.worktrees/**' --exclude 'tests/e2e/**' --exclude 'tests/integration/**' tests/unit/pantalla-guion.test.tsx tests/unit/pantalla-carrusel.test.tsx tests/unit/puerta-2-carrusel.test.tsx tests/unit/pantalla-video.test.tsx tests/unit/banco-de-ideas.test.tsx tests/unit/estado-sencillo.test.tsx tests/unit/etiqueta-de-pilar.test.tsx tests/unit/calendario-pagina.test.tsx`
Expected: PASS (an empty trail draws «Inicio» with `href="/"`, what they already assert).

- [ ] **Step 6: Commit**

```bash
pnpm exec biome check --write components/ui/volver-inteligente.tsx tests/unit/volver-inteligente.test.tsx tests/unit/volver-en-pantallas.test.ts "app/(app)/guion/[id]/pantalla-guion.tsx" "app/(app)/guion/[id]/pantalla-carrusel.tsx" "app/(app)/guion/[id]/puerta-2-carrusel.tsx" "app/(app)/video/[id]/pantalla-video.tsx" components/estado-sencillo.tsx "app/(app)/calendario/page.tsx" "app/(app)/ideas/banco-de-ideas.tsx"
for f in components/ui/volver-inteligente.tsx "app/(app)/guion/[id]/pantalla-guion.tsx" "app/(app)/guion/[id]/pantalla-carrusel.tsx" "app/(app)/guion/[id]/puerta-2-carrusel.tsx" "app/(app)/video/[id]/pantalla-video.tsx" "app/(app)/ideas/banco-de-ideas.tsx"; do printf '%s: ' "$f"; head -1 "$f"; done
git add components/ui/volver-inteligente.tsx tests/unit/volver-inteligente.test.tsx tests/unit/volver-en-pantallas.test.ts "app/(app)/guion/[id]/pantalla-guion.tsx" "app/(app)/guion/[id]/pantalla-carrusel.tsx" "app/(app)/guion/[id]/puerta-2-carrusel.tsx" "app/(app)/video/[id]/pantalla-video.tsx" components/estado-sencillo.tsx "app/(app)/calendario/page.tsx" "app/(app)/ideas/banco-de-ideas.tsx"
git commit -m "Send Volver back to where Coni was on the pieces, Calendario and the ideas bank

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 12: «Volver» in the browser, and the redirects that keep the notice's mark

**Files:**
- Create: `tests/e2e/volver.spec.ts`
- Create: `tests/e2e/volver.escritorio.ts`
- Modify: `app/(app)/video/[id]/page.tsx:33-40`
- Modify: `app/(app)/guion/[id]/page.tsx:52-60,225`

- [ ] **Step 1: Write the tests**

`tests/e2e/volver.spec.ts`:

```ts
import { expect, type Page, test } from "@playwright/test"
import { sembrarPieza, vaciarPiezasEIdeas } from "../integration/siembra"
import { abrirDesplegable, bloquearRedExterna, configurarServicios, simularMedios, tocarHastaLlegar } from "./ayudas"
import { PIEZAS, sembrarCarruselDeEscena, sembrarEscena } from "./escena"

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  await configurarServicios()
  await simularMedios(page)
})

test.afterAll(vaciarPiezasEIdeas)

/** The way back of the screen, never the nav's Inicio tab. */
const volverDe = (page: Page, nombre: "Volver" | "Inicio") =>
  page.locator("main").getByRole("link", { name: nombre, exact: true })

/** Waits until the tab's trail says exactly this for the screen. */
async function rastroEs(page: Page, ruta: string, anterior: string | null): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem("conidolly:rastro")))
    .toBe(JSON.stringify({ ruta, anterior }))
}

test("a piece opened from the calendar goes back to the calendar", async ({ page }) => {
  const { guion } = await sembrarEscena()
  await page.goto("/calendario?vista=agenda")
  await tocarHastaLlegar(
    page,
    page.getByRole("link", { name: new RegExp(PIEZAS.guion.titulo) }).first(),
    new RegExp(`/guion/${guion}$`),
  )
  const volver = volverDe(page, "Volver")
  await expect(volver).toHaveAttribute("href", "/calendario")
  await volver.click()
  await expect(page).toHaveURL(/\/calendario\?vista=agenda$/)
})

test("the ideas bank opened from Inicio goes back to Inicio", async ({ page }) => {
  await sembrarEscena()
  await page.goto("/")
  await abrirDesplegable(page, "Elegir ideas de la semana")
  await tocarHastaLlegar(page, page.getByRole("link", { name: "Ver todas las ideas" }), /\/ideas$/)
  const volver = volverDe(page, "Volver")
  await expect(volver).toHaveAttribute("href", "/")
  await volver.click()
  await expect(page).toHaveURL((url) => url.pathname === "/")
})

test("a piece opened from a notice in Inicio goes to Inicio, though she navigated inside the app", async ({ page }) => {
  await vaciarPiezasEIdeas()
  const id = await sembrarPieza("guion_por_aprobar")
  await page.goto("/")
  await page.getByRole("region", { name: "Avisos" }).getByRole("link", { name: /Prueba/ }).click()
  await expect(page).toHaveURL(new RegExp(`/guion/${id}\\?desde=aviso$`))
  await rastroEs(page, `/guion/${id}`, "/")
  await expect(volverDe(page, "Inicio")).toHaveAttribute("href", "/")
  await expect(volverDe(page, "Volver")).toHaveCount(0)
  await volverDe(page, "Inicio").click()
  await expect(page).toHaveURL((url) => url.pathname === "/")
})

test("a piece reloaded, or opened directly, goes to Inicio", async ({ page }) => {
  const { guion } = await sembrarEscena()
  await page.goto("/calendario?vista=agenda")
  await tocarHastaLlegar(
    page,
    page.getByRole("link", { name: new RegExp(PIEZAS.guion.titulo) }).first(),
    new RegExp(`/guion/${guion}$`),
  )
  await expect(volverDe(page, "Volver")).toBeVisible()
  await page.reload()
  await rastroEs(page, `/guion/${guion}`, null)
  await expect(volverDe(page, "Inicio")).toHaveAttribute("href", "/")
  await expect(volverDe(page, "Volver")).toHaveCount(0)
})

test("a carousel's notice on /video lands on its screen with the mark, and so does a reel's on /guion", async ({
  page,
}) => {
  const { video } = await sembrarEscena()
  const carrusel = await sembrarCarruselDeEscena("carrusel_por_aprobar")
  await page.goto(`/video/${carrusel}?desde=aviso`)
  await expect(page).toHaveURL(new RegExp(`/guion/${carrusel}\\?desde=aviso$`))
  await expect(page.getByRole("img", { name: /^Lámina 1 de 6/ })).toBeVisible()
  await expect(volverDe(page, "Inicio")).toBeVisible()

  await page.goto(`/guion/${video}?desde=aviso`)
  await expect(page).toHaveURL(new RegExp(`/video/${video}\\?desde=aviso$`))
})
```

`tests/e2e/volver.escritorio.ts`:

```ts
import { expect, test } from "@playwright/test"
import { vaciarPiezasEIdeas } from "../integration/siembra"
import { bloquearRedExterna, configurarServicios, simularMedios, tocarHastaLlegar } from "./ayudas"
import { PIEZAS, sembrarEscena } from "./escena"

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  await configurarServicios()
  await simularMedios(page)
})

test.afterAll(vaciarPiezasEIdeas)

test("on a computer too, a piece opened from the calendar goes back to the calendar", async ({ page }) => {
  const { guion } = await sembrarEscena()
  await page.goto("/calendario?vista=agenda")
  await tocarHastaLlegar(
    page,
    page.getByRole("link", { name: new RegExp(PIEZAS.guion.titulo) }).first(),
    new RegExp(`/guion/${guion}$`),
  )
  const volver = page.locator("main").getByRole("link", { name: "Volver", exact: true })
  await expect(volver).toHaveAttribute("href", "/calendario")
  await volver.click()
  await expect(page).toHaveURL(/\/calendario\?vista=agenda$/)
})
```

- [ ] **Step 2: Run them to verify only the redirect test fails**

Run: `pnpm exec playwright test tests/e2e/volver.spec.ts --project=app`
Expected: 4 PASS and 1 FAIL: «a carousel's notice on /video lands...», `Expected pattern: /\/guion\/...\?desde=aviso$/`,
`Received string: ".../guion/<id>"` (the redirect drops the query).

- [ ] **Step 3: Keep the mark in both redirects**

`app/(app)/video/[id]/page.tsx`: add the import and read `desde`.

```tsx
import { seguirMarcaDeAviso } from "@/lib/avisos/tipos"
```

```tsx
export default async function PaginaDeVideo({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ desde?: string }>
}) {
  const [{ id }, { desde }] = await Promise.all([params, searchParams])
  if (!z.uuid().safeParse(id).success) notFound()
  const { db } = await exigirConi()
  const [pantalla, pilares] = await Promise.all([leerPantallaDePieza(db, id), leerPilares(db)])
  if (!pantalla) notFound()
  const { fila, idea } = pantalla
  // Every carousel state lives on /guion/<id> (plan amendment 13); the shared links of Inicio may land here, and a
  // notice's mark comes along (change 28a).
  if (fila.tipo === "carrusel") redirect(seguirMarcaDeAviso(`/guion/${fila.id}`, desde))
```

`app/(app)/guion/[id]/page.tsx`: add the same import, add `desde` to the search params and keep it in the redirect.

```tsx
  searchParams: Promise<{ deshecho?: string; firmada?: string; desde?: string }>
}) {
  const [{ id }, { deshecho, firmada, desde }] = await Promise.all([params, searchParams])
```

```tsx
      return redirect(seguirMarcaDeAviso(`/video/${fila.id}`, desde))
```

- [ ] **Step 4: Run them to verify they pass**

Run: `pnpm exec playwright test tests/e2e/volver.spec.ts --project=app`
Expected: PASS (5 tests).

Run: `pnpm exec playwright test tests/e2e/volver.escritorio.ts --project=escritorio`
Expected: PASS (1 test).

Run: `pnpm exec playwright test tests/e2e/avisos.spec.ts --project=app`
Expected: PASS (the notice's URL now ends in `?desde=aviso`, Task 8).

- [ ] **Step 5: Commit**

```bash
pnpm exec biome check --write tests/e2e/volver.spec.ts tests/e2e/volver.escritorio.ts "app/(app)/video/[id]/page.tsx" "app/(app)/guion/[id]/page.tsx"
git add tests/e2e/volver.spec.ts tests/e2e/volver.escritorio.ts "app/(app)/video/[id]/page.tsx" "app/(app)/guion/[id]/page.tsx"
git commit -m "Keep the notice's mark through the piece redirects and check Volver in the browser

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

# Lote 3 · Bars, idea card, desktop, captures, handover, verification (one implementer)

### Task 13: Pinned bars never cover the focused control

**Files:**
- Create: `tests/e2e/barras-no-tapan-foco-comun.ts`
- Create: `tests/e2e/barras-no-tapan-foco.spec.ts`
- Create: `tests/e2e/barras-no-tapan-foco.escritorio.ts`
- Create: `components/ui/hueco-flotante.tsx`
- Create: `tests/unit/hueco-flotante.test.tsx`
- Modify: `components/barra-de-lote.tsx`
- Modify: `tests/unit/barra-de-lote.test.tsx`
- Modify: `app/globals.css` (`:root` after `--alto-nav`, and after `html:has([data-barra-de-firma])`)

- [ ] **Step 1: Write the Tab walk and its two specs**

`tests/e2e/barras-no-tapan-foco-comun.ts`:

```ts
import { expect, type Page } from "@playwright/test"
import { sembrarIdea } from "../integration/siembra"
import { sembrarEscena } from "./escena"

// The app's pinned bars (change 28a, WCAG 2.2 SC 2.4.11): the nav (bottom on a phone, top from md), the batch bar and
// the idea's actions that float above the nav, and the sign bar. A control inside one of them is the bar's own.
const BARRAS = ".nav-inferior, [data-barra-de-lote], [data-barra-flotante], [data-barra-de-firma]"

interface Foco {
  nombre: string
  primero: boolean
  enUnaBarra: boolean
  arriba: number
  abajo: number
  tapadoPor: string[]
}

/**
 * Walks the page once around with Tab (from the top) or Shift+Tab (from the end) and lists every control that, once
 * focused, is not whole inside the window or overlaps a pinned bar. Fails when the walk checked no control, so an
 * empty list always means something was walked.
 */
export async function tapadosAlTabular(page: Page, hacia: "adelante" | "atras"): Promise<string[]> {
  await page.evaluate((atras) => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    for (const nodo of document.querySelectorAll("[data-primer-foco]")) nodo.removeAttribute("data-primer-foco")
    window.scrollTo(0, atras ? document.documentElement.scrollHeight : 0)
  }, hacia === "atras")
  const tecla = hacia === "atras" ? "Shift+Tab" : "Tab"
  const tapados: string[] = []
  let revisados = 0
  for (let i = 0; i < 200; i++) {
    await page.keyboard.press(tecla)
    const foco = await page.evaluate((selector): Foco | null => {
      const nodo = document.activeElement
      if (!(nodo instanceof HTMLElement) || nodo === document.body) return null
      const primero = nodo.hasAttribute("data-primer-foco")
      if (!document.querySelector("[data-primer-foco]")) nodo.setAttribute("data-primer-foco", "")
      const barras = [...document.querySelectorAll<HTMLElement>(selector)]
      const medido = nodo.getBoundingClientRect()
      // A visually hidden input (a choice row's radio) is seen through its label.
      const caja =
        medido.width <= 1 || medido.height <= 1 ? (nodo.closest("label") ?? nodo).getBoundingClientRect() : medido
      const tapadoPor: string[] = []
      const cabe = caja.height <= window.innerHeight
      const fuera = cabe
        ? caja.top < -0.5 || caja.bottom > window.innerHeight + 0.5
        : caja.top < -0.5 || caja.top >= window.innerHeight
      if (fuera) tapadoPor.push("fuera de la ventana")
      for (const barra of barras) {
        if (barra.contains(nodo)) continue
        const posicion = getComputedStyle(barra).position
        if (posicion !== "sticky" && posicion !== "fixed") continue
        const b = barra.getBoundingClientRect()
        const cruza =
          caja.left < b.right - 0.5 && caja.right > b.left + 0.5 && caja.top < b.bottom - 0.5 && caja.bottom > b.top + 0.5
        if (cruza) tapadoPor.push(barra.getAttribute("aria-label") ?? barra.className.split(" ")[0] ?? barra.tagName)
      }
      const texto = (nodo.textContent ?? "").trim().slice(0, 40)
      return {
        nombre: nodo.getAttribute("aria-label") ?? (texto || nodo.tagName),
        primero,
        enUnaBarra: barras.some((barra) => barra.contains(nodo)),
        arriba: Math.round(caja.top),
        abajo: Math.round(caja.bottom),
        tapadoPor,
      }
    }, BARRAS)
    if (!foco) continue
    if (foco.primero) break
    if (foco.enUnaBarra) continue
    revisados++
    if (foco.tapadoPor.length > 0) tapados.push(`${foco.nombre} (${foco.arriba}..${foco.abajo}): ${foco.tapadoPor.join(", ")}`)
  }
  expect(revisados, "no control outside the bars took the focus").toBeGreaterThan(0)
  return tapados
}

/** The scene, plus enough ideas that «Elegir varias» scrolls under its batch bar. */
export async function sembrarParaTabular(): Promise<void> {
  await sembrarEscena()
  for (let i = 0; i < 8; i++) await sembrarIdea({ gancho: `Una idea más para la lista, número ${i + 1}.`, numero: 30 + i })
}

/** The screens of the spec: Inicio, Ideas (one at a time), Ajustes, and Ideas with the batch bar showing. */
export const PANTALLAS: readonly { nombre: string; abrir: (page: Page) => Promise<void> }[] = [
  {
    nombre: "inicio",
    abrir: async (page) => {
      await page.goto("/")
      await expect(page.getByRole("status", { name: "Cargando" })).toHaveCount(0)
    },
  },
  {
    nombre: "ideas",
    abrir: async (page) => {
      await page.goto("/ideas")
      await expect(page.getByRole("button", { name: "Usar esta" })).toBeVisible()
    },
  },
  {
    nombre: "ajustes",
    abrir: async (page) => {
      await page.goto("/ajustes")
      await expect(page.getByRole("heading", { level: 1, name: "Ajustes" })).toBeVisible()
      await expect(page.getByRole("status", { name: "Cargando" })).toHaveCount(0)
    },
  },
  {
    nombre: "barra de lote",
    abrir: async (page) => {
      await page.goto("/ideas")
      await page.getByRole("button", { name: "Elegir varias" }).click()
      await page.getByRole("checkbox").first().check()
      await expect(page.getByRole("region", { name: "Ideas elegidas" })).toBeVisible()
    },
  },
]
```

`tests/e2e/barras-no-tapan-foco.spec.ts`:

```ts
import { expect, test } from "@playwright/test"
import { vaciarPiezasEIdeas } from "../integration/siembra"
import { bloquearRedExterna, configurarServicios, simularMedios } from "./ayudas"
import { PANTALLAS, sembrarParaTabular, tapadosAlTabular } from "./barras-no-tapan-foco-comun"

// Change 28a, WCAG 2.2 SC 2.4.11, on the phone (390 x 844): the nav is pinned to the bottom.
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  await configurarServicios()
  await simularMedios(page)
  await sembrarParaTabular()
})

test.afterAll(vaciarPiezasEIdeas)

for (const pantalla of PANTALLAS) {
  test(`${pantalla.nombre}: no control the Tab key reaches hides under a pinned bar`, async ({ page }) => {
    await pantalla.abrir(page)
    expect(await tapadosAlTabular(page, "adelante")).toEqual([])
  })
}
```

`tests/e2e/barras-no-tapan-foco.escritorio.ts`:

```ts
import { expect, test } from "@playwright/test"
import { vaciarPiezasEIdeas } from "../integration/siembra"
import { bloquearRedExterna, configurarServicios, simularMedios } from "./ayudas"
import { PANTALLAS, sembrarParaTabular, tapadosAlTabular } from "./barras-no-tapan-foco-comun"

// Change 28a, WCAG 2.2 SC 2.4.11, on a computer (1280 x 900): the nav sticks to the top, so the walk goes both ways.
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  await configurarServicios()
  await simularMedios(page)
  await sembrarParaTabular()
})

test.afterAll(vaciarPiezasEIdeas)

for (const pantalla of PANTALLAS) {
  for (const hacia of ["adelante", "atras"] as const) {
    test(`${pantalla.nombre}, ${hacia}: no control the Tab key reaches hides under a pinned bar`, async ({ page }) => {
      await pantalla.abrir(page)
      expect(await tapadosAlTabular(page, hacia)).toEqual([])
    })
  }
}
```

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm exec playwright test tests/e2e/barras-no-tapan-foco.spec.ts --project=app`
Expected: FAIL in at least «inicio» and «ajustes», with entries like `Ajustes (790..834): Secciones` (focused controls
under the bottom nav).

Run: `pnpm exec playwright test tests/e2e/barras-no-tapan-foco.escritorio.ts --project=escritorio`
Expected: FAIL in at least one «atras» walk, with entries naming `Secciones` (controls under the top nav).

If a project passes entirely before the fix, write down which, and go on: the unit tests of Step 3 still drive the
change, and Step 7 must stay green.

- [ ] **Step 3: Write the failing unit tests**

`tests/unit/hueco-flotante.test.tsx`:

```tsx
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { render } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { HuecoFlotante, huecoDeBarra } from "@/components/ui/hueco-flotante"

const CSS = readFileSync(join(process.cwd(), "app/globals.css"), "utf-8")

afterEach(() => document.documentElement.style.removeProperty("--hueco-flotante"))

describe("huecoDeBarra", () => {
  it("is the bar's offset from the bottom plus its height while it is pinned", () => {
    expect(huecoDeBarra({ position: "sticky", bottom: "100.5px" }, 60.2)).toBe(161)
    expect(huecoDeBarra({ position: "fixed", bottom: "16px" }, 80)).toBe(96)
  })

  it("is 0 in the flow (a computer for the idea's actions, large text for both)", () => {
    expect(huecoDeBarra({ position: "static", bottom: "100px" }, 60)).toBe(0)
    expect(huecoDeBarra({ position: "sticky", bottom: "auto" }, 60)).toBe(0)
  })
})

describe("HuecoFlotante", () => {
  it("keeps the floating bar's room on the page and gives it back when the bar goes", () => {
    const { unmount } = render(
      <section data-barra-flotante>
        <HuecoFlotante />
      </section>,
    )
    // jsdom has no layout: a static bar of 0 px leaves 0 px of room.
    expect(document.documentElement.style.getPropertyValue("--hueco-flotante")).toBe("0px")
    unmount()
    expect(document.documentElement.style.getPropertyValue("--hueco-flotante")).toBe("")
  })
})

describe("the pinned bars' room in globals.css (change 28a)", () => {
  it("knows the nav's height at the top", () => {
    expect(CSS).toMatch(/--alto-nav-arriba:\s*calc\(3\.5rem \+ 16px\);/)
  })

  it("keeps the bottom nav and the floating bar's room below md, where the nav is shown and pinned", () => {
    expect(CSS).toMatch(
      /@media \(max-width: 767\.98px\)\s*\{\s*html:not\(\[data-letra="grande"\]\):has\(\.nav-inferior\)\s*\{\s*scroll-padding-bottom:\s*max\(calc\(var\(--alto-nav\) \+ 8px\), calc\(var\(--hueco-flotante, 0px\) \+ 8px\)\);/,
    )
  })

  it("keeps the top nav's room from md, and the floating bar's at the bottom", () => {
    expect(CSS).toMatch(
      /@media \(min-width: 768px\)\s*\{\s*html:not\(\[data-letra="grande"\]\):has\(\.nav-inferior\)\s*\{\s*scroll-padding-top:\s*calc\(var\(--alto-nav-arriba\) \+ 8px\);\s*scroll-padding-bottom:\s*calc\(var\(--hueco-flotante, 0px\) \+ 8px\);/,
    )
  })

  it("leaves the sign bar's rule last, so it still wins on the signing screens", () => {
    expect(CSS.lastIndexOf("scroll-padding-bottom: var(--alto-firma-fija, 0px)")).toBeGreaterThan(
      CSS.lastIndexOf("scroll-padding-top: calc(var(--alto-nav-arriba) + 8px)"),
    )
  })
})
```

In `tests/unit/barra-de-lote.test.tsx`, first test, add after the `data-barra-de-lote` assertion:

```tsx
    expect(barra).toHaveAttribute("data-barra-flotante")
```

- [ ] **Step 4: Run them to verify they fail**

Run: `pnpm exec vitest run --exclude '.worktrees/**' --exclude 'tests/e2e/**' --exclude 'tests/integration/**' tests/unit/hueco-flotante.test.tsx tests/unit/barra-de-lote.test.tsx`
Expected: FAIL: `Failed to resolve import "@/components/ui/hueco-flotante"`; `data-barra-flotante` missing.

- [ ] **Step 5: Implement**

`components/ui/hueco-flotante.tsx`:

```tsx
"use client"

import { useEffect } from "react"

/** The room a floating bar takes at the bottom of the window: its offset plus its height; 0 while it is in the flow. */
export function huecoDeBarra(estilo: { position: string; bottom: string }, alto: number): number {
  if (estilo.position !== "sticky" && estilo.position !== "fixed") return 0
  const abajo = Number.parseFloat(estilo.bottom)
  return Number.isFinite(abajo) ? Math.ceil(abajo + alto) : 0
}

/**
 * WCAG 2.4.11 (change 28a): while a bar floats at the bottom of the window (the batch bar of Ideas, the idea's two
 * actions), the page keeps its room as `--hueco-flotante`, which globals.css adds to the scroll padding, so the control
 * the Tab key reaches scrolls in above it. Renders nothing; sits inside the bar it measures, like HuecoDeFirma.
 */
export function HuecoFlotante() {
  useEffect(() => {
    const raiz = document.documentElement
    const barras = [...document.querySelectorAll<HTMLElement>("[data-barra-flotante]")]
    const medir = () => {
      const hueco = Math.max(
        0,
        ...barras.map((barra) => huecoDeBarra(getComputedStyle(barra), barra.getBoundingClientRect().height)),
      )
      raiz.style.setProperty("--hueco-flotante", `${hueco}px`)
    }
    medir()
    const observador = new ResizeObserver(medir)
    for (const barra of barras) observador.observe(barra)
    window.addEventListener("resize", medir)
    return () => {
      observador.disconnect()
      window.removeEventListener("resize", medir)
      raiz.style.removeProperty("--hueco-flotante")
    }
  }, [])

  return null
}
```

`components/barra-de-lote.tsx`:

```tsx
import type { ReactNode } from "react"
import { HuecoFlotante } from "./ui/hueco-flotante"

/**
 * Decision 23: what she does with the ideas she ticked. One raised bar that floats above the bottom nav while the list
 * scrolls (globals.css places it), in the flow at large text. Only shown while something is ticked. Its room is kept
 * as scroll padding (change 28a), so the focused idea never hides under it.
 */
export function BarraDeLote({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section
      aria-label={titulo}
      data-barra-de-lote
      data-barra-flotante
      className="barra-de-lote sticky z-10 -mx-2 mt-2 grid gap-3 rounded-panel bg-piedra px-5 py-[14px] shadow-relieve-alto"
    >
      <HuecoFlotante />
      {children}
    </section>
  )
}
```

`app/globals.css`, in `:root` right after `--alto-nav`:

```css
  --alto-nav-arriba: calc(3.5rem + 16px); /* from md the nav has no safe-area padding: its links plus 8 px above and below */
```

`app/globals.css`, right before the comment «While the bar is pinned to the bottom, the control the Tab key reaches...»
(so the sign bar's rule stays last):

```css
/* Change 28a, WCAG 2.4.11: the control the Tab key reaches scrolls in clear of the pinned bars, never under them, with
   8 px more for its focus ring. On a phone the nav is pinned to the bottom, with the batch bar or the idea's actions
   floating above it (HuecoFlotante measures them); from md the nav sticks to the top and a floating bar sits at the
   bottom. At large text nothing is pinned. The screens that sign hide the nav: the sign bar's rule below is theirs. */
@media (max-width: 767.98px) {
  html:not([data-letra="grande"]):has(.nav-inferior) {
    scroll-padding-bottom: max(calc(var(--alto-nav) + 8px), calc(var(--hueco-flotante, 0px) + 8px));
  }
}
@media (min-width: 768px) {
  html:not([data-letra="grande"]):has(.nav-inferior) {
    scroll-padding-top: calc(var(--alto-nav-arriba) + 8px);
    scroll-padding-bottom: calc(var(--hueco-flotante, 0px) + 8px);
  }
}
```

- [ ] **Step 6: Run the unit tests to verify they pass**

Run: the command of Step 4.
Expected: PASS.

- [ ] **Step 7: Run the Tab walks to verify they pass**

Run: `pnpm exec playwright test tests/e2e/barras-no-tapan-foco.spec.ts --project=app`
Expected: PASS (4 tests). Then:
Run: `pnpm exec playwright test tests/e2e/barras-no-tapan-foco.escritorio.ts --project=escritorio`
Expected: PASS (8 tests).

If a failure names `fuera de la ventana` for a control taller than the room above the nav, the walk already allows
it (it then only checks its top): read the entry, fix the screen, not the walk. And the #78 walk must stay green:
Run: `pnpm exec playwright test tests/e2e/firma-no-tapa-foco.escritorio.ts --project=escritorio`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
pnpm exec biome check --write tests/e2e/barras-no-tapan-foco-comun.ts tests/e2e/barras-no-tapan-foco.spec.ts tests/e2e/barras-no-tapan-foco.escritorio.ts components/ui/hueco-flotante.tsx tests/unit/hueco-flotante.test.tsx components/barra-de-lote.tsx tests/unit/barra-de-lote.test.tsx app/globals.css
head -1 components/ui/hueco-flotante.tsx
git add tests/e2e/barras-no-tapan-foco-comun.ts tests/e2e/barras-no-tapan-foco.spec.ts tests/e2e/barras-no-tapan-foco.escritorio.ts components/ui/hueco-flotante.tsx tests/unit/hueco-flotante.test.tsx components/barra-de-lote.tsx tests/unit/barra-de-lote.test.tsx app/globals.css
git commit -m "Keep the pinned bars' room so the focused control never hides under them

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 14: The idea card's buttons, never under the bottom nav (measure first, then fix)

**Files:**
- Create: `tests/e2e/carta-de-idea.spec.ts`
- Modify: `app/(app)/ideas/banco-de-ideas.tsx:288-308`
- Modify: `app/globals.css` (after the `.barra-de-lote` rules)
- Modify: `tests/unit/banco-de-ideas.test.tsx`
- Modify: `tests/unit/hueco-flotante.test.tsx`

- [ ] **Step 1: Write the failing test and the measurement**

`tests/e2e/carta-de-idea.spec.ts`:

```ts
import { expect, type Page, test } from "@playwright/test"
import { vaciarPiezasEIdeas } from "../integration/siembra"
import { bloquearRedExterna, configurarServicios } from "./ayudas"
import { sembrarEscena } from "./escena"
import { cajaDe } from "./medidas-de-escritorio"

// Change 28a, item 9: «Hoy los botones de la carta de idea quedan cortados por la barra inferior». On a phone, while
// the card is on screen, «Después» and «Usar esta» are never under the bottom nav.
const MEDIR = process.env.MEDIR_CARTA === "1"

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  await configurarServicios()
  await sembrarEscena()
})

test.afterAll(vaciarPiezasEIdeas)

/** Each action of the card that is, even in part, under the bottom nav at this scroll; empty when none is. */
async function botonesBajoLaNav(page: Page): Promise<string[]> {
  const nav = await cajaDe(page.getByRole("navigation", { name: "Secciones" }))
  const carta = page.getByTestId("idea-actual")
  const bajo: string[] = []
  for (const nombre of ["Después", "Usar esta"]) {
    const boton = await cajaDe(carta.getByRole("button", { name: nombre }))
    const yaPaso = boton.bottom <= 0
    if (!yaPaso && boton.bottom > nav.top + 0.5) {
      bajo.push(`${nombre}: ${Math.round(boton.top)}..${Math.round(boton.bottom)}, nav at ${Math.round(nav.top)}`)
    }
  }
  return bajo
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 375, height: 667 },
]) {
  test.describe(`at ${viewport.width} x ${viewport.height}`, () => {
    test.use({ viewport })

    test("the idea's two actions are never under the bottom nav while the card is on screen", async ({ page }) => {
      await page.goto("/ideas")
      await expect(page.getByRole("button", { name: "Usar esta" })).toBeVisible()
      const carta = page.getByTestId("idea-actual")
      for (const desplazamiento of [0, 120, 240, 360, Number.MAX_SAFE_INTEGER]) {
        await page.evaluate((y) => window.scrollTo(0, Math.min(y, document.documentElement.scrollHeight)), desplazamiento)
        if ((await cajaDe(carta)).bottom <= 0) break
        expect(await botonesBajoLaNav(page), `scroll ${desplazamiento}`).toEqual([])
      }
    })

    test("measure the card against the bottom nav (diagnostic, MEDIR_CARTA=1)", async ({ page }) => {
      test.skip(!MEDIR, "diagnostic only")
      await page.goto("/ideas")
      await expect(page.getByRole("button", { name: "Usar esta" })).toBeVisible()
      const informe = await page.evaluate(() => {
        const nav = document.querySelector<HTMLElement>(".nav-inferior")
        const main = document.querySelector("main")
        const carta = document.querySelector('[data-testid="idea-actual"] article')
        const caja = (nodo: Element) => {
          const r = nodo.getBoundingClientRect()
          return { arriba: Math.round(r.top), abajo: Math.round(r.bottom), alto: Math.round(r.height) }
        }
        return {
          ventana: { ancho: window.innerWidth, alto: window.innerHeight },
          raiz: getComputedStyle(document.documentElement).fontSize,
          nav: nav ? { ...caja(nav), posicion: getComputedStyle(nav).position } : null,
          main: main ? { ...caja(main), rellenoFinal: getComputedStyle(main).paddingBottom } : null,
          filasDeLaCarta: carta
            ? [...carta.children].map((hijo) => ({
                que: `${hijo.tagName.toLowerCase()} ${(hijo.textContent ?? "").trim().slice(0, 30)}`,
                ...caja(hijo),
              }))
            : [],
        }
      })
      console.log(JSON.stringify(informe, null, 2))
    })
  })
}
```

- [ ] **Step 2: Run the test and the measurement**

Run: `pnpm exec playwright test tests/e2e/carta-de-idea.spec.ts --project=app`
Expected: FAIL in at least the 375 x 667 test at `scroll 0`, with lines like `Usar esta: 640..692, nav at 575`.

Run: `MEDIR_CARTA=1 pnpm exec playwright test tests/e2e/carta-de-idea.spec.ts --project=app -g "measure"`
Expected: PASS, printing two JSON reports. Keep them for the handover (Task 17) and the report to Federico.

- [ ] **Step 3: Read the cause (stop rule)**

The expected cause: at scroll 0, the rows of `filasDeLaCarta` above the actions (pillar, hook, format line, source,
angle, format choice) end below `nav.arriba`; the actions follow them, so they start under the nav. `main.rellenoFinal`
plays no part (the nav is a sticky item in the flow, after `main`). That is what Step 4 fixes.

Stop and report to the coordinator with both JSON reports, without Step 4, if any of these is true:
- the test of Step 2 passed at both sizes before any change;
- the actions are under the nav only at the end of the page (`Number.MAX_SAFE_INTEGER` in the failure), not at 0;
- `nav.posicion` is not `sticky`.

- [ ] **Step 4: Write the failing unit tests**

Append to the `describe("BancoDeIdeas: composition", ...)` of `tests/unit/banco-de-ideas.test.tsx`:

```tsx
  it("floats the two actions above the bottom nav on a phone, keeping their room (change 28a)", () => {
    mostrar({}, [{ ...NUEVA_PARA_ORDEN }])
    const par = screen.getByRole("button", { name: "Usar esta" }).parentElement
    expect(par).toHaveAttribute("data-barra-flotante")
    expect(par).toHaveClass("acciones-de-idea", "bg-piedra")
    expect(par).toContainElement(screen.getByRole("button", { name: "Después" }))
  })
```

Append to `tests/unit/hueco-flotante.test.tsx`:

```tsx
describe("the idea's actions in globals.css (change 28a)", () => {
  it("float 8 px above the bottom nav below md, and stay in the card at large text", () => {
    expect(CSS).toMatch(
      /@media \(max-width: 767\.98px\)\s*\{\s*\.acciones-de-idea\s*\{\s*position:\s*sticky;\s*bottom:\s*calc\(var\(--alto-nav\) \+ 8px\);\s*z-index:\s*var\(--capa-barra\);/,
    )
    expect(CSS).toMatch(/html\[data-letra="grande"\] \.acciones-de-idea\s*\{\s*position:\s*static;/)
  })
})
```

Run: `pnpm exec vitest run --exclude '.worktrees/**' --exclude 'tests/e2e/**' --exclude 'tests/integration/**' tests/unit/banco-de-ideas.test.tsx tests/unit/hueco-flotante.test.tsx`
Expected: FAIL in the two new tests.

- [ ] **Step 5: Implement**

In `app/(app)/ideas/banco-de-ideas.tsx` add the import:

```tsx
import { HuecoFlotante } from "@/components/ui/hueco-flotante"
```

and replace the pair's `div` (the comment above it and the `div` that holds «Después» and the main button):

```tsx
              {/* Side by side at 390 px, one per row at large text; neither label wraps inside its pill. "Hacer el
                  carrusel" is too long to sit beside "Después" at 390 px: one per row then. On a phone the pair floats
                  above the bottom nav while the card scrolls under it (change 28a; globals.css places it). */}
              <div
                data-barra-flotante
                className={cn(
                  "acciones-de-idea -my-2 bg-piedra py-2",
                  formato === "carrusel"
                    ? "grid gap-2"
                    : "grid grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] gap-2",
                )}
              >
                <HuecoFlotante />
                <Boton variante="secundario" className={PAR_DE_BOTONES} onClick={() => despues(actual)}>
                  Después
                </Boton>
                <Boton
                  className={PAR_DE_BOTONES}
                  cargando={pendiente}
                  icono={<ArrowRight aria-hidden="true" size={ICONO.medio} />}
                  onClick={() => (formato === "carrusel" ? hacerCarrusel(actual) : usar(actual))}
                >
                  {formato === "carrusel" ? "Hacer el carrusel" : "Usar esta"}
                </Boton>
              </div>
```

`app/globals.css`, right after the `html[data-letra="grande"] .barra-de-lote` rule:

```css
/* Change 28a: on a phone the idea's two actions float 8 px above the bottom nav while the card scrolls under them, so
   the nav never cuts them; in the card from md (the nav is at the top) and at large text, where nothing is pinned. */
@media (max-width: 767.98px) {
  .acciones-de-idea {
    position: sticky;
    bottom: calc(var(--alto-nav) + 8px);
    z-index: var(--capa-barra);
  }
}
html[data-letra="grande"] .acciones-de-idea {
  position: static;
}
```

- [ ] **Step 6: Run everything that touches the card**

Run: the vitest command of Step 4.
Expected: PASS (and the earlier «keeps both labels on one line» test still finds `auto-fit` on the pair).

Run: `pnpm exec playwright test tests/e2e/carta-de-idea.spec.ts --project=app`
Expected: PASS (2 tests, the diagnostic skipped).

Run: `pnpm exec playwright test tests/e2e/barras-no-tapan-foco.spec.ts --project=app`
Expected: PASS (the floating pair is a pinned bar now; its room is kept).

Run: `pnpm exec playwright test tests/e2e/ideas.spec.ts --project=app`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
pnpm exec biome check --write tests/e2e/carta-de-idea.spec.ts "app/(app)/ideas/banco-de-ideas.tsx" app/globals.css tests/unit/banco-de-ideas.test.tsx tests/unit/hueco-flotante.test.tsx
head -1 "app/(app)/ideas/banco-de-ideas.tsx"
git add tests/e2e/carta-de-idea.spec.ts "app/(app)/ideas/banco-de-ideas.tsx" app/globals.css tests/unit/banco-de-ideas.test.tsx tests/unit/hueco-flotante.test.tsx
git commit -m "Float the idea's two actions above the bottom nav so it never cuts them

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 15: Desktop layout of the new pages (UX pass, before the captures)

**Files:**
- Create: `tests/e2e/pantallas-de-sistema.escritorio.ts`
- Modify (only if the pass asks for it): `components/pagina-no-encontrada.tsx`, `components/error-de-pantalla.tsx`,
  `components/fallo-de-la-app.tsx`, `app/globals.css` (`.acciones-de-idea`)

The layout decided here: the new pages sit in the app's 560 px column, left-aligned like the Biblioteca's not-found
and the error page; from md the not-found button keeps its label's width; nothing scrolls sideways; every control is
44 px or more; the idea's actions float only below md.

- [ ] **Step 1: Write the measurements**

`tests/e2e/pantallas-de-sistema.escritorio.ts`:

```ts
import { randomUUID } from "node:crypto"
import { expect, type Page, test } from "@playwright/test"
import { pool } from "../integration/db"
import { vaciarPiezasEIdeas } from "../integration/siembra"
import { alerta, bloquearRedExterna, capturar, configurarServicios, revisarConAxe } from "./ayudas"
import { sembrarEscena } from "./escena"
import { cajaDe, controlesBajos, rem, sobraDeAncho } from "./medidas-de-escritorio"

// Runs only in the `escritorio` project; each describe sets its width.
const CAPTURAR = process.env.CAPTURAS_DE_28A === "1"

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  await configurarServicios()
})

test.afterAll(async () => {
  await pool.query("grant select on public.consultas to authenticated")
  await vaciarPiezasEIdeas()
})

/** What every new page must keep at every width. */
async function revisarPagina(page: Page, nombre: string, ancho: number): Promise<void> {
  await page.evaluate(() => document.fonts.ready)
  expect(await sobraDeAncho(page), `${nombre} a ${ancho}`).toBeLessThanOrEqual(0)
  expect(await controlesBajos(page), `${nombre} a ${ancho}`).toEqual([])
  if (ancho >= 768) expect((await cajaDe(page.locator("main"))).width, `${nombre} a ${ancho}`).toBeLessThanOrEqual(560)
  expect(await revisarConAxe(page, `${nombre} a ${ancho}`)).toEqual([])
  if (CAPTURAR) await capturar(page, `28a-${nombre}-${ancho}`, { completa: true })
}

for (const ancho of [375, 768, 1024, 1280]) {
  test.describe(`at ${ancho} px`, () => {
    test.use({ viewport: { width: ancho, height: 900 } })

    test(`the app's not-found page fits ${ancho} px`, async ({ page }) => {
      await page.goto(`/guion/${randomUUID()}`)
      await expect(page.getByRole("heading", { level: 1, name: "No encontré esta página." })).toBeVisible()
      const boton = await cajaDe(page.getByRole("link", { name: "Ir a Inicio" }))
      const titulo = await cajaDe(page.getByRole("heading", { level: 1 }))
      expect(Math.abs(boton.left - titulo.left), "aligned left").toBeLessThanOrEqual(1)
      if (ancho >= 768) expect(boton.width, "label width from md").toBeLessThanOrEqual(22 * (await rem(page)))
      await revisarPagina(page, "no-encontrada", ancho)
    })

    test(`the root not-found page fits ${ancho} px`, async ({ page }) => {
      await page.goto("/esta-direccion-no-existe")
      await expect(page.getByRole("heading", { level: 1, name: "No encontré esta página." })).toBeVisible()
      await revisarPagina(page, "raiz-no-encontrada", ancho)
    })

    test(`the error page fits ${ancho} px`, async ({ page }) => {
      await pool.query("revoke select on public.consultas from authenticated")
      try {
        await page.goto("/metricas")
        await expect(alerta(page, "No pude cargar esta pantalla.")).toBeVisible()
        await revisarPagina(page, "error", ancho)
      } finally {
        await pool.query("grant select on public.consultas to authenticated")
      }
    })

    test(`the idea card's actions at ${ancho} px`, async ({ page }) => {
      await sembrarEscena()
      await page.goto("/ideas")
      await expect(page.getByRole("button", { name: "Usar esta" })).toBeVisible()
      await page.evaluate(() => window.scrollTo(0, 0))
      const par = page.locator("[data-barra-flotante]")
      await expect(par).toHaveCSS("position", ancho >= 768 ? "static" : "sticky")
      if (ancho < 768) {
        const nav = await cajaDe(page.getByRole("navigation", { name: "Secciones" }))
        expect((await cajaDe(par)).bottom, "above the nav").toBeLessThanOrEqual(nav.top)
      }
      expect(await sobraDeAncho(page)).toBeLessThanOrEqual(0)
      expect(await revisarConAxe(page, `carta de idea a ${ancho}`)).toEqual([])
      if (CAPTURAR) await capturar(page, `28a-carta-de-idea-${ancho}`)
    })
  })
}
```

- [ ] **Step 2: Run the measurements**

Run: `pnpm exec playwright test tests/e2e/pantallas-de-sistema.escritorio.ts --project=escritorio`
Expected: PASS (16 tests). A failure here is a layout bug: fix the page, not the measurement.

- [ ] **Step 3: The UX pass**

Following `~/.claude/lessons/ui-methodology.md`: run `/impeccable critique` on the app's not-found, the error page and
`/ideas` at 1280 px and at 390 px, then `web-design-guidelines` on `components/pagina-no-encontrada.tsx`,
`components/error-de-pantalla.tsx`, `components/fallo-de-la-app.tsx` and the pair in
`app/(app)/ideas/banco-de-ideas.tsx`. Apply only findings that keep the layout decided above, the existing tokens and
components, and the phone layout. Typical ones to expect: the floating pair needs a clear edge where the card's text
passes under it (a `shadow-relieve` on the pinned strip only, never a new color); the toast of «Usar esta» sits over
the floating pair for its 8 s (it has «Deshacer»; leave it unless the critique finds a control that becomes
unreachable); the error page's three blocks read in order (error, calm line, actions).

- [ ] **Step 4: Re-run what the changes touch**

Run: `pnpm exec playwright test tests/e2e/pantallas-de-sistema.escritorio.ts --project=escritorio`
Expected: PASS. If Step 3 changed the card or the error page, also:
Run: `pnpm exec playwright test tests/e2e/carta-de-idea.spec.ts tests/e2e/pantallas-de-sistema.spec.ts --project=app`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
pnpm exec biome check --write tests/e2e/pantallas-de-sistema.escritorio.ts
git add tests/e2e/pantallas-de-sistema.escritorio.ts
git commit -m "Measure the system pages and the idea's actions from 375 to 1280 px

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

If Step 3 changed files, commit them separately, naming each file by path, with the message
`Polish the system pages and the floating idea actions after the UX pass` and the same trailer.

### Task 16: Captures at 375, 768, 1024 and 1280 px

**Files:** none changed (the captures go to the folder `capturar` writes to, `CAPTURAS_E2E` or
`test-results/capturas`).

- [ ] **Step 1: Take them**

Run: `CAPTURAS_DE_28A=1 pnpm exec playwright test tests/e2e/pantallas-de-sistema.escritorio.ts --project=escritorio`
Expected: PASS, and 16 files: `28a-no-encontrada-<ancho>.png`, `28a-raiz-no-encontrada-<ancho>.png`,
`28a-error-<ancho>.png` and `28a-carta-de-idea-<ancho>.png` for 375, 768, 1024 and 1280.

- [ ] **Step 2: Look at them**

Open the four widths of each. Check: the not-found title, line and button read top to bottom on the left, the button
not stretched from 768; the error page shows the error block, «No se perdió nada de lo que ya firmaste.», «Intentar de
nuevo» and the quiet «Ir a Inicio»; at 375 the idea's «Después» and «Usar esta» sit whole above the nav with the card
passing under them, and from 768 they sit in the card. A problem found here goes back to Task 15 Step 3.

- [ ] **Step 3: Nothing to commit**

The captures are review material and stay out of git.

### Task 17: Handover notes

**Files:**
- Modify: `docs/TRASPASO.md` (a new section right before `## Siguiente`)

- [ ] **Step 1: Add the section**

In `docs/TRASPASO.md`, right before the line `## Siguiente`, insert:

```markdown
## Pantallas de sistema, barras y «Volver» (issue 41, cambio 28, entrega 28a)

- Pantallas de sistema en español: `app/(app)/not-found.tsx` (con la navegación de la app) y `app/not-found.tsx` (una
  dirección fuera de toda ruta) dicen «No encontré esta página.» con «Ir a Inicio». `app/global-error.tsx` trae su
  propio documento (`lang="es-CL"`, `globals.css`, sin proveedores ni fuente). `app/(app)/error.tsx` suma «No se
  perdió nada de lo que ya firmaste.» e «Ir a Inicio» (un `<a>`: carga completa). Los textos viven en
  `lib/dominio/pantallas-de-sistema.ts`. Con `loading.tsx`, un `notFound()` responde 200: las pruebas miran el texto.
- Next 16.4 pasa `retry` a `error.tsx` y `global-error.tsx`, ya no `unstable_retry`: «Intentar de nuevo» no hacía
  nada desde que subimos a 16.4.5 (#71). `PropiedadesDeError` y las dos pantallas de error usan `retry`.
- Barras fijas (WCAG 2.4.11): `scroll-padding` en `html` reserva la barra inferior (abajo en el celular, arriba desde
  md) y la barra que flota sobre ella (`[data-barra-flotante]`: la de lote y las acciones de la carta de idea, que
  `HuecoFlotante` mide en `--hueco-flotante`). En las puertas la nav no está y manda la regla de la barra de firma
  (#78). Con letra grande nada queda fijo.
- Carta de idea: en el celular lo que va sobre «Después» y «Usar esta» (gancho, fuente, ángulo y formato) terminaba
  bajo el borde de la barra inferior (medido con `MEDIR_CARTA=1` en `tests/e2e/carta-de-idea.spec.ts`). Ahora el par
  flota 8 px sobre la barra mientras la carta pasa debajo (`.acciones-de-idea`); desde md y con letra grande queda en
  la carta. Una carta sin «Por qué» termina en el par, que no puede flotar más allá del final de la carta.
- «Volver» inteligente (`components/ui/volver-inteligente.tsx`) solo en las piezas (guion, carrusel en las puertas 1
  y 2, video y los estados sin firma de `EstadoSencillo`), el Calendario y el banco de ideas; el resto mantiene su
  padre fijo. `RastroDeNavegacion` (en el layout de la app) anota por pestaña en `sessionStorage`
  (`conidolly:rastro`) de qué pantalla llegó. Regla (`lib/dominio/volver.ts`): con `?desde=aviso`, Inicio; si llegó
  navegando en la app, vuelve con el historial y dice «Volver»; abierta directo, recargada o con el botón atrás del
  navegador, Inicio. El servidor dibuja «Inicio» y el cliente cambia después de montar.
- `rutaDeAviso` agrega `?desde=aviso` a toda ruta menos Inicio; `/video/<id>` de un carrusel y `/guion/<id>` de un
  reel ya grabado lo conservan al redirigir. Los push que mandan las tareas de Trigger lo llevarán desde el próximo
  despliegue de Trigger; mientras, un push abre la app con carga completa y «Volver» ya lleva a Inicio.
- `docs/DESIGN.md`: The Always Light Rule (sin `dark:` ni `prefers-color-scheme: dark`, revisado en
  `tests/unit/diseno-reglas.test.ts`) y The Undo Window Rule (el «Deshacer» de 8 s se queda).
- Pendiente con Coni: si la barra inferior vuelve a Guion y Video. Siguen después 28b (firma), 28c (gasto) y 28d
  (autoguardado).
- Pruebas: unit `pantallas-de-sistema`, `error-de-pantalla`, `volver`, `volver-inteligente`, `volver-en-pantallas`,
  `rastro-de-navegacion`, `hueco-flotante`, `avisos`, `diseno-reglas`; e2e `pantallas-de-sistema.spec.ts` y
  `.escritorio.ts`, `volver.spec.ts` y `.escritorio.ts`, `barras-no-tapan-foco.spec.ts` y `.escritorio.ts`,
  `carta-de-idea.spec.ts`. El error forzado de las pruebas quita y devuelve `select` sobre `public.consultas`.

```

If Task 14 Step 3 found a different cause and Federico decided another fix, replace the «Carta de idea» bullet with
what was measured and done.

- [ ] **Step 2: Check for em dashes**

Run: `perl -CSD -ne 'print "$.:$_" if /\x{2014}/' docs/TRASPASO.md`
Expected: no output.

- [ ] **Step 3: Commit**

```bash
git add docs/TRASPASO.md
git commit -m "Hand over change 28a: system pages, pinned bars and Volver

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 18: Full verification

**Files:** none (fix only what fails, in the file that fails, with its own commit).

- [ ] **Step 1: Unit suite**

Run: `pnpm test:run`
Expected: PASS, and `git status` clean afterwards.

- [ ] **Step 2: Integration suite**

Run: `pnpm test:db`
Expected: PASS except the known, unrelated `motor-semanal` failure (#133). Any other failure is this change's.

- [ ] **Step 3: Types, lint and build**

Run: `pnpm type && pnpm lint && pnpm build`
Expected: PASS with no errors.

- [ ] **Step 4: The e2e that touch this change, one run at a time**

Run each, waiting for one to end before the next:

```bash
pnpm exec playwright test tests/e2e/pantallas-de-sistema.spec.ts --project=app
pnpm exec playwright test tests/e2e/pantallas-de-sistema.escritorio.ts --project=escritorio
pnpm exec playwright test tests/e2e/volver.spec.ts --project=app
pnpm exec playwright test tests/e2e/volver.escritorio.ts --project=escritorio
pnpm exec playwright test tests/e2e/barras-no-tapan-foco.spec.ts --project=app
pnpm exec playwright test tests/e2e/barras-no-tapan-foco.escritorio.ts --project=escritorio
pnpm exec playwright test tests/e2e/carta-de-idea.spec.ts tests/e2e/ideas.spec.ts tests/e2e/avisos.spec.ts tests/e2e/calendario.spec.ts tests/e2e/inicio.spec.ts tests/e2e/barras.spec.ts tests/e2e/letra-grande.spec.ts tests/e2e/accesibilidad.spec.ts --project=app
pnpm exec playwright test tests/e2e/guion.spec.ts tests/e2e/video.spec.ts tests/e2e/carrusel.spec.ts tests/e2e/estados.spec.ts tests/e2e/biblioteca.spec.ts --project=app
pnpm exec playwright test tests/e2e/firma-no-tapa-foco.escritorio.ts tests/e2e/inicio.escritorio.ts tests/e2e/estados.escritorio.ts --project=escritorio
pnpm exec playwright test tests/e2e/visual.spec.ts --project=app
```

Expected: PASS. In `visual.spec.ts` only the `ideas*` snapshots may differ, and only by the pair's strip (`-my-2
py-2 bg-piedra`, Task 14). Open the diff images in `test-results/`; if that is the only change, update just those:
`pnpm exec playwright test tests/e2e/visual.spec.ts --project=app -g "ideas" --update-snapshots`, look at the new
`tests/e2e/visual.spec.ts-snapshots/ideas*-app-darwin.png`, and commit them with the message
`Update the ideas snapshots for the floating actions` and the trailer. Any other diff is a bug of this change.

- [ ] **Step 5: Banned patterns in the new and changed code**

Run: `perl -CSD -ne 'print "$ARGV:$.:$_" if /\x{2014}|as any|\@ts-expect-error|#[0-9a-fA-F]{6}\b/; close ARGV if eof' lib/dominio/pantallas-de-sistema.ts lib/dominio/volver.ts lib/avisos/tipos.ts components/error-de-pantalla.tsx components/pagina-no-encontrada.tsx components/fallo-de-la-app.tsx components/rastro-de-la-pestana.ts components/rastro-de-navegacion.tsx components/ui/volver-inteligente.tsx components/ui/hueco-flotante.tsx components/barra-de-lote.tsx "app/(app)/error.tsx" "app/(app)/biblioteca/error.tsx" "app/(app)/not-found.tsx" app/not-found.tsx app/global-error.tsx "app/(app)/layout.tsx" "app/(app)/video/[id]/page.tsx" "app/(app)/guion/[id]/page.tsx" "app/(app)/ideas/banco-de-ideas.tsx" tests/unit/pantallas-de-sistema.test.tsx tests/unit/volver*.ts* tests/unit/rastro-de-navegacion.test.tsx tests/unit/hueco-flotante.test.tsx tests/e2e/pantallas-de-sistema.* tests/e2e/volver.* tests/e2e/barras-no-tapan-foco* tests/e2e/carta-de-idea.spec.ts`
Expected: no output.

Run: `grep -rn "No encontré esta página\|No se perdió nada\|No pude cargar Conidolly" app components`
Expected: no output (the words live in `lib/dominio/pantallas-de-sistema.ts`).

- [ ] **Step 6: Line 1 of every client file**

Run: `for f in components/rastro-de-navegacion.tsx components/ui/volver-inteligente.tsx components/ui/hueco-flotante.tsx components/error-de-pantalla.tsx "app/(app)/error.tsx" "app/(app)/biblioteca/error.tsx" app/global-error.tsx "app/(app)/ideas/banco-de-ideas.tsx" "app/(app)/guion/[id]/pantalla-guion.tsx" "app/(app)/guion/[id]/pantalla-carrusel.tsx" "app/(app)/guion/[id]/puerta-2-carrusel.tsx" "app/(app)/video/[id]/pantalla-video.tsx"; do printf '%s: ' "$f"; head -1 "$f"; done`
Expected: `"use client"` on every line.

- [ ] **Step 7: Confirm only the intended files changed against the base**

Run: `git diff --stat origin/main...HEAD`
Expected: the files of the «File structure» table, the spec, this plan, and (if Task 18 Step 4 updated them) the
`ideas*` snapshots; no migration, nothing under `trigger/` or `supabase/`.

---

## Rollout (not for implementers)

App only, as the spec says: PR, CI green, merge with the usual conditions. No migration and no Trigger deploy. After
the merge, in production: open `/guion/<a random uuid>` (the Spanish page), open a piece from the calendar and tap
«Volver», and tap a notice in Inicio (its address ends in `?desde=aviso` and «Volver» says «Inicio»). The push mark
arrives with the next Trigger deploy of any other change (Ajustes a la spec 5); nothing waits on it.

## Self-review

**Spec coverage.**

| Spec item | Task |
|---|---|
| `app/(app)/not-found.tsx` with title, detail and «Ir a Inicio» | 4, 7, 15 |
| `app/not-found.tsx` outside the session | 4, 7, 15 |
| `app/global-error.tsx` with its own `<html>`/`<body>`, Spanish, tokens only | 5 (Ajustes 10) |
| `error.tsx` keeps «Intentar de nuevo» and the notice to WAV, adds the calm line and «Ir a Inicio»; Biblioteca's stays | 2 (retry fix, Ajustes 1), 3, 7 |
| Texts in one domain module | 1, 3, 4, 5, 18 Step 5 |
| notFound answers 200: tests assert text | 7 |
| scroll-padding: nav below md, top from md, batch bar, sign bar keeps priority | 13 (Ajustes 11) |
| Idea card buttons never under the nav, cause measured | 14 (Ajustes 12) |
| Tab test on `/`, `/ideas`, `/ajustes` and the batch bar, phone and desktop | 13 (Ajustes 2) |
| Smart «Volver» only on pieces, calendario and ideas bank; others keep their parent | 11 (Ajustes 6 and 7) |
| Per-tab tracker in the app layout | 10 |
| Rule: notice, in-app, direct; server Inicio then client switch | 9, 11, 12 (Ajustes 8) |
| `rutaDeAviso` adds `?desde=aviso`; carousel notice lands right | 8, 12 (Ajustes 3, 4 and 5) |
| DESIGN.md: no countdown, 8 s Deshacer stays; always light, with the unit scan | 6 (Ajustes 15) |
| Unit tests of the spec | 1 to 6, 8 to 11, 13, 14 |
| e2e of the spec (404 in app, root page, calendar Volver, notice Volver, Tab, axe) | 7, 12, 13, 15 |
| Captures at 375, 768, 1024 and 1280 of the 404, the forced error and the idea card | 15, 16 |
| No migration, no Trigger | 18 Step 7, Rollout |

**Placeholder scan.** No step says «add validation», «handle edge cases» or «similar to». The service-worker test of
Task 8 reuses the setup lines of the test right beside it, which the step names. The UX pass (Task 15 Step 3) is a
review with fixed acceptance criteria (the measurements of Step 1 and the decided layout). Task 14 has an explicit
stop rule instead of an open fix.

**Type consistency.** `TEXTOS_DE_SISTEMA` keys (`noEncontrada`, `quizasDescartada`, `pantallaFallida`, `nadaPerdido`,
`appFallida`, `puedeSerLaConexion`, `intentarDeNuevo`, `irAInicio`) are the same in Tasks 1, 3, 4 and 5.
`PropiedadesDeError` has `retry` in Tasks 2 and 3. `MARCA_DE_AVISO`, `conMarcaDeAviso`, `vieneDeAviso` and
`seguirMarcaDeAviso` are defined in Task 8 and used in Tasks 9 and 12. `Rastro`, `rastroAlLlegar({ ruta, previa,
porHistorial })`, `leerRastro`, `destinoDeVolver({ ruta, busqueda, rastro })`, `CLAVE_DEL_RASTRO` and
`EVENTO_DEL_RASTRO` (both `"conidolly:rastro"`) are defined in Task 9 and used in Tasks 10 to 12 and their tests.
`rastroDeLaPestana`, `guardarRastroDeLaPestana` and `alCambiarElRastro` are defined in Task 10 and used in Task 11.
`huecoDeBarra(estilo, alto)` and `HuecoFlotante` are defined in Task 13 and used in Task 14. The data attributes
`data-barra-flotante` and the classes `.acciones-de-idea` and `.nav-inferior` match between the components, the CSS
and the e2e helpers.
