import { expect, test } from "@playwright/test"
import { vaciarPiezasEIdeas } from "../integration/siembra"
import { bloquearRedExterna, configurarServicios, simularMedios } from "./ayudas"
import { altoDeLaNav, PANTALLAS, sembrarParaTabular, tapadosAlTabular } from "./barras-no-tapan-foco-comun"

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

test.describe("the nav at 375 x 667", () => {
  test.use({ viewport: { width: 375, height: 667 } })

  test("--alto-nav is the bottom nav's real height", async ({ page }) => {
    const { real, constante } = await altoDeLaNav(page, "--alto-nav")
    expect(constante).toBeCloseTo(real, 0)
  })
})
