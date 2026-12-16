import { expect, type Page, test } from "@playwright/test"
import { pool } from "../integration/db"
import { bloquearRedExterna, revisarConAxe } from "./ayudas"
import { type EscenaDeAutoresYTemas, sembrarAutoresYTemas, TEMA_PRINCIPAL } from "./biblioteca-escena"
import { cajaDe, sobraDeAncho } from "./medidas-de-escritorio"

// Runs only in the `escritorio` project. The desktop rule: measured at 768, 1024 and 1280.
const ANCHOS = [768, 1024, 1280] as const
let escena: EscenaDeAutoresYTemas

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  escena = await sembrarAutoresYTemas()
})

async function nivel(temaId: string): Promise<string | null> {
  const { rows } = await pool.query<{ nivel: string }>(
    "select nivel from public.tema_interes_vigente where tema_id = $1 and red = 'linkedin'",
    [temaId],
  )
  return rows[0]?.nivel ?? null
}

const grupoDelPanel = (page: Page) =>
  page.getByRole("region", { name: TEMA_PRINCIPAL }).getByRole("group", { name: "Interés en LinkedIn" })

test("the side panel rates at every width; the table's «Interés» column shows from 1280 and follows the panel", async ({
  page,
}) => {
  const hallazgos: string[] = []
  for (const ancho of ANCHOS) {
    await page.setViewportSize({ width: ancho, height: 900 })
    await page.goto(`/biblioteca/temas?red=linkedin&t=${escena.carga}`)
    const panel = page.getByRole("region", { name: TEMA_PRINCIPAL })
    const grupo = grupoDelPanel(page)
    await expect(grupo.getByRole("button")).toHaveCount(3)
    const caja = await cajaDe(panel)
    for (const i of [0, 1, 2]) {
      const boton = await cajaDe(grupo.getByRole("button").nth(i))
      expect(boton.left).toBeGreaterThanOrEqual(caja.left)
      expect(boton.right).toBeLessThanOrEqual(caja.right)
    }
    const columna = page.getByRole("table", { name: "Temas" }).getByRole("columnheader", { name: "Interés" })
    if (ancho >= 1280) await expect(columna).toBeVisible()
    else await expect(columna).toBeHidden()
    expect(await sobraDeAncho(page)).toBe(0)
    hallazgos.push(...(await revisarConAxe(page, `temas con panel a ${ancho}`)))
  }
  expect(hallazgos).toEqual([])

  // At 1280 the row and the panel are two controls of one rating: saving from the panel refreshes the row.
  await grupoDelPanel(page).getByRole("button", { name: "Medio" }).click()
  await expect.poll(() => nivel(escena.carga)).toBe("medio")
  const fila = page.getByRole("table", { name: "Temas" }).getByRole("row", { name: new RegExp(TEMA_PRINCIPAL) })
  await expect(
    fila
      .getByRole("group", { name: `Interés en LinkedIn: ${TEMA_PRINCIPAL}`, exact: true })
      .getByRole("button", { name: "Medio" }),
  ).toHaveAttribute("aria-pressed", "true")
})

test("a topic's page puts «Tu interés» in the panel column, above the pillars, at every width", async ({ page }) => {
  const hallazgos: string[] = []
  for (const ancho of ANCHOS) {
    await page.setViewportSize({ width: ancho, height: 900 })
    await page.goto(`/biblioteca/temas/${escena.carga}`)
    const seccion = page.getByRole("region", { name: "Tu interés" })
    // Measured once the page has settled, as the other desktop page specs do: a box read mid-render comes back empty.
    await expect(seccion).toBeVisible()
    await expect(page.getByTestId("pagina-panel")).toBeVisible()
    const panel = await cajaDe(page.getByTestId("pagina-panel"))
    const principal = await cajaDe(page.getByTestId("pagina-principal"))
    const interes = await cajaDe(seccion)
    expect(interes.left).toBeGreaterThanOrEqual(panel.left)
    expect(interes.right).toBeLessThanOrEqual(panel.right)
    expect(interes.left).toBeGreaterThan(principal.right)
    const pilares = await cajaDe(page.getByRole("region", { name: "Pilares" }))
    expect(interes.bottom).toBeLessThanOrEqual(pilares.top)
    expect(await sobraDeAncho(page)).toBe(0)
    hallazgos.push(...(await revisarConAxe(page, `página del tema a ${ancho}`)))
  }
  expect(hallazgos).toEqual([])
})
