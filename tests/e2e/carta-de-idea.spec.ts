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
        await page.evaluate(
          (y) => window.scrollTo(0, Math.min(y, document.documentElement.scrollHeight)),
          desplazamiento,
        )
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
