import { expect, test } from "@playwright/test"
import { bloquearRedExterna, capturar, entrarComo, revisarConAxe } from "./ayudas"
import {
  aperturas,
  DATO,
  laUltimaBusqueda,
  OCULTA,
  perillaGuardada,
  perillasDeLasBusquedas,
  sembrarBuscar,
  TEMA,
  VISIBLE,
  vaciarBuscar,
} from "./buscar-escena"
import { CORREO_DEL_MANTENEDOR } from "./entorno"

// Change 1-A on the phone. The run has no VOYAGE_API_KEY, so every search is by words only (deviation 11).

let material: string
let visible: string

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  ;({ visible, material } = await sembrarBuscar())
})

test.afterEach(() => vaciarBuscar())

test("she finds a claim by an acronym, opens it in its material and comes back to the same search", async ({
  page,
}) => {
  await page.goto("/biblioteca/buscar")
  await expect(page.getByLabel("¿Qué buscas?")).toBeVisible()
  await expect(page.getByText("Prueba con:")).toBeVisible()
  await capturar(page, "1a-buscar-inicio-celular", { completa: true })
  expect(await revisarConAxe(page, "buscar sin buscar")).toEqual([])
  await page.waitForLoadState("networkidle")

  await page.getByLabel("¿Qué buscas?").fill("OMS")
  await page.getByRole("button", { name: "Buscar", exact: true }).click()
  await expect(page).toHaveURL(/\/biblioteca\/buscar\?q=OMS$/)
  await expect(page.getByText("Hoy busco solo por palabras: el buscador por significado no responde.")).toBeVisible()
  await expect(page.getByRole("link", { name: VISIBLE })).toBeVisible()
  await expect(page.getByRole("link", { name: DATO })).toHaveCount(0)
  await expect(page.getByText("Por palabra", { exact: true })).toBeVisible()
  await expect.poll(laUltimaBusqueda).toEqual({ frase: "OMS", modo: "solo_palabras", motivo_modo: "sin_llave" })
  await capturar(page, "1a-buscar-resultados-celular", { completa: true })
  expect(await revisarConAxe(page, "buscar con resultados")).toEqual([])

  await page.getByRole("link", { name: "Ver en el material" }).click()
  await expect(page).toHaveURL(new RegExp(`/biblioteca/materiales/${material}#idea-${visible}$`))
  await expect.poll(aperturas).toBe(1)

  await page.goBack()
  await expect(page).toHaveURL(/\/biblioteca\/buscar\?q=OMS$/)
  await expect(page.getByLabel("¿Qué buscas?")).toHaveValue("OMS")
  await expect(page.getByRole("link", { name: VISIBLE })).toBeVisible()

  await page.getByRole("link", { name: VISIBLE }).click()
  await expect(page).toHaveURL(new RegExp(`/biblioteca/afirmaciones/${visible}$`))
  await expect(page.getByText(VISIBLE).first()).toBeVisible()
  await expect.poll(aperturas).toBe(2)
})

test("an example searches on a tap", async ({ page }) => {
  await page.goto("/biblioteca/buscar")
  await page.waitForLoadState("networkidle")
  await page.getByRole("button", { name: "OMS salud mental" }).click()
  await expect(page).toHaveURL(/\/biblioteca\/buscar\?q=OMS%20salud%20mental$/)
  await expect(page.getByLabel("¿Qué buscas?")).toHaveValue("OMS salud mental")
  await expect(page.getByRole("link", { name: VISIBLE })).toBeVisible()
  await expect(page.getByText("Prueba con:")).toHaveCount(0)
})

test("a topic's name finds its claims and the topic; a filter narrows; a hidden claim shows only when she asks", async ({
  page,
}) => {
  await page.goto("/biblioteca/buscar?q=soledad")
  await expect(page.getByRole("link", { name: VISIBLE })).toBeVisible()
  await expect(page.getByRole("link", { name: DATO })).toBeVisible()
  await expect(page.getByText("Temas:")).toBeVisible()
  await expect(page.getByRole("link", { name: TEMA, exact: true })).toBeVisible()
  await expect(page.getByRole("link", { name: OCULTA })).toHaveCount(0)

  await page.getByText("Filtros", { exact: true }).click()
  await page.locator("#filtro-tipo").selectOption("dato")
  await page.getByRole("button", { name: "Buscar", exact: true }).click()
  await expect(page.getByRole("link", { name: VISIBLE })).toHaveCount(0)
  await expect(page.getByRole("link", { name: DATO })).toBeVisible()

  await page.locator("#filtro-tipo").selectOption("")
  await page.getByRole("switch", { name: "Ver ocultas" }).click()
  await page.getByRole("button", { name: "Buscar", exact: true }).click()
  await expect(page.getByRole("link", { name: OCULTA })).toBeVisible()
  await expect(page.getByRole("link", { name: VISIBLE })).toBeVisible()
  await expect(page.getByText("Oculta", { exact: true })).toBeVisible()
  await capturar(page, "1a-buscar-ocultas-celular", { completa: true })
  expect(await revisarConAxe(page, "buscar con ocultas")).toEqual([])
})

test("says so when nothing is close enough", async ({ page }) => {
  await page.goto("/biblioteca/buscar?q=xilofono")
  await expect(page.getByText("No encontré nada suficientemente parecido. Prueba con otras palabras.")).toBeVisible()
})

test("WAV does not reach the search, and nothing is logged", async ({ browser }) => {
  const contexto = await browser.newContext()
  await entrarComo(contexto, CORREO_DEL_MANTENEDOR)
  const page = await contexto.newPage()
  await page.goto("/biblioteca/buscar?q=OMS")
  await expect(page.getByRole("heading", { name: "Esta app es solo para Coni." })).toBeVisible()
  await expect(page.getByLabel("¿Qué buscas?")).toHaveCount(0)
  await expect(page.getByText(VISIBLE)).toHaveCount(0)
  expect(await laUltimaBusqueda()).toBeNull()
  await contexto.close()
})

test("the slider is saved, runs the same phrase again and survives a reload; words only has no connections", async ({
  page,
}) => {
  await page.goto("/biblioteca/buscar?q=soledad")
  await expect(page.getByRole("link", { name: VISIBLE })).toBeVisible()
  await expect(page.getByRole("heading", { level: 2, name: "Conexiones nuevas" })).toBeVisible()
  await expect(page.getByText("Las conexiones nuevas necesitan el buscador por significado.")).toBeVisible()
  const perilla = page.getByRole("slider", { name: "Cerca ↔ Explorar" })
  await expect(perilla).toHaveAttribute("aria-valuetext", "paso 3 de 5")
  await expect.poll(perillasDeLasBusquedas).toEqual([0.5])

  await perilla.focus()
  await page.keyboard.press("ArrowRight")
  await expect(perilla).toHaveAttribute("aria-valuetext", "paso 4 de 5")
  await expect.poll(perillaGuardada).toBe(0.75)
  await expect.poll(perillasDeLasBusquedas).toEqual([0.5, 0.75])
  await expect(page.getByRole("link", { name: VISIBLE })).toBeVisible()
  await capturar(page, "1b-buscar-perilla-celular", { completa: true })
  expect(await revisarConAxe(page, "buscar con la perilla")).toEqual([])

  await page.reload()
  await expect(page.getByRole("slider", { name: "Cerca ↔ Explorar" })).toHaveAttribute("aria-valuetext", "paso 4 de 5")
})
