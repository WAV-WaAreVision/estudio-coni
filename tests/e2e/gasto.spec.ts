import { expect, type Page, test } from "@playwright/test"
import { pool } from "../integration/db"
import { sembrarIdea, vaciarPiezasEIdeas } from "../integration/siembra"
import {
  abrirDesplegable,
  bloquearRedExterna,
  capturar,
  limpiarPresupuesto,
  revisarConAxe,
  tocarHastaLlegar,
} from "./ayudas"

async function gastado(usd: number) {
  await pool.query(
    "insert into public.gastos (proveedor, paso, mes, estimado_usd, real_usd, estado, clave) values ('heygen', 'e2e', date_trunc('month', now() at time zone 'America/Santiago')::date, $1, $1, 'confirmado', 'e2e-gasto-indicador')",
    [usd],
  )
}

const indicador = (page: Page) => page.getByRole("link", { name: /^Gasto del mes:/ })

test.beforeEach(async ({ page }) => {
  await bloquearRedExterna(page)
  await vaciarPiezasEIdeas()
  await limpiarPresupuesto()
})
test.afterAll(limpiarPresupuesto)

test("Inicio always says the month and opens the panel", async ({ page }) => {
  await gastado(12.8)
  await page.goto("/")
  await expect(indicador(page)).toHaveAccessibleName("Gasto del mes: US$ 12 de 40")
  await indicador(page).click()
  await expect(page).toHaveURL(/\/ajustes\/presupuesto$/)
  await expect(page.getByRole("heading", { name: "Presupuesto", level: 1 })).toBeVisible()
})

test("Ideas says nothing under 80%", async ({ page }) => {
  await gastado(20)
  await page.goto("/ideas")
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  await expect(indicador(page)).toHaveCount(0)
})

test("from 80% Ideas says it with its words, and Inicio and the panel show it once or not at all", async ({ page }) => {
  await gastado(34)
  await page.goto("/ideas")
  await expect(indicador(page)).toHaveAccessibleName("Gasto del mes: Va en el 85% · US$ 34 de 40")
  expect(await revisarConAxe(page, "ideas al 85%")).toEqual([])
  await capturar(page, "gasto-ideas-85")
  await page.goto("/")
  await expect(indicador(page)).toHaveCount(1)
  expect(await revisarConAxe(page, "inicio al 85%")).toEqual([])
  await capturar(page, "gasto-inicio-85")
  await page.goto("/ajustes/presupuesto")
  await expect(page.getByText("Llevas US$ 34,00 de tu tope de US$ 40,00 este mes")).toBeVisible()
  await expect(indicador(page)).toHaveCount(0)
})

test("a spend made after the first load shows on the next screen she taps to, without a reload", async ({ page }) => {
  await sembrarIdea({ pilar: "practica-clinica", gancho: "Uno de prueba.", numero: 1 })
  await page.goto("/")
  await expect(indicador(page)).toHaveAccessibleName("Gasto del mes: US$ 0 de 40")
  // A full load would clear this mark: it proves the move to Ideas is a client navigation.
  await page.evaluate(() => {
    document.documentElement.dataset.sinRecarga = "1"
  })
  await gastado(34)
  await abrirDesplegable(page, "Elegir ideas de la semana")
  await tocarHastaLlegar(page, page.getByRole("link", { name: "Ver todas las ideas" }), /\/ideas$/)
  await expect(indicador(page)).toHaveAccessibleName("Gasto del mes: Va en el 85% · US$ 34 de 40")
  expect(await page.evaluate(() => document.documentElement.dataset.sinRecarga)).toBe("1")
})

test("at the hard limit every screen says the limit text", async ({ page }) => {
  await gastado(79)
  await page.goto("/ideas")
  await expect(indicador(page)).toHaveAccessibleName(
    "Gasto del mes: Llegaste a tu límite de este mes. Reactívalo en Ajustes.",
  )
})

test("a priced button is named in one string, with no space before the comma", async ({ page }) => {
  await sembrarIdea({ pilar: "practica-clinica", gancho: "Uno de prueba.", numero: 1 })
  await sembrarIdea({ pilar: "practica-clinica", gancho: "Dos de prueba.", numero: 2 })
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto("/ideas")
  await page.getByRole("radio", { name: "Carrusel de LinkedIn" }).check()
  await expect(
    page.getByRole("button", { name: "Hacer el carrusel, cuesta cerca de US$ 0,50", exact: true }),
  ).toBeVisible()
  await capturar(page, "gasto-carrusel-375")
  await page.getByRole("button", { name: "Elegir varias" }).click()
  await page.getByRole("checkbox", { name: "Uno de prueba." }).check()
  await page.getByRole("checkbox", { name: "Dos de prueba." }).check()
  await expect(
    page.getByRole("button", { name: "Hacer los guiones (2), cuesta cerca de US$ 1,00", exact: true }),
  ).toBeVisible()
})

test("a spending button shows its price, and five scripts still fit a 375 px phone", async ({ page }) => {
  const ganchos = ["Uno de prueba.", "Dos de prueba.", "Tres de prueba.", "Cuatro de prueba.", "Cinco de prueba."]
  for (const [i, gancho] of ganchos.entries()) await sembrarIdea({ pilar: "practica-clinica", gancho, numero: i + 1 })
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto("/ideas")
  await capturar(page, "gasto-ideas-375")
  await page.getByRole("button", { name: "Elegir varias" }).click()
  await page.getByRole("checkbox", { name: ganchos[0] }).check()
  await expect(page.getByRole("button", { name: /Hacer los guiones \(1\).*cerca de US\$ 0,50/ })).toBeVisible()
  for (const gancho of ganchos.slice(1)) await page.getByRole("checkbox", { name: gancho }).check()
  const boton = page.getByRole("button", { name: /Hacer los guiones \(5\).*cerca de US\$ 2,50/ })
  await expect(boton).toBeVisible()
  const caja = await boton.boundingBox()
  expect(caja && caja.x + caja.width).toBeLessThanOrEqual(375)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  await capturar(page, "gasto-boton-375")
})
