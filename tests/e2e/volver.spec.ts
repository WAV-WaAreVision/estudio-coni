import { expect, type Page, test } from "@playwright/test"
import { sembrarPieza, vaciarPiezasEIdeas } from "../integration/siembra"
import { abrirDesplegable, bloquearRedExterna, configurarServicios, simularMedios, tocarHastaLlegar } from "./ayudas"
import { PIEZAS, sembrarCarruselDeEscena, sembrarEscena } from "./escena"

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  await configurarServicios()
  await simularMedios(page)
})

test.afterAll(vaciarPiezasEIdeas)

/** The way back of the screen, never the nav's Inicio tab. */
const volverDe = (page: Page, nombre: "Volver" | "Inicio") =>
  page.locator("main").getByRole("link", { name: nombre, exact: true })

/** Waits until the tab's trail says exactly this for the screen. */
async function rastroEs(page: Page, ruta: string, anterior: string | null): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem("conidolly:rastro")))
    .toBe(JSON.stringify({ ruta, anterior }))
}

test("a piece opened from the calendar goes back to the calendar", async ({ page }) => {
  const { guion } = await sembrarEscena()
  await page.goto("/calendario?vista=agenda")
  await tocarHastaLlegar(
    page,
    page.getByRole("link", { name: new RegExp(PIEZAS.guion.titulo) }).first(),
    new RegExp(`/guion/${guion}$`),
  )
  const volver = volverDe(page, "Volver")
  // With the view she left it in, for a new tab too.
  await expect(volver).toHaveAttribute("href", "/calendario?vista=agenda")
  await volver.click()
  await expect(page).toHaveURL(/\/calendario\?vista=agenda$/)
})

test("the ideas bank opened from Inicio goes back to Inicio", async ({ page }) => {
  await sembrarEscena()
  await page.goto("/")
  await abrirDesplegable(page, "Elegir ideas de la semana")
  await tocarHastaLlegar(page, page.getByRole("link", { name: "Ver todas las ideas" }), /\/ideas$/)
  const volver = volverDe(page, "Volver")
  await expect(volver).toHaveAttribute("href", "/")
  await volver.click()
  await expect(page).toHaveURL((url) => url.pathname === "/")
})

test("a piece opened from a notice in Inicio goes to Inicio, though she navigated inside the app", async ({ page }) => {
  await vaciarPiezasEIdeas()
  const id = await sembrarPieza("guion_por_aprobar")
  await page.goto("/")
  await page
    .getByRole("region", { name: "Avisos" })
    .getByRole("link", { name: /Prueba/ })
    .click()
  await expect(page).toHaveURL(new RegExp(`/guion/${id}\\?desde=aviso$`))
  await rastroEs(page, `/guion/${id}`, "/")
  await expect(volverDe(page, "Inicio")).toHaveAttribute("href", "/")
  await expect(volverDe(page, "Volver")).toHaveCount(0)
  await volverDe(page, "Inicio").click()
  await expect(page).toHaveURL((url) => url.pathname === "/")
})

test("a piece reloaded, or opened directly, goes to Inicio", async ({ page }) => {
  const { guion } = await sembrarEscena()
  await page.goto("/calendario?vista=agenda")
  await tocarHastaLlegar(
    page,
    page.getByRole("link", { name: new RegExp(PIEZAS.guion.titulo) }).first(),
    new RegExp(`/guion/${guion}$`),
  )
  await expect(volverDe(page, "Volver")).toBeVisible()
  await page.reload()
  await rastroEs(page, `/guion/${guion}`, null)
  await expect(volverDe(page, "Inicio")).toHaveAttribute("href", "/")
  await expect(volverDe(page, "Volver")).toHaveCount(0)
})

test("a carousel's notice on /video lands on its screen with the mark, and so does a reel's on /guion", async ({
  page,
}) => {
  const { video } = await sembrarEscena()
  const carrusel = await sembrarCarruselDeEscena("carrusel_por_aprobar")
  await page.goto(`/video/${carrusel}?desde=aviso`)
  await expect(page).toHaveURL(new RegExp(`/guion/${carrusel}\\?desde=aviso$`))
  await expect(page.getByRole("img", { name: /^Lámina 1 de 6/ })).toBeVisible()
  await expect(volverDe(page, "Inicio")).toBeVisible()

  await page.goto(`/guion/${video}?desde=aviso`)
  await expect(page).toHaveURL(new RegExp(`/video/${video}\\?desde=aviso$`))
})

test("a script's notice on /video lands on its script with the mark", async ({ page }) => {
  const { guion } = await sembrarEscena()
  await page.goto(`/video/${guion}?desde=aviso`)
  await expect(page).toHaveURL(new RegExp(`/guion/${guion}\\?desde=aviso$`))
  await expect(volverDe(page, "Inicio")).toBeVisible()
})

test("a piece opened directly on its other screen still goes to Inicio once it lands on its own", async ({ page }) => {
  const { video } = await sembrarEscena()
  await page.goto(`/guion/${video}`)
  await expect(page).toHaveURL(new RegExp(`/video/${video}$`))
  await rastroEs(page, `/video/${video}`, null)
  await expect(volverDe(page, "Volver")).toHaveCount(0)
  await volverDe(page, "Inicio").click()
  await expect(page).toHaveURL((url) => url.pathname === "/")
})
