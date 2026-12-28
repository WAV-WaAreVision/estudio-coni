import { expect, test } from "@playwright/test"
import { bloquearRedExterna, revisarConAxe } from "./ayudas"
import { sembrarBiblioteca } from "./biblioteca-escena"
import { capturar, carpetaCon, elegirCarpeta, responder } from "./carpeta-escena"

// Runs only in the `escritorio` project: a computer, 1280 x 900.
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  await sembrarBiblioteca()
})

const CARPETA = () =>
  carpetaCon({
    ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`Charla sobre apego adulto ${i + 1}.mp4`, null])),
    "Láminas/1.png": null,
    "Láminas/2.png": null,
    "ficha clínica.txt": "Hola",
    ".DS_Store": "x",
  })

for (const ancho of [768, 1024, 1280]) {
  test(`at ${ancho} the folder uses the width, nothing overflows and the button is reachable`, async ({ page }) => {
    await page.setViewportSize({ width: ancho, height: 900 })
    await page.goto("/biblioteca/subir/carpeta")
    await capturar(page, `carpeta-${ancho}-vacia`)
    await elegirCarpeta(page, CARPETA())
    await responder(page)
    const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(sobra).toBeLessThanOrEqual(0)
    const archivos = await page.getByRole("region", { name: "Archivos de la carpeta" }).boundingBox()
    const boton = await page.getByRole("button", { name: "Subir 13 materiales" }).boundingBox()
    if (!archivos || !boton) throw new Error("Falta la lista o el botón")
    expect(boton.x).toBeGreaterThanOrEqual(archivos.x + archivos.width)
    expect(boton.x + boton.width - archivos.x).toBeGreaterThan(ancho * 0.85)
    // Only the answers scroll inside the panel: with the title gone, the declaration and the button are in view.
    await page.evaluate(() => window.scrollTo(0, 150))
    await expect(page.getByRole("button", { name: "Subir 13 materiales" })).toBeInViewport({ ratio: 1 })
    await expect(page.getByRole("checkbox", { name: /^Nada de esta carpeta/ })).toBeInViewport({ ratio: 1 })
    await capturar(page, `carpeta-${ancho}`)
    // Correcting some takes the place of the folder's answers: beside the list, over nothing.
    await page.getByRole("checkbox", { name: "Charla sobre apego adulto 1", exact: true }).check()
    await page.getByRole("checkbox", { name: "Charla sobre apego adulto 2", exact: true }).check()
    const panel = page.getByRole("group", { name: "Cambiar 2 materiales" })
    await expect(panel).toBeInViewport()
    // It opens from its title, wherever she had left the folder's answers.
    await expect(panel.getByText("Cambiar 2 materiales")).toBeInViewport({ ratio: 1 })
    expect((await panel.boundingBox())?.x ?? 0).toBeGreaterThanOrEqual(archivos.x + archivos.width)
    await expect(page.getByRole("radio", { name: "Referente" })).toBeHidden()
    await capturar(page, `carpeta-${ancho}-cambiar`)
    await panel.getByRole("button", { name: "Listo" }).click()
    await expect(page.getByRole("radio", { name: "Referente" })).toBeChecked()
  })
}

test("changes the author's answers of the marked files only, and passes WCAG 2.x AA", async ({ page }) => {
  await page.goto("/biblioteca/subir/carpeta")
  await elegirCarpeta(page, carpetaCon({ "a.mp4": null, "b.mp4": null }))
  await responder(page)
  await page.getByRole("checkbox", { name: "a", exact: true }).check()
  await page.getByRole("checkbox", { name: "Tiene láminas o texto importante en pantalla" }).check()
  await expect(page.getByText(/con lectura de pantalla/)).toHaveCount(1)
  // Whatever the clicks left under the fixed bar is not what is being checked.
  await page.evaluate(() => window.scrollTo(0, 0))
  expect(await revisarConAxe(page, "subir una carpeta en el computador")).toEqual([])
})
