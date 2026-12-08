import { expect, test } from "@playwright/test"
import { pool } from "../integration/db"
import { bloquearRedExterna, disparosDelTaller, revisarConAxe, tocarHastaLlegar } from "./ayudas"
import { escribirOpcionesComoLaTarea, limpiarEscenaDelTaller, sembrarEscenaDelTaller } from "./taller-escena"

// Change 21a on the phone: Coni's acceptance pair, impostor + TDAH, from Temas to the bank. No real provider: the round's
// dispatch is a line in the run's file and the scene stores the options the task would have written.

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
})

test.afterEach(limpiarEscenaDelTaller)

test("Coni combines impostor and TDAH, saves two options and discards one with a reason", async ({ page }) => {
  const { afirmaciones } = await sembrarEscenaDelTaller()

  await page.goto("/biblioteca/temas")
  await tocarHastaLlegar(page, page.getByRole("link", { name: "Combinar", exact: true }), /combinar=1/)
  await page.getByRole("checkbox", { name: "Síndrome del impostor" }).check()
  await page.getByRole("checkbox", { name: "TDAH en adultas" }).check()
  await tocarHastaLlegar(page, page.getByRole("link", { name: "Ver qué comparten" }), /\/biblioteca\/taller\?temas=/)

  await expect(page.getByRole("heading", { name: "Qué comparten" })).toBeVisible()
  await expect(page.getByText("Rinde mejor en Instagram")).toBeVisible()
  expect(await revisarConAxe(page, "qué comparten en el teléfono")).toEqual([])

  await page.getByRole("button", { name: /^Combinar, cuesta cerca de US\$/ }).click()
  await expect(page.getByText("Escribiendo opciones…")).toBeVisible()
  expect(disparosDelTaller()).toHaveLength(1)
  expect(await revisarConAxe(page, "ronda escribiéndose en el teléfono")).toEqual([])

  await escribirOpcionesComoLaTarea(afirmaciones)
  await expect(page.getByRole("heading", { name: /^Opción \d/ })).toHaveCount(5, { timeout: 15_000 })
  expect(await revisarConAxe(page, "cinco opciones en el teléfono")).toEqual([])

  const tarjeta = (n: number) => page.getByRole("article").filter({ hasText: `Opción ${n}:` })
  await tarjeta(1).getByRole("button", { name: "Guardar en el banco" }).click()
  await expect(tarjeta(1).getByText("Guardada en tu banco.").first()).toBeVisible()
  await tarjeta(2).getByRole("button", { name: "Guardar en el banco" }).click()
  await expect(tarjeta(2).getByText("Guardada en tu banco.").first()).toBeVisible()
  await tarjeta(3).getByRole("button", { name: "Descartar" }).click()
  await tarjeta(3).getByRole("button", { name: "Muy obvia" }).click()
  await expect(tarjeta(3).getByText("Descartada: Muy obvia")).toBeVisible()
  expect(await revisarConAxe(page, "opciones con reacciones en el teléfono")).toEqual([])
  const { rows } = await pool.query<{ reaccion: string | null; motivo: string | null }>(
    "select reaccion, motivo_descarte as motivo from public.opciones_taller order by orden",
  )
  expect(rows).toEqual([
    { reaccion: "guardada", motivo: null },
    { reaccion: "guardada", motivo: null },
    { reaccion: "descartada", motivo: "muy_obvia" },
    { reaccion: null, motivo: null },
    { reaccion: null, motivo: null },
  ])
  const ideas = await pool.query("select 1 from public.ideas where origen = 'taller'")
  expect(ideas.rowCount).toBe(2)

  await page.goto("/ideas")
  await expect(page.getByText(/Del taller/).first()).toBeVisible()
  expect(await revisarConAxe(page, "banco con ideas del taller en el teléfono")).toEqual([])
})
