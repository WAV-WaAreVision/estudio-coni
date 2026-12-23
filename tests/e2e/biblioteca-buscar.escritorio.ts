import { expect, test } from "@playwright/test"
import { bloquearRedExterna, capturar, revisarConAxe } from "./ayudas"
import { DATO, sembrarBuscar, VISIBLE, vaciarBuscar } from "./buscar-escena"
import { cajaDe, ladoALado, sobraDeAncho } from "./medidas-de-escritorio"

// Runs only in the `escritorio` project. The desktop rule: measured at 768, 1024 and 1280.
const ANCHOS = [768, 1024, 1280] as const

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  await sembrarBuscar()
})

test.afterEach(() => vaciarBuscar())

test("the eight tabs fit; from 1024 the form sits beside the results, from 1280 the results take two columns; nothing scrolls sideways", async ({
  page,
}) => {
  const hallazgos: string[] = []
  for (const ancho of ANCHOS) {
    await page.setViewportSize({ width: ancho, height: 900 })
    await page.goto("/biblioteca/buscar?q=soledad")
    await expect(page.getByRole("link", { name: VISIBLE })).toBeVisible()
    await expect(page.getByRole("link", { name: DATO })).toBeVisible()
    const pestanas = page.getByRole("navigation", { name: "Secciones de la Biblioteca" }).filter({ visible: true })
    await expect(pestanas.getByRole("link", { name: "Buscar" })).toHaveAttribute("aria-current", "page")
    const ganchos = pestanas.getByRole("link", { name: "Ganchos" })
    if (ancho >= 1024) {
      for (const nombre of ["Materiales", "Ganchos"]) {
        await expect(pestanas.getByRole("link", { name: nombre }), `${nombre} a ${ancho}`).toBeInViewport({ ratio: 1 })
      }
    } else {
      // At 768 the eight tabs do not fit one row: they slide inside their track (Pestanas `compacta`), which never
      // pushes the page sideways. The last one is reached by sliding the track.
      await ganchos.scrollIntoViewIfNeeded()
      await expect(ganchos, `Ganchos a ${ancho} tras deslizar`).toBeInViewport({ ratio: 1 })
      await pestanas.getByRole("link", { name: "Materiales" }).scrollIntoViewIfNeeded()
    }
    expect(await sobraDeAncho(page)).toBe(0)

    const formulario = await cajaDe(page.getByRole("search", { name: "Buscar en tu biblioteca" }))
    const resultados = await cajaDe(page.getByRole("region", { name: "Lo más cercano" }))
    if (ancho >= 1024) {
      // The words-only notice sits above the results in the same column: the column is what lines up with the form.
      const columna = await cajaDe(page.getByRole("region", { name: "Lo más cercano" }).locator(".."))
      ladoALado(formulario, columna, `formulario y resultados a ${ancho}`)
    } else {
      expect(resultados.top, `resultados bajo el formulario a ${ancho}`).toBeGreaterThanOrEqual(formulario.bottom)
    }
    // Nothing of the results is cut by the window's right edge.
    expect(resultados.right, `resultados a ${ancho}`).toBeLessThanOrEqual(ancho)

    const primera = await cajaDe(page.getByRole("article").filter({ hasText: VISIBLE }))
    const segunda = await cajaDe(page.getByRole("article").filter({ hasText: DATO }))
    if (ancho >= 1280) {
      // Two columns: the cards share a row.
      expect(Math.abs(primera.top - segunda.top), `tarjetas en una fila a ${ancho}`).toBeLessThanOrEqual(1)
      expect(primera.left === segunda.left, `dos columnas a ${ancho}`).toBe(false)
    } else {
      expect(primera.left, `una columna a ${ancho}`).toBe(segunda.left)
    }

    await capturar(page, `buscar-${ancho}`)
    hallazgos.push(...(await revisarConAxe(page, `buscar a ${ancho}`)))
  }
  expect(hallazgos).toEqual([])
})

test("the slider and «Conexiones nuevas» sit in the results column at 768, 1024 and 1280; nothing scrolls sideways", async ({
  page,
}) => {
  const hallazgos: string[] = []
  for (const ancho of ANCHOS) {
    await page.setViewportSize({ width: ancho, height: 900 })
    await page.goto("/biblioteca/buscar?q=soledad")
    await expect(page.getByRole("link", { name: VISIBLE })).toBeVisible()
    await expect(page.getByText("Las conexiones nuevas necesitan el buscador por significado.")).toBeVisible()

    const cercanos = page.getByRole("region", { name: "Lo más cercano" })
    const columna = await cajaDe(cercanos.locator(".."))
    const bloqueCercano = await cajaDe(cercanos)
    const perilla = await cajaDe(page.getByRole("slider", { name: "Cerca ↔ Explorar" }))
    const conexiones = await cajaDe(page.getByRole("region", { name: "Conexiones nuevas" }))

    // The slider opens the results column, above «Lo más cercano»; the new block follows it, same width.
    expect(perilla.top, `perilla arriba a ${ancho}`).toBeGreaterThanOrEqual(columna.top - 1)
    expect(perilla.bottom, `perilla antes de los resultados a ${ancho}`).toBeLessThanOrEqual(bloqueCercano.top)
    expect(perilla.left, `perilla en la columna a ${ancho}`).toBeGreaterThanOrEqual(columna.left - 1)
    expect(conexiones.top, `conexiones bajo lo más cercano a ${ancho}`).toBeGreaterThanOrEqual(bloqueCercano.bottom)
    expect(Math.abs(conexiones.left - bloqueCercano.left), `conexiones alineadas a ${ancho}`).toBeLessThanOrEqual(1)
    expect(conexiones.right, `conexiones a ${ancho}`).toBeLessThanOrEqual(ancho)
    expect(await sobraDeAncho(page)).toBe(0)

    await capturar(page, `1b-buscar-escritorio-${ancho}`, { completa: true })
    hallazgos.push(...(await revisarConAxe(page, `buscar 1-B a ${ancho}`)))
  }
  expect(hallazgos).toEqual([])
})
