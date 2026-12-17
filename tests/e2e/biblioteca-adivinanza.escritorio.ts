import { expect, test } from "@playwright/test"
import {
  BASE_0,
  BASE_1,
  CERCA,
  type EscenaDeAdivinanza,
  LEJOS,
  sembrarAdivinanza,
  ultimaCalificacion,
  vaciarAdivinanza,
} from "./adivinanza-escena"
import { bloquearRedExterna, revisarConAxe } from "./ayudas"

// Runs only in the `escritorio` project, at its 1280 px: the side panel next to the table.
let escena: EscenaDeAdivinanza

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  escena = await sembrarAdivinanza()
})

test.afterEach(() => vaciarAdivinanza())

test("the side panel shows the guess until Coni rates the topic; «Territorio nuevo» lists only the far topic", async ({
  page,
}) => {
  await page.goto(`/biblioteca/temas?red=linkedin&t=${escena.cerca}`)
  const panel = page.getByRole("region", { name: CERCA })
  const linea = panel.getByText(`Probablemente alto · se parece a ${BASE_0} y ${BASE_1}`)
  await expect(linea).toBeVisible()
  const grupo = panel.getByRole("group", { name: "Interés en LinkedIn" })
  // The buttons are heard with the guess.
  await expect(grupo).toHaveAccessibleDescription(`Probablemente alto · se parece a ${BASE_0} y ${BASE_1}`)
  const tabla = page.getByRole("table", { name: "Temas" })
  // At 1280 the short guess sits above the row's buttons; its copy under the name is for narrower widths.
  const fila = tabla.getByRole("row", { name: new RegExp(CERCA) })
  await expect(fila.getByText("Probablemente Alto").filter({ visible: true })).toHaveCount(1)
  expect(await revisarConAxe(page, "temas con la adivinanza en el panel")).toEqual([])
  await page.waitForLoadState("networkidle")

  await grupo.getByRole("button", { name: "Alto" }).click()
  await expect
    .poll(() => ultimaCalificacion(escena.cerca))
    .toEqual({
      nivel: "alto",
      origen: "temas",
      nivel_adivinado: "alto",
    })
  await expect(grupo.getByRole("button", { name: "Alto" })).toHaveAttribute("aria-pressed", "true")
  await expect(linea).toHaveCount(0)
  await expect(fila.getByText("Probablemente Alto").filter({ visible: true })).toHaveCount(0)
  await expect(page.getByText("Interés en LinkedIn: alto", { exact: true })).toHaveCount(1)

  await page.goto("/biblioteca/temas?red=linkedin&interes=nuevo")
  await expect(page).toHaveURL(/[?&]interes=nuevo(?:&|$)/)
  const filas = tabla.getByRole("row").filter({ hasText: "E2E 3b" })
  await expect(filas).toHaveCount(1)
  await expect(filas.first()).toContainText(LEJOS)
  await expect(filas.first().getByText("Territorio nuevo", { exact: true })).toBeVisible()
  expect(await revisarConAxe(page, "temas en territorio nuevo")).toEqual([])
})
