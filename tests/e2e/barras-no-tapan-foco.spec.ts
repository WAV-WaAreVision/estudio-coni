import { expect, test } from "@playwright/test"
import { vaciarPiezasEIdeas } from "../integration/siembra"
import { bloquearRedExterna, configurarServicios, simularMedios } from "./ayudas"
import { altoDeLaNav, PANTALLAS, sembrarParaTabular, tapadosAlTabular } from "./barras-no-tapan-foco-comun"

// Change 28a, WCAG 2.2 SC 2.4.11, on a phone (390 x 844 and 375 x 667): the nav is pinned to the bottom.
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  await configurarServicios()
  await simularMedios(page)
  await sembrarParaTabular()
})

test.afterAll(vaciarPiezasEIdeas)

for (const viewport of [
  { width: 390, height: 844 },
  { width: 375, height: 667 },
]) {
  test.describe(`at ${viewport.width} x ${viewport.height}`, () => {
    test.use({ viewport })

    for (const pantalla of PANTALLAS) {
      for (const hacia of ["adelante", "atras"] as const) {
        test(`${pantalla.nombre}, ${hacia}: no control the Tab key reaches hides under a pinned bar`, async ({
          page,
        }) => {
          await pantalla.abrir(page)
          expect(await tapadosAlTabular(page, hacia)).toEqual([])
        })
      }
    }
  })
}

test.describe("the nav at 375 x 667", () => {
  test.use({ viewport: { width: 375, height: 667 } })

  test("--alto-nav is the bottom nav's real height", async ({ page }) => {
    const { real, constante } = await altoDeLaNav(page, "--alto-nav")
    expect(constante).toBeCloseTo(real, 0)
  })
})
