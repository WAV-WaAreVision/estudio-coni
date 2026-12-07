import { randomUUID } from "node:crypto"
import { expect, type Page, test } from "@playwright/test"
import { pool } from "../integration/db"
import { vaciarPiezasEIdeas } from "../integration/siembra"
import { alerta, bloquearRedExterna, capturar, configurarServicios, revisarConAxe } from "./ayudas"
import { sembrarEscena } from "./escena"
import { cajaDe, controlesBajos, rem, sobraDeAncho } from "./medidas-de-escritorio"

// Runs only in the `escritorio` project; each describe sets its width.
const CAPTURAR = process.env.CAPTURAS_DE_28A === "1"

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  await configurarServicios()
})

test.afterAll(async () => {
  await pool.query("grant select on public.consultas to authenticated")
  await vaciarPiezasEIdeas()
})

/** What every new page must keep at every width. */
async function revisarPagina(page: Page, nombre: string, ancho: number): Promise<void> {
  await page.evaluate(() => document.fonts.ready)
  expect(await sobraDeAncho(page), `${nombre} a ${ancho}`).toBeLessThanOrEqual(0)
  expect(await controlesBajos(page), `${nombre} a ${ancho}`).toEqual([])
  if (ancho >= 768) expect((await cajaDe(page.locator("main"))).width, `${nombre} a ${ancho}`).toBeLessThanOrEqual(560)
  expect(await revisarConAxe(page, `${nombre} a ${ancho}`)).toEqual([])
  if (CAPTURAR) await capturar(page, `28a-${nombre}-${ancho}`, { completa: true })
}

for (const ancho of [375, 768, 1024, 1280]) {
  test.describe(`at ${ancho} px`, () => {
    test.use({ viewport: { width: ancho, height: 900 } })

    test(`the app's not-found page fits ${ancho} px`, async ({ page }) => {
      await page.goto(`/guion/${randomUUID()}`)
      await expect(page.getByRole("heading", { level: 1, name: "No encontré esta página." })).toBeVisible()
      const boton = await cajaDe(page.getByRole("link", { name: "Ir a Inicio" }))
      const titulo = await cajaDe(page.getByRole("heading", { level: 1 }))
      expect(Math.abs(boton.left - titulo.left), "aligned left").toBeLessThanOrEqual(1)
      if (ancho >= 768) expect(boton.width, "label width from md").toBeLessThanOrEqual(22 * (await rem(page)))
      await revisarPagina(page, "no-encontrada", ancho)
    })

    test(`the root not-found page fits ${ancho} px`, async ({ page }) => {
      await page.goto("/esta-direccion-no-existe")
      await expect(page.getByRole("heading", { level: 1, name: "No encontré esta página." })).toBeVisible()
      await revisarPagina(page, "raiz-no-encontrada", ancho)
    })

    test(`the error page fits ${ancho} px`, async ({ page }) => {
      await pool.query("revoke select on public.consultas from authenticated")
      try {
        await page.goto("/metricas")
        await expect(alerta(page, "No pude cargar esta pantalla.")).toBeVisible()
        await revisarPagina(page, "error", ancho)
      } finally {
        await pool.query("grant select on public.consultas to authenticated")
      }
    })

    test(`the idea card's actions at ${ancho} px`, async ({ page }) => {
      await sembrarEscena()
      await page.goto("/ideas")
      await expect(page.getByRole("button", { name: "Usar esta" })).toBeVisible()
      await page.evaluate(() => window.scrollTo(0, 0))
      const par = page.locator("[data-barra-flotante]")
      await expect(par).toHaveCSS("position", ancho >= 768 ? "static" : "sticky")
      if (ancho < 768) {
        const nav = await cajaDe(page.getByRole("navigation", { name: "Secciones" }))
        expect((await cajaDe(par)).bottom, "above the nav").toBeLessThanOrEqual(nav.top)
      }
      expect(await sobraDeAncho(page)).toBeLessThanOrEqual(0)
      expect(await revisarConAxe(page, `carta de idea a ${ancho}`)).toEqual([])
      if (CAPTURAR) await capturar(page, `28a-carta-de-idea-${ancho}`)
    })
  })
}
