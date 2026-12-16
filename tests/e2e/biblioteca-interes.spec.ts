import { expect, type Locator, type Page, test } from "@playwright/test"
import { ZONA_DE_LA_BIBLIOTECA } from "@/lib/dominio/biblioteca/fechas"
import { diaLocal } from "@/lib/dominio/fechas"
import { pool } from "../integration/db"
import { bloquearRedExterna, revisarConAxe } from "./ayudas"
import {
  type EscenaDeAutoresYTemas,
  OTRO_TEMA,
  sembrarAutoresYTemas,
  TEMA_DE_UN_AUTOR,
  TEMA_PRINCIPAL,
} from "./biblioteca-escena"
import { cajaDe, sobraDeAncho } from "./medidas-de-escritorio"

let escena: EscenaDeAutoresYTemas

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  escena = await sembrarAutoresYTemas()
})

async function nivel(temaId: string, red: string): Promise<string | null> {
  const { rows } = await pool.query<{ nivel: string }>(
    "select nivel from public.tema_interes_vigente where tema_id = $1 and red = $2",
    [temaId, red],
  )
  return rows[0]?.nivel ?? null
}

// Exact: "Más filtros de temas" also holds "temas", and its list is open when one of its switches is on.
const lista = (page: Page) => page.getByRole("list", { name: "Temas", exact: true })
const tarjeta = (page: Page, nombre: string): Locator => lista(page).getByRole("listitem").filter({ hasText: nombre })
const control = (page: Page, nombre: string) =>
  tarjeta(page, nombre).getByRole("group", { name: "Interés en LinkedIn" })

async function calificar(page: Page, nombre: string, boton: string, temaId: string, esperado: string | null) {
  await control(page, nombre).getByRole("button", { name: boton }).click()
  await expect.poll(() => nivel(temaId, "linkedin")).toBe(esperado)
}

test("Coni rates three topics in LinkedIn, removes one with undo, filters by interest and sees it on the topic page", async ({
  page,
}) => {
  await page.goto("/biblioteca/temas?red=linkedin")
  await calificar(page, TEMA_PRINCIPAL, "Alto", escena.carga, "alto")
  await calificar(page, TEMA_DE_UN_AUTOR, "Medio", escena.deUnAutor, "medio")
  await calificar(page, OTRO_TEMA, "Bajo", escena.pausas, "bajo")
  await expect(control(page, TEMA_PRINCIPAL).getByRole("button", { name: "Alto" })).toHaveAttribute(
    "aria-pressed",
    "true",
  )

  // The marked button removes the rating; «Deshacer» writes it back.
  await calificar(page, OTRO_TEMA, "Bajo", escena.pausas, null)
  await expect(page.getByRole("status").filter({ hasText: "Quitaste tu calificación." })).toBeVisible()
  await page.getByRole("button", { name: "Deshacer" }).click()
  await expect.poll(() => nivel(escena.pausas, "linkedin")).toBe("bajo")
  await expect(control(page, OTRO_TEMA).getByRole("button", { name: "Bajo" })).toHaveAttribute("aria-pressed", "true")
  await calificar(page, OTRO_TEMA, "Bajo", escena.pausas, null)

  await page.getByText("Más filtros", { exact: true }).click()
  const interes = page.getByRole("list", { name: "Interés en LinkedIn" })
  await interes.getByRole("link", { name: "Sin calificar · 1" }).click()
  await expect(page).toHaveURL(/[?&]interes=sin(?:&|$)/)
  await expect(lista(page).getByRole("listitem")).toHaveCount(1)
  await expect(tarjeta(page, OTRO_TEMA)).toBeVisible()
  await interes.getByRole("link", { name: "Alto · 1" }).click()
  await expect(page).toHaveURL(/[?&]interes=alto(?:&|$)/)
  await expect(lista(page).getByRole("listitem")).toHaveCount(1)
  await expect(tarjeta(page, TEMA_PRINCIPAL)).toBeVisible()
  expect(await revisarConAxe(page, "temas filtrados por interés")).toEqual([])

  // Under «Alto», removing the rating takes the card out of the list; the toast and its «Deshacer» stay.
  await calificar(page, TEMA_PRINCIPAL, "Alto", escena.carga, null)
  await expect(tarjeta(page, TEMA_PRINCIPAL)).toHaveCount(0)
  await expect(page.getByRole("status").filter({ hasText: "Quitaste tu calificación." })).toBeVisible()
  const deshacer = page.getByRole("button", { name: "Deshacer" })
  await expect(deshacer).toBeFocused()
  await page.keyboard.press("Enter")
  await expect.poll(() => nivel(escena.carga, "linkedin")).toBe("alto")
  await expect(tarjeta(page, TEMA_PRINCIPAL)).toBeVisible()
  await expect(control(page, TEMA_PRINCIPAL).getByRole("button", { name: "Alto" })).toHaveAttribute(
    "aria-pressed",
    "true",
  )

  await page.goto(`/biblioteca/temas/${escena.carga}`)
  const seccion = page.getByRole("region", { name: "Tu interés" })
  const hoy = diaLocal(Date.now(), ZONA_DE_LA_BIBLIOTECA).split("-")
  const linkedin = seccion.getByRole("group", { name: "Interés en LinkedIn" })
  await expect(linkedin.getByRole("button", { name: "Alto" })).toHaveAttribute("aria-pressed", "true")
  await expect(seccion.getByText(`Lo calificaste el ${hoy[2]}-${hoy[1]}`)).toBeVisible()
  const instagram = seccion.getByRole("group", { name: "Interés en Instagram" })
  for (const boton of ["Alto", "Medio", "Bajo"]) {
    await expect(instagram.getByRole("button", { name: boton })).toHaveAttribute("aria-pressed", "false")
  }
  await expect(seccion.getByText("Sin calificar")).toBeVisible()
  expect(await revisarConAxe(page, "página del tema con su interés")).toEqual([])
})

test("the three buttons fit one row of a card at 375 px", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto("/biblioteca/temas?red=linkedin")
  const caja = await cajaDe(tarjeta(page, TEMA_PRINCIPAL))
  const botones = control(page, TEMA_PRINCIPAL).getByRole("button")
  await expect(botones).toHaveCount(3)
  const cajas = await Promise.all([0, 1, 2].map((i) => cajaDe(botones.nth(i))))
  expect(new Set(cajas.map((c) => Math.round(c.top))).size).toBe(1)
  for (const c of cajas) {
    expect(c.left).toBeGreaterThanOrEqual(caja.left)
    expect(c.right).toBeLessThanOrEqual(caja.right)
  }
  expect(await sobraDeAncho(page)).toBe(0)
})
