import { expect, test } from "@playwright/test"
import { pool } from "../integration/db"
import { sembrarIdea, vaciarPiezasEIdeas } from "../integration/siembra"
import { bloquearRedExterna, capturar, limpiarPresupuesto, revisarConAxe } from "./ayudas"

test.beforeEach(async ({ page }) => {
  await bloquearRedExterna(page)
  await vaciarPiezasEIdeas()
  await limpiarPresupuesto()
  await pool.query(
    "insert into public.gastos (proveedor, paso, mes, estimado_usd, real_usd, estado, clave) values ('heygen', 'e2e', date_trunc('month', now() at time zone 'America/Santiago')::date, 34, 34, 'confirmado', 'e2e-gasto-indicador')",
  )
})
test.afterAll(limpiarPresupuesto)

test("on a computer the line sits at the top of the content, above the page, once on Inicio", async ({ page }) => {
  await page.goto("/ideas")
  const linea = page.locator("main").getByRole("link", { name: /^Gasto del mes: Va en el 85%/ })
  await expect(linea).toBeVisible()
  const titulo = await page.getByRole("heading", { level: 1 }).boundingBox()
  const caja = await linea.boundingBox()
  expect(caja && titulo && caja.y).toBeLessThan(titulo?.y ?? 0)
  expect(await revisarConAxe(page, "ideas en escritorio al 85%")).toEqual([])
  await page.goto("/")
  await expect(page.getByRole("link", { name: /^Gasto del mes:/ })).toHaveCount(1)
})

for (const ancho of [768, 1024, 1280]) {
  test(`the line and a priced button read on one line at ${ancho} px`, async ({ page }) => {
    await sembrarIdea({ pilar: "practica-clinica", gancho: "Uno de prueba.", numero: 1 })
    await page.setViewportSize({ width: ancho, height: 900 })
    await page.goto("/")
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
    const linea = page.getByRole("link", { name: /^Gasto del mes:/ })
    await expect(linea).toBeVisible()
    // One line: the text of the link is as tall as one line of its type.
    const lineas = await linea.evaluate((el) => {
      const texto = el.querySelector("span")
      if (!texto) return 0
      return Math.round(texto.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(texto).lineHeight))
    })
    expect(lineas).toBe(1)
    await capturar(page, `gasto-inicio-${ancho}`)
    await page.goto("/ideas")
    await page.getByRole("radio", { name: "Carrusel de LinkedIn" }).check()
    const boton = page.getByRole("button", { name: "Hacer el carrusel, cuesta cerca de US$ 0,50", exact: true })
    await expect(boton).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(ancho)
    await capturar(page, `gasto-ideas-${ancho}`)
  })
}
