import { expect, test } from "@playwright/test"
import { bloquearRedExterna, capturar, revisarConAxe } from "./ayudas"
import {
  GANCHO_PROVISORIO,
  PILAR_PROVISORIO_INSTAGRAM,
  PILAR_PROVISORIO_LINKEDIN,
  sembrarAutoresYTemas,
  sembrarGanchoProvisorio,
  sembrarGanchos,
} from "./biblioteca-escena"
import { cajaDe, sobraDeAncho } from "./medidas-de-escritorio"

// Runs only in the `escritorio` project (1280 x 900 unless a describe below changes it).
let provisoria = ""

const LINEA = `Pilar provisorio: ${PILAR_PROVISORIO_LINKEDIN} (LinkedIn) · ${PILAR_PROVISORIO_INSTAGRAM} (Instagram)`

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  await sembrarAutoresYTemas()
  await sembrarGanchos()
  provisoria = await sembrarGanchoProvisorio()
})

test("the table puts the provisional pillars under the phrase, and the panel marks them", async ({ page }) => {
  await page.goto(`/biblioteca/ganchos?g=${provisoria}`)
  const tabla = page.getByRole("table", { name: "Ganchos" })
  const fila = tabla.getByRole("row").filter({ hasText: GANCHO_PROVISORIO })
  await expect(fila).toContainText(LINEA)
  const panel = page.getByRole("region", { name: `«${GANCHO_PROVISORIO}»` })
  await expect(panel).toContainText(`${PILAR_PROVISORIO_INSTAGRAM} (provisorio)`)
  await expect(panel).toContainText(`${PILAR_PROVISORIO_LINKEDIN} (provisorio)`)
})

for (const ancho of [375, 768, 1024, 1280]) {
  test.describe(`at ${ancho} px`, () => {
    test.use({ viewport: { width: ancho, height: 900 } })

    test(`a provisional hook and its claim fit ${ancho} px, pass axe and are captured for review`, async ({ page }) => {
      const conPanel = ancho >= 768
      await page.goto(conPanel ? `/biblioteca/ganchos?g=${provisoria}` : "/biblioteca/ganchos")
      await expect(page.locator("main h1")).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      expect(await sobraDeAncho(page), `lista a ${ancho}`).toBeLessThanOrEqual(0)
      if (conPanel) {
        const tabla = await cajaDe(page.getByRole("table", { name: "Ganchos" }))
        const panel = await cajaDe(page.getByRole("complementary", { name: "Gancho elegido" }))
        expect(tabla.right, "la tabla no se mete bajo el panel").toBeLessThanOrEqual(panel.left + 1)
      } else {
        await expect(page.getByRole("list", { name: "Ganchos" }).getByRole("listitem").first()).toContainText(LINEA)
      }
      expect(await revisarConAxe(page, `ganchos con un provisorio a ${ancho}`)).toEqual([])
      await capturar(page, `biblioteca-ganchos-provisorio-${ancho}`, { completa: true })

      await page.goto(`/biblioteca/afirmaciones/${provisoria}`)
      await expect(page.locator("main h1")).toBeVisible()
      expect(await sobraDeAncho(page), `afirmación a ${ancho}`).toBeLessThanOrEqual(0)
      const texto = await cajaDe(page.getByTestId("pagina-principal"))
      const etiquetas = await cajaDe(page.getByTestId("pagina-etiquetas"))
      if (conPanel) expect(texto.right, "dos columnas").toBeLessThanOrEqual(etiquetas.left)
      else expect(etiquetas.top, "una columna, el texto primero").toBeGreaterThanOrEqual(texto.bottom)
      expect(await revisarConAxe(page, `afirmación provisoria a ${ancho}`)).toEqual([])
      await capturar(page, `biblioteca-afirmacion-provisoria-${ancho}`, { completa: true })
    })
  })
}
