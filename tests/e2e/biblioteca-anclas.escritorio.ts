import { expect, test } from "@playwright/test"
import { bloquearRedExterna, capturar, revisarConAxe } from "./ayudas"
import { cajaDe, sobraDeAncho } from "./medidas-de-escritorio"
import { anclado, FIRME, SE_APAGA, sembrarSeApaga, vaciarSeApaga } from "./se-apaga-escena"

// Runs only in the `escritorio` project. The desktop rule: measured at 768, 1024 and 1280.
const ANCHOS = [768, 1024, 1280] as const
const SE_ESTA_APAGANDO = "Se está apagando: lo calificaste hace 4 meses"
let seApaga: string

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  ;({ seApaga } = await sembrarSeApaga())
})

test.afterEach(() => vaciarSeApaga())

test("the panel says a topic is fading at every width, anchors and releases it with her focus kept; the row's mark follows", async ({
  page,
}) => {
  const hallazgos: string[] = []
  for (const ancho of ANCHOS) {
    await page.setViewportSize({ width: ancho, height: 900 })
    await page.goto(`/biblioteca/temas?red=linkedin&t=${seApaga}`)
    const panel = page.getByRole("region", { name: SE_APAGA })
    const tabla = page.getByRole("table", { name: "Temas" })
    await expect(panel.getByText(SE_ESTA_APAGANDO)).toBeVisible()
    const boton = panel.getByRole("button", { name: "Anclar en LinkedIn" })
    await expect(boton).toBeVisible()
    const caja = await cajaDe(panel)
    const cajaDelBoton = await cajaDe(boton)
    expect(cajaDelBoton.left).toBeGreaterThanOrEqual(caja.left)
    expect(cajaDelBoton.right).toBeLessThanOrEqual(caja.right)
    await expect(
      tabla.getByRole("row", { name: new RegExp(SE_APAGA) }).getByText("Se apaga", { exact: true }),
    ).toBeVisible()
    await expect(
      tabla.getByRole("row", { name: new RegExp(FIRME) }).getByText("Anclado", { exact: true }),
    ).toBeVisible()
    expect(await sobraDeAncho(page)).toBe(0)
    await capturar(page, `3c-panel-${ancho}`)
    hallazgos.push(...(await revisarConAxe(page, `temas con un tema que se apaga a ${ancho}`)))
  }
  expect(hallazgos).toEqual([])
  await page.waitForLoadState("networkidle")

  // At 1280: one button whose word follows the anchor, so her focus stays on it both ways.
  const panel = page.getByRole("region", { name: SE_APAGA })
  const fila = page.getByRole("table", { name: "Temas" }).getByRole("row", { name: new RegExp(SE_APAGA) })
  await panel.getByRole("button", { name: "Anclar en LinkedIn" }).click()
  await expect.poll(() => anclado(seApaga)).toBe(true)
  const soltar = panel.getByRole("button", { name: "Soltar en LinkedIn" })
  await expect(soltar).toBeFocused()
  await expect(panel.getByText("Anclado", { exact: true })).toBeVisible()
  await expect(fila.getByText("Anclado", { exact: true })).toBeVisible()
  await expect(fila.getByText("Se apaga", { exact: true })).toHaveCount(0)
  await expect(panel.getByText(/Se está apagando/)).toHaveCount(0)
  await capturar(page, "3c-panel-anclado-1280")
  expect(await revisarConAxe(page, "temas con el tema anclado")).toEqual([])

  await soltar.click()
  await expect.poll(() => anclado(seApaga)).toBe(false)
  const anclar = panel.getByRole("button", { name: "Anclar en LinkedIn" })
  await expect(anclar).toBeFocused()
  await expect(panel.getByText(SE_ESTA_APAGANDO)).toBeVisible()
  await expect(fila.getByText("Se apaga", { exact: true })).toBeVisible()
})

test("a topic's page anchors and releases from «Tu interés» at every width, in the panel column", async ({ page }) => {
  const hallazgos: string[] = []
  for (const ancho of ANCHOS) {
    await page.setViewportSize({ width: ancho, height: 900 })
    await page.goto(`/biblioteca/temas/${seApaga}`)
    const seccion = page.getByRole("region", { name: "Tu interés" })
    await expect(seccion.getByText(SE_ESTA_APAGANDO)).toBeVisible()
    const boton = seccion.getByRole("button", { name: "Anclar en LinkedIn" })
    await expect(boton).toBeVisible()
    // Only the network she rated has the control.
    await expect(seccion.getByRole("button", { name: "Anclar en Instagram" })).toHaveCount(0)
    const panel = await cajaDe(page.getByTestId("pagina-panel"))
    const cajaDelBoton = await cajaDe(boton)
    expect(cajaDelBoton.left).toBeGreaterThanOrEqual(panel.left)
    expect(cajaDelBoton.right).toBeLessThanOrEqual(panel.right)
    expect(await sobraDeAncho(page)).toBe(0)
    await capturar(page, `3c-pagina-del-tema-${ancho}`)
    hallazgos.push(...(await revisarConAxe(page, `página de un tema que se apaga a ${ancho}`)))
  }
  expect(hallazgos).toEqual([])
  await page.waitForLoadState("networkidle")

  const seccion = page.getByRole("region", { name: "Tu interés" })
  await seccion.getByRole("button", { name: "Anclar en LinkedIn" }).click()
  await expect.poll(() => anclado(seApaga)).toBe(true)
  await expect(seccion.getByRole("button", { name: "Soltar en LinkedIn" })).toBeFocused()
  await expect(seccion.getByText(/Se está apagando/)).toHaveCount(0)

  await seccion.getByRole("button", { name: "Soltar en LinkedIn" }).click()
  await expect.poll(() => anclado(seApaga)).toBe(false)
  await expect(seccion.getByRole("button", { name: "Anclar en LinkedIn" })).toBeFocused()
  await expect(seccion.getByText(SE_ESTA_APAGANDO)).toBeVisible()
})
