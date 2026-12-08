import { expect, type Locator, type Page, test } from "@playwright/test"
import { bloquearRedExterna, desplazamientoAcumulado, revisarConAxe } from "./ayudas"
import { cajaDe, sobraDeAncho } from "./medidas-de-escritorio"
import {
  escribirOpcionesComoLaTarea,
  limpiarEscenaDelTaller,
  sembrarEscenaDelTaller,
  sembrarEscenaDeSugerencias,
} from "./taller-escena"

// Change 21a on a computer: the three Taller screens use the width (memory «Escritorio usa el ancho»), measured with
// getBoundingClientRect at the widths where the layout changes (md 768, lg 1024, xl 1280).

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
})

test.afterEach(limpiarEscenaDelTaller)

/** The width main gives its content: the window less the column's side padding, up to the Biblioteca's 76rem. */
async function anchoUtil(page: Page): Promise<number> {
  return page.locator("main").evaluate((nodo) => {
    const estilo = getComputedStyle(nodo)
    return (
      nodo.getBoundingClientRect().width -
      Number.parseFloat(estilo.paddingLeft) -
      Number.parseFloat(estilo.paddingRight)
    )
  })
}

/** How many columns a set of boxes sits in: their distinct left edges. */
async function columnas(elementos: Locator): Promise<number> {
  const izquierdas = await Promise.all((await elementos.all()).map(async (e) => Math.round((await cajaDe(e)).left)))
  return new Set(izquierdas).size
}

async function noSeDesborda(page: Page, pantalla: string): Promise<void> {
  expect(await sobraDeAncho(page), `${pantalla}: se desborda hacia el lado`).toBeLessThanOrEqual(0)
}

for (const ancho of [768, 1024, 1280]) {
  test(`the Taller uses the width at ${ancho} px and passes axe`, async ({ page }) => {
    const { impostor, tdah, afirmaciones } = await sembrarEscenaDelTaller()
    await page.setViewportSize({ width: ancho, height: 900 })
    // Not the phone's 560 px column: the Biblioteca widens to the window (76rem at most).
    const util = Math.min(ancho, 76 * 17) - 2 * 20

    // Temas in «Combinar» mode: the boxes in two columns beside the side panel.
    await page.goto("/biblioteca/temas?combinar=1")
    const casillas = page.getByRole("list", { name: "Temas para combinar" }).getByRole("listitem")
    await expect(casillas.filter({ hasText: "Síndrome del impostor" })).toBeVisible()
    expect(await anchoUtil(page)).toBeGreaterThanOrEqual(util - 1)
    expect(await columnas(casillas)).toBe(2)
    const lista = await cajaDe(page.getByRole("list", { name: "Temas para combinar" }))
    const panel = await cajaDe(page.getByRole("complementary", { name: "Tema elegido" }))
    expect(panel.left, "el panel va al lado de las casillas").toBeGreaterThanOrEqual(lista.right)
    await noSeDesborda(page, "temas en modo combinar")
    expect(await revisarConAxe(page, `temas en modo combinar a ${ancho}`)).toEqual([])

    // The Taller's entry: what they share beside the picker, the pair across the content's width.
    await page.goto(`/biblioteca/taller?temas=${impostor},${tdah}`)
    const elegir = await cajaDe(page.getByRole("region", { name: "Elige dos o tres temas" }))
    const comparten = await cajaDe(page.getByRole("region", { name: "Qué comparten" }))
    expect(comparten.left, "qué comparten va al lado del selector").toBeGreaterThanOrEqual(elegir.right)
    expect(Math.abs(comparten.top - elegir.top)).toBeLessThanOrEqual(1)
    expect(comparten.right - elegir.left).toBeGreaterThanOrEqual(util - 1)
    await noSeDesborda(page, "entrada del taller")
    expect(await revisarConAxe(page, `entrada del taller a ${ancho}`)).toEqual([])

    // The sixth Biblioteca section still fits.
    const pestanas = await cajaDe(page.getByRole("navigation", { name: "Secciones de la Biblioteca" }))
    expect(pestanas.right).toBeLessThanOrEqual(ancho)

    // The combination: the options in two columns from md, three from xl, across the content's width.
    await page.getByRole("button", { name: /^Combinar, cuesta / }).click()
    await expect(page.getByText("Escribiendo opciones…")).toBeVisible()
    await escribirOpcionesComoLaTarea(afirmaciones)
    await expect(page.getByRole("heading", { name: /^Opción \d/ })).toHaveCount(5, { timeout: 15_000 })
    const tarjetas = page.getByRole("article")
    expect(await columnas(tarjetas)).toBe(ancho >= 1280 ? 3 : 2)
    const primera = await cajaDe(tarjetas.first())
    const ultimaDeLaFila = await cajaDe(tarjetas.nth(ancho >= 1280 ? 2 : 1))
    expect(ultimaDeLaFila.right - primera.left).toBeGreaterThanOrEqual(util - 1)
    await noSeDesborda(page, "combinación")
    expect(await revisarConAxe(page, `combinación a ${ancho}`)).toEqual([])
  })
}

for (const ancho of [768, 1024, 1280]) {
  test(`the Taller's suggestions use the width at ${ancho} px and pass axe`, async ({ page }) => {
    await sembrarEscenaDeSugerencias()
    await page.setViewportSize({ width: ancho, height: 900 })
    const util = Math.min(ancho, 76 * 17) - 2 * 20

    await page.goto("/biblioteca/taller")
    // Read with the page, not streamed in after it: the picker below does not move once the screen is there.
    const tarjetas = page.getByRole("region", { name: "Combinaciones que podrían interesarte" }).getByRole("article")
    await expect(tarjetas).toHaveCount(4)
    expect(await desplazamientoAcumulado(page)).toBeLessThan(0.01)
    expect(await anchoUtil(page)).toBeGreaterThanOrEqual(util - 1)
    // Two columns from md, four from xl.
    const porFila = ancho >= 1280 ? 4 : 2
    expect(await columnas(tarjetas)).toBe(porFila)
    const primera = await cajaDe(tarjetas.first())
    const ultimaDeLaFila = await cajaDe(tarjetas.nth(porFila - 1))
    expect(ultimaDeLaFila.right - primera.left).toBeGreaterThanOrEqual(util - 1)
    await noSeDesborda(page, "sugerencias del taller")
    expect(await revisarConAxe(page, `sugerencias del taller a ${ancho}`)).toEqual([])
  })
}
