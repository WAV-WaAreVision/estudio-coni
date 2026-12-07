import { expect, test } from "@playwright/test"
import { vaciarPiezasEIdeas } from "../integration/siembra"
import { bloquearRedExterna, configurarServicios, simularMedios } from "./ayudas"
import { altoDeLaNav, PANTALLAS, sembrarParaTabular, tapadosAlTabular } from "./barras-no-tapan-foco-comun"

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

test.describe("the nav at 1024 x 768", () => {
  test.use({ viewport: { width: 1024, height: 768 } })

  test("--alto-nav-arriba is the top nav's real height", async ({ page }) => {
    const { real, constante } = await altoDeLaNav(page, "--alto-nav-arriba")
    expect(constante).toBeCloseTo(real, 0)
  })
})
