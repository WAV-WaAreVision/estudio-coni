import { test } from "@playwright/test"
import { pool } from "../integration/db"
import { vaciarPiezasEIdeas } from "../integration/siembra"
import { bloquearRedExterna, configurarServicios, simularMedios } from "./ayudas"
import {
  borradorDeLaIdea,
  borradorDelGuion,
  borradorMasNuevoMientrasDecide,
  prepararProduccion,
} from "./borrador-comun"
import { avatarYaVisto, sembrarEscena } from "./escena"

// Runs only in the `escritorio` project: the same drafts at 1280 x 900.

let guion: string

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  await pool.query("delete from vault.secrets where name = 'anthropic'")
  await prepararProduccion()
  await configurarServicios()
  await simularMedios(page)
  await avatarYaVisto()
  ;({ guion } = await sembrarEscena())
  await pool.query("select vault.create_secret('sk-ant-de-prueba-de-coni', 'anthropic')")
})

test.afterAll(async () => {
  await pool.query("delete from vault.secrets where name = 'anthropic'")
  await vaciarPiezasEIdeas()
})

test("a caption she was writing at gate 1 comes back after a reload, and goes once saved", async ({ page }) => {
  await borradorDelGuion(page, guion)
})

test("what she types while the notice asks is what the next notice offers", async ({ page }) => {
  await borradorMasNuevoMientrasDecide(page, guion)
})

test("her own idea comes back after a reload, and the next one starts empty once saved", async ({ page }) => {
  await borradorDeLaIdea(page)
})
