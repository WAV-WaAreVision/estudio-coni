import { expect, type Page, test } from "@playwright/test"
import { bloquearRedExterna, capturar, revisarConAxe } from "./ayudas"
import { FIRME, SE_APAGA, sembrarSeApaga, ultimaCalificacion, vaciarSeApaga } from "./se-apaga-escena"

let seApaga: string

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  ;({ seApaga } = await sembrarSeApaga())
})

test.afterEach(() => vaciarSeApaga())

/** A topic's card in the phone list of Temas. */
const tarjetaDeTema = (page: Page, nombre: string) =>
  page
    .getByRole("listitem")
    .filter({ visible: true })
    .filter({ has: page.getByRole("link", { name: nombre }) })

test("a fading «alto» is marked in Temas, reaches Inicio and the questions; «Sí, me sigue interesando» clears it", async ({
  page,
}) => {
  await page.goto("/biblioteca/temas?red=linkedin")
  await expect(tarjetaDeTema(page, SE_APAGA).getByText("Se apaga", { exact: true })).toBeVisible()
  await expect(tarjetaDeTema(page, FIRME).getByText("Anclado", { exact: true })).toBeVisible()
  await capturar(page, "3c-temas-celular", { completa: true })
  expect(await revisarConAxe(page, "temas con un tema que se apaga en el celular")).toEqual([])

  await page.goto("/")
  await expect(page.getByText("Tengo 1 tema para preguntarte")).toBeVisible()
  await page.getByRole("link", { name: "Responder", exact: true }).click()
  await expect(page).toHaveURL(/\/biblioteca\/temas\/preguntas$/)

  const tarjeta = page.getByRole("article", { name: `¿Te sigue interesando ${SE_APAGA} en LinkedIn?` })
  await expect(page.getByRole("article")).toHaveCount(1)
  await expect(tarjeta.getByText("Lo calificaste alto hace 4 meses.")).toBeVisible()
  await expect(tarjeta.getByRole("button", { name: "Anclar en LinkedIn" })).toBeVisible()
  await capturar(page, "3c-pregunta-celular", { completa: true })
  expect(await revisarConAxe(page, "pregunta de un tema que se apaga")).toEqual([])
  await page.waitForLoadState("networkidle")

  await tarjeta.getByRole("button", { name: "Sí, me sigue interesando" }).click()
  await expect.poll(() => ultimaCalificacion(seApaga)).toEqual({ nivel: "alto", origen: "confirmacion" })
  await expect(tarjeta.getByText("Respondida", { exact: true })).toBeFocused()
  await expect(
    page.getByRole("status").filter({ hasText: "Listo por esta semana. Las próximas llegan el lunes." }),
  ).toBeVisible()
  await capturar(page, "3c-pregunta-respondida-celular", { completa: true })
  expect(await revisarConAxe(page, "pregunta de un tema que se apaga respondida")).toEqual([])

  await page.goto("/")
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  await expect(page.getByText(/temas? para preguntarte/)).toHaveCount(0)

  // Confirmed today: full strength again, so the card no longer says it fades.
  await page.goto("/biblioteca/temas?red=linkedin")
  await expect(tarjetaDeTema(page, SE_APAGA)).toBeVisible()
  await expect(tarjetaDeTema(page, SE_APAGA).getByText("Se apaga", { exact: true })).toHaveCount(0)
  await expect(tarjetaDeTema(page, FIRME).getByText("Anclado", { exact: true })).toBeVisible()
})
