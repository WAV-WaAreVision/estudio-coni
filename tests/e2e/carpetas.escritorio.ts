import { expect, test } from "@playwright/test"
import { bloquearRedExterna, limpiarPresupuesto, revisarConAxe } from "./ayudas"
import { AUTORA, OTRO_TEMA, sembrarBiblioteca, TEMA_PRINCIPAL } from "./biblioteca-escena"
import { capturar, sembrarCarpeta } from "./carpeta-escena"
import { cajaDe, controlesBajos, sobraDeAncho } from "./medidas-de-escritorio"

// Runs only in the `escritorio` project.
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  await limpiarPresupuesto()
  await sembrarBiblioteca()
})

test("a folder uses the width of a computer, with its state and buttons beside the materials", async ({ page }) => {
  const lote = await sembrarCarpeta({
    materiales: [
      { titulo: "Charla sobre apego adulto y sus señales", estado: "listo", temas: [TEMA_PRINCIPAL, OTRO_TEMA] },
      { titulo: "Escaneo borroso", estado: "fallido", motivo: "El archivo no tiene texto que pueda leer." },
      ...Array.from({ length: 20 }, (_, n) => ({ titulo: `Lectura ${n + 1}`, estado: "listo" as const })),
    ],
    gastado: 0.41,
    repetidos: 3,
    estado: "terminado",
  })
  await sembrarCarpeta({ materiales: [{ titulo: "Guía", estado: "procesando" }] })
  for (const ancho of [768, 1024, 1280]) {
    await page.setViewportSize({ width: ancho, height: 900 })
    await page.goto("/biblioteca/carpetas")
    await expect(page.getByRole("link", { name: new RegExp(`Carpeta de ${AUTORA}`) })).toHaveCount(2)
    expect(await sobraDeAncho(page)).toBeLessThanOrEqual(0)
    await capturar(page, `carpetas-${ancho}`)

    await page.goto(`/biblioteca/carpetas/${lote}`)
    const lista = await cajaDe(page.getByRole("region", { name: "Lo que dejó" }))
    const costado = await cajaDe(page.getByRole("complementary", { name: "Cómo va" }))
    expect(costado.left).toBeGreaterThanOrEqual(lista.right)
    expect(costado.right - lista.left).toBeGreaterThan(ancho * 0.85)
    expect(await sobraDeAncho(page)).toBeLessThanOrEqual(0)
    await capturar(page, `carpeta-seguir-${ancho}`)
    // Down the list, what she can do stays in view.
    await page.getByRole("link", { name: "Lectura 20" }).scrollIntoViewIfNeeded()
    await expect(page.getByRole("button", { name: "Reintentar los que fallaron" })).toBeInViewport({ ratio: 1 })
    expect(await controlesBajos(page)).toEqual([])
  }
  await page.evaluate(() => window.scrollTo(0, 0))
  expect(await revisarConAxe(page, "una carpeta en el computador")).toEqual([])

  await page.goto("/biblioteca")
  await expect(page.getByRole("link", { name: "Ver cómo va" })).toBeVisible()
  await capturar(page, "biblioteca-con-carpeta-1280")
})
