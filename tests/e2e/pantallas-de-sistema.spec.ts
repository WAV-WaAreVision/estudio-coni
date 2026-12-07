import { randomUUID } from "node:crypto"
import { expect, test } from "@playwright/test"
import { pool } from "../integration/db"
import { alerta, bloquearRedExterna, configurarServicios, revisarConAxe, tocarHastaLlegar } from "./ayudas"

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  await configurarServicios()
})

test.afterAll(async () => {
  await pool.query("grant select on public.consultas to authenticated")
})

test("a piece that is not there shows the app's own page in Spanish, with the way to Inicio", async ({ page }) => {
  await page.goto(`/guion/${randomUUID()}`)
  await expect(page.getByRole("heading", { level: 1, name: "No encontré esta página." })).toBeVisible()
  await expect(page.getByText("Puede que la pieza se haya descartado.")).toBeVisible()
  expect(await revisarConAxe(page, "no encontrada")).toEqual([])
  await tocarHastaLlegar(page, page.getByRole("link", { name: "Ir a Inicio" }), /\/$/)
})

test("an address that is not even a piece's shows the same page", async ({ page }) => {
  await page.goto("/video/no-es-un-id")
  await expect(page.getByRole("heading", { level: 1, name: "No encontré esta página." })).toBeVisible()
})

test("an address outside the app's routes shows the root page, under the wordmark", async ({ page }) => {
  await page.goto("/esta-direccion-no-existe")
  await expect(page.getByRole("img", { name: "Conidolly" })).toBeVisible()
  await expect(page.getByRole("heading", { level: 1, name: "No encontré esta página." })).toBeVisible()
  await expect(page.getByRole("link", { name: "Ir a Inicio" })).toHaveAttribute("href", "/")
  expect(await revisarConAxe(page, "raíz no encontrada")).toEqual([])
})

test("a screen that fails says nothing signed was lost, and Intentar de nuevo loads it again", async ({ page }) => {
  // Métricas throws when it cannot read the consultations: the app's error page shows. Restored in finally.
  await pool.query("revoke select on public.consultas from authenticated")
  try {
    await page.goto("/metricas")
    await expect(alerta(page, "No pude cargar esta pantalla.")).toBeVisible()
    await expect(page.getByText("No se perdió nada de lo que ya firmaste.")).toBeVisible()
    await expect(page.getByRole("link", { name: "Ir a Inicio" })).toHaveAttribute("href", "/")
    expect(await revisarConAxe(page, "pantalla con error")).toEqual([])
  } finally {
    await pool.query("grant select on public.consultas to authenticated")
  }
  await page.getByRole("button", { name: "Intentar de nuevo" }).click()
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  await expect(alerta(page, "No pude cargar esta pantalla.")).toHaveCount(0)
})
