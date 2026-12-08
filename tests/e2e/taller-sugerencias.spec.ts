import { expect, test } from "@playwright/test"
import { pool } from "../integration/db"
import {
  bloquearRedExterna,
  desplazamientoAcumulado,
  disparosDelTaller,
  revisarConAxe,
  tocarHastaLlegar,
} from "./ayudas"
import { limpiarEscenaDelTaller, sembrarEscenaDeSugerencias } from "./taller-escena"

// Change 21b on the phone: «después de 10 combinaciones aparecen sugerencias con su razón», «No me interesa» removes
// one for good, and a card's «Combinar» opens the Taller with both topics and what they share, free until she pays.

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
})

test.afterEach(limpiarEscenaDelTaller)

const SECCION = "Combinaciones que podrían interesarte"

test("before 10 combinations the Taller says how many she has", async ({ page }) => {
  await sembrarEscenaDeSugerencias(3)
  await page.goto("/biblioteca/taller")
  await expect(page.getByText("Cuando lleves 10 combinaciones te sugiero pares. Llevas 3.")).toBeVisible()
  await expect(page.getByRole("region", { name: SECCION })).toHaveCount(0)
  expect(await revisarConAxe(page, "taller antes de 10 combinaciones en el teléfono")).toEqual([])
})

test("after 10 combinations Coni sees suggestions with their reason, dismisses one and combines another", async ({
  page,
}) => {
  await sembrarEscenaDeSugerencias()
  await page.goto("/biblioteca/taller")

  // Read with the page, not streamed in after it: the picker below does not move once the screen is there.
  const seccion = page.getByRole("region", { name: SECCION })
  const tarjetas = seccion.getByRole("article")
  await expect(tarjetas).toHaveCount(4)
  expect(await desplazamientoAcumulado(page)).toBeLessThan(0.01)
  await expect(tarjetas.filter({ hasText: "Algo distinto" })).toHaveCount(1)
  await expect(seccion.getByText("Algo distinto a lo habitual: Autocuidado con Liderazgo femenino.")).toBeVisible()
  await expect(seccion.getByText(/^Combinas seguido /)).toHaveCount(3)
  await expect(page.getByRole("list", { name: "Balance del mes" }).getByRole("listitem")).toHaveCount(2)
  expect(await revisarConAxe(page, "sugerencias del taller en el teléfono")).toEqual([])

  // «No me interesa» removes the card, hands the focus to the section's heading, and the pair does not come back.
  await tarjetas
    .filter({ hasText: "Algo distinto" })
    .getByRole("button", { name: /^No me interesa / })
    .click()
  await expect(tarjetas).toHaveCount(3)
  await expect(page.getByRole("heading", { name: SECCION })).toBeFocused()
  await page.reload()
  await expect(page.getByRole("region", { name: SECCION }).getByRole("article")).toHaveCount(3)
  const descartadas = await pool.query("select estado from public.taller_sugerencias where exploracion")
  expect(descartadas.rows).toEqual([{ estado: "descartada" }])

  // A card's «Combinar» opens the Taller with both topics and what they share; nothing is paid yet.
  const tarjeta = page.getByRole("region", { name: SECCION }).getByRole("article").first()
  const [a = "", b = ""] = (await tarjeta.getByRole("heading", { level: 3 }).innerText()).split(" + ")
  await tocarHastaLlegar(page, tarjeta.getByRole("link", { name: /^Combinar / }), /sugerencia=/)
  const elegidos = page.getByRole("list", { name: "Temas elegidos" })
  await expect(elegidos).toContainText(a)
  await expect(elegidos).toContainText(b)
  await expect(page.getByRole("heading", { name: "Qué comparten" })).toBeVisible()
  expect(disparosDelTaller()).toHaveLength(0)
  expect(await revisarConAxe(page, "qué comparten desde una sugerencia en el teléfono")).toEqual([])

  // She pays on the Taller's own «Combinar»: the combination records the suggestion.
  await page.getByRole("button", { name: /^Combinar, cuesta cerca de US\$/ }).click()
  await expect(page.getByText("Escribiendo opciones…")).toBeVisible()
  expect(disparosDelTaller()).toHaveLength(1)
  const combinada = await pool.query(
    `select c.entrada, c.propuesta_por, s.estado
       from public.combinaciones c join public.taller_sugerencias s on s.id = c.sugerencia_id`,
  )
  expect(combinada.rows).toEqual([{ entrada: "sugerencia", propuesta_por: "sugerencia", estado: "combinada" }])
})
