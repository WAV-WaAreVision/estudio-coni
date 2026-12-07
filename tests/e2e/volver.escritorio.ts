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
  await expect(volver).toHaveAttribute("href", "/calendario?vista=agenda")
  await volver.click()
  await expect(page).toHaveURL(/\/calendario\?vista=agenda$/)
})
