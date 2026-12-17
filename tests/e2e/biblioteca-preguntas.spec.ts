import { expect, type Page, test } from "@playwright/test"
import { pool } from "../integration/db"
import {
  BASE_0,
  BASE_1,
  CERCA,
  type EscenaDeAdivinanza,
  LEJOS,
  sembrarAdivinanza,
  ultimaCalificacion,
  vaciarAdivinanza,
} from "./adivinanza-escena"
import { bloquearRedExterna, revisarConAxe } from "./ayudas"

let escena: EscenaDeAdivinanza

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  escena = await sembrarAdivinanza()
})

test.afterEach(() => vaciarAdivinanza())

const tarjeta = (page: Page, nombre: string) =>
  page.getByRole("article", { name: `¿Te interesa ${nombre} en LinkedIn?` })

test("answers the week's questions from Inicio's line until «Listo», and Inicio stops asking", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByText("Tengo 2 temas para preguntarte")).toBeVisible()
  await page.getByRole("link", { name: "Responder", exact: true }).click()
  await expect(page).toHaveURL(/\/biblioteca\/temas\/preguntas$/)
  await expect(page.getByRole("heading", { level: 1, name: "Preguntas de la semana" })).toBeVisible()
  await expect(page.getByRole("status").filter({ hasText: "0 de 2" })).toBeVisible()

  // Inicio's first read built the week's batch: the guess first, new territory after.
  const { rows: items } = await pool.query<{ tema_id: string }>(
    "select tema_id from public.lote_de_preguntas_items order by posicion",
  )
  expect(items.map((i) => i.tema_id)).toEqual([escena.cerca, escena.lejos])
  await expect(page.getByRole("article")).toHaveCount(2)

  const cerca = tarjeta(page, CERCA)
  await expect(cerca.getByRole("heading", { level: 2 })).toHaveText(`¿Te interesa ${CERCA} en LinkedIn?`)
  await expect(cerca.getByText(`Probablemente alto · se parece a ${BASE_0} y ${BASE_1}`)).toBeVisible()
  const lejos = tarjeta(page, LEJOS)
  await expect(lejos.getByText("Territorio nuevo", { exact: true })).toBeVisible()
  await expect(lejos.getByText("No se parece a nada que hayas calificado en LinkedIn")).toBeVisible()
  expect(await revisarConAxe(page, "preguntas de la semana en el celular")).toEqual([])
  await page.waitForLoadState("networkidle")

  // Her answer is a normal rating that says it came from the questions and what the app guessed.
  await cerca.getByRole("button", { name: "Alto" }).click()
  await expect
    .poll(() => ultimaCalificacion(escena.cerca))
    .toEqual({
      nivel: "alto",
      origen: "preguntas",
      nivel_adivinado: "alto",
    })
  await expect(cerca.getByText("Respondida", { exact: true })).toBeVisible()
  await expect(cerca.getByText("Respondida", { exact: true })).toBeFocused()
  await expect(page.getByRole("status").filter({ hasText: "1 de 2" })).toBeVisible()

  await lejos.getByRole("button", { name: "Bajo" }).click()
  await expect
    .poll(() => ultimaCalificacion(escena.lejos))
    .toEqual({
      nivel: "bajo",
      origen: "preguntas",
      nivel_adivinado: null,
    })
  await expect(lejos.getByText("Respondida", { exact: true })).toBeVisible()
  const listo = page.getByRole("status").filter({ hasText: "Listo por esta semana. Las próximas llegan el lunes." })
  await expect(listo).toBeVisible()
  await expect(listo).toContainText("2 de 2")
  expect(await revisarConAxe(page, "preguntas de la semana respondidas")).toEqual([])

  await page.goto("/")
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  await expect(page.getByText(/temas? para preguntarte/)).toHaveCount(0)
  await expect(page.getByRole("link", { name: "Responder", exact: true })).toHaveCount(0)
})
