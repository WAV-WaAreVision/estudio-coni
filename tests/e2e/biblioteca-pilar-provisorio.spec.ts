import { expect, type Page, test } from "@playwright/test"
import { bloquearRedExterna, revisarConAxe, tocarHastaLlegar } from "./ayudas"
import {
  GANCHO_ANTIGUO,
  GANCHO_PROVISORIO,
  IDEA_PROVISORIA,
  PILAR_PROVISORIO_INSTAGRAM,
  PILAR_PROVISORIO_LINKEDIN,
  sembrarAutoresYTemas,
  sembrarGanchoProvisorio,
  sembrarGanchos,
} from "./biblioteca-escena"

let provisoria = ""

const tarjetas = (page: Page) => page.getByRole("list", { name: "Ganchos" }).getByRole("listitem")
const direccion = (consulta: string) => new RegExp(`/biblioteca/ganchos\\?${consulta}(?:&v=\\d+)?$`)
const definicion = (page: Page, termino: string) =>
  page.locator("dt", { hasText: new RegExp(`^${termino}$`) }).locator("xpath=following-sibling::dd[1]")
const PILARES = `${PILAR_PROVISORIO_LINKEDIN} (LinkedIn) · ${PILAR_PROVISORIO_INSTAGRAM} (Instagram)`

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  await sembrarAutoresYTemas()
  await sembrarGanchos()
  provisoria = await sembrarGanchoProvisorio()
})

test("filters the hooks by a network and pillar only a provisional hook has; «Sin red» leaves it out", async ({
  page,
}) => {
  await page.goto("/biblioteca/ganchos")
  await expect(tarjetas(page)).toHaveCount(4)
  await expect(tarjetas(page).filter({ hasText: GANCHO_PROVISORIO })).toContainText(`Pilar provisorio: ${PILARES}`)

  const red = page.getByRole("group", { name: "Red" })
  await tocarHastaLlegar(page, red.getByRole("link", { name: "Sin red" }), direccion("red=sin_red"))
  await expect(tarjetas(page)).toHaveCount(1)
  await expect(tarjetas(page).nth(0)).toContainText(GANCHO_ANTIGUO)

  await tocarHastaLlegar(page, red.getByRole("link", { name: "Instagram" }), direccion("red=instagram"))
  await expect(tarjetas(page)).toHaveCount(2)
  const pilares = page.getByRole("group", { name: "Pilar de Instagram" })
  await tocarHastaLlegar(
    page,
    pilares.getByRole("link", { name: PILAR_PROVISORIO_INSTAGRAM }),
    direccion("red=instagram&pilar=[0-9a-f-]+"),
  )
  await expect(tarjetas(page)).toHaveCount(1)
  await expect(tarjetas(page).nth(0)).toContainText(GANCHO_PROVISORIO)
  expect(await revisarConAxe(page, "ganchos filtrados por un pilar provisorio")).toEqual([])
})

test("the hook's page marks its pillars provisional, and the claim's page reads «Sin tema todavía» with them", async ({
  page,
}) => {
  await page.goto(`/biblioteca/ganchos/${provisoria}`)
  await expect(page.getByRole("heading", { level: 1, name: `«${GANCHO_PROVISORIO}»` })).toBeVisible()
  await expect(definicion(page, "Pilar en LinkedIn")).toHaveText(`${PILAR_PROVISORIO_LINKEDIN} (provisorio)`)
  await expect(definicion(page, "Pilar en Instagram")).toHaveText(`${PILAR_PROVISORIO_INSTAGRAM} (provisorio)`)

  await tocarHastaLlegar(
    page,
    page.getByRole("link", { name: "Ver la afirmación" }),
    new RegExp(`/biblioteca/afirmaciones/${provisoria}(?:\\?.*)?$`),
  )
  await expect(page.getByRole("heading", { level: 1, name: `«${IDEA_PROVISORIA}»` })).toBeVisible()
  await expect(definicion(page, "Tema")).toHaveText("Sin tema todavía")
  await expect(definicion(page, "Pilar provisorio")).toHaveText(PILARES)
  expect(await revisarConAxe(page, "afirmación con pilar provisorio")).toEqual([])
})
