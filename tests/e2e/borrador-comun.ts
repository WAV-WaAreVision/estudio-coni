import { readFileSync } from "node:fs"
import { join } from "node:path"
import { expect, type Page } from "@playwright/test"
import { pool } from "../integration/db"
import { abrirDesplegable, revisarConAxe } from "./ayudas"

// Literals, so the specs do not import a TSX component.
export const RECUPERE = "Recuperé lo que estabas escribiendo."
const BASE = JSON.parse(readFileSync(join(__dirname, "..", "fixtures", "coni.config.json"), "utf-8"))
export const CONFIG = {
  ...BASE,
  heygen: {
    ...BASE.heygen,
    avatares: [
      { avatar_id: "look-a", nombre: "Estudio", imagen: "avatares/look-a.png" },
      { avatar_id: "look-b", nombre: "Terraza", imagen: "avatares/look-b.png" },
    ],
  },
}

export async function prepararProduccion(): Promise<void> {
  await pool.query("update public.ajustes set produccion = $1::jsonb", [JSON.stringify(CONFIG)])
}

const borradores = (page: Page, prefijo: string) =>
  page.evaluate((p) => Object.keys(window.localStorage).filter((k) => k.startsWith(p)), prefijo)

/** Waits for the hook's write (1 s after the last key), not a fixed sleep. */
async function hayBorrador(page: Page, prefijo: string): Promise<void> {
  await expect.poll(async () => (await borradores(page, prefijo)).length).toBeGreaterThan(0)
}

async function noHayBorrador(page: Page, prefijo: string): Promise<void> {
  await expect.poll(async () => (await borradores(page, prefijo)).length).toBe(0)
}

const PREFIJO_DEL_TEXTO = "borrador:guion-texto:"

async function abrirTextoDelGuion(page: Page, guion: string) {
  await page.goto(`/guion/${guion}`)
  await expect(page.getByRole("heading", { name: "2. Revisa el guion" })).toBeVisible()
  await abrirDesplegable(page, "Editar el guion")
  return page.getByRole("textbox", { name: "Texto de la publicación" })
}

/** Gate 1 of a reel: type in the caption, reload, use the draft, save, reload, nothing comes back. */
export async function borradorDelGuion(page: Page, guion: string): Promise<void> {
  const caja = await abrirTextoDelGuion(page, guion)
  const editado = `${await caja.inputValue()}\n\nCuéntame en los comentarios.`
  await caja.fill(editado)
  await hayBorrador(page, PREFIJO_DEL_TEXTO)

  await page.reload()
  // The fold «Editar el guion» is closed after a reload: the notice opens it.
  await expect(page.getByText(RECUPERE)).toBeVisible()
  expect(await revisarConAxe(page, "borrador-recuperado-guion")).toEqual([])
  await page.getByRole("button", { name: "Usarlo", exact: true }).click()
  await expect(caja).toHaveValue(editado)
  await expect(caja).toBeFocused()

  await page.getByRole("button", { name: "Guardar cambios" }).click()
  await expect(page.getByText("Guardado", { exact: true })).toBeVisible()
  await noHayBorrador(page, PREFIJO_DEL_TEXTO)
  await page.reload()
  await expect(page.getByRole("heading", { name: "2. Revisa el guion" })).toBeVisible()
  await expect(page.getByText(RECUPERE)).toHaveCount(0)
}

/** She types again while the notice still asks; leaving keeps her latest work, which the next notice offers. */
export async function borradorMasNuevoMientrasDecide(page: Page, guion: string): Promise<void> {
  const caja = await abrirTextoDelGuion(page, guion)
  const guardado = await caja.inputValue()
  await caja.fill(`${guardado}\n\nPrimera idea.`)
  await hayBorrador(page, PREFIJO_DEL_TEXTO)

  await page.reload()
  await expect(page.getByText(RECUPERE)).toBeVisible()
  await expect(caja).toHaveValue(guardado)
  const masNuevo = `${guardado}\n\nSegunda idea, la que vale.`
  await caja.fill(masNuevo)

  await page.reload()
  await expect(page.getByText(RECUPERE)).toBeVisible()
  await page.getByRole("button", { name: "Usarlo", exact: true }).click()
  await expect(caja).toHaveValue(masNuevo)
}

/** The own idea: type, reload, open the form again, use it, save, open it again, it starts empty. */
export async function borradorDeLaIdea(page: Page): Promise<void> {
  const idea = "Tu pareja te revisa el celular y lo llama amor."
  await page.goto("/ideas")
  await abrirDesplegable(page, "Más")
  await page.getByRole("button", { name: "Escribir una idea mía" }).click()
  await page.getByLabel("Tu idea").fill(idea)
  await hayBorrador(page, "borrador:idea-propia-gancho:")

  await page.reload()
  await abrirDesplegable(page, "Más")
  await page.getByRole("button", { name: "Escribir una idea mía" }).click()
  await expect(page.getByText(RECUPERE)).toBeVisible()
  expect(await revisarConAxe(page, "borrador-recuperado-idea")).toEqual([])
  await page.getByRole("button", { name: "Usarlo", exact: true }).click()
  await expect(page.getByLabel("Tu idea")).toHaveValue(idea)

  await page.getByRole("button", { name: "Proponer pilar y alertas" }).click()
  await page.getByRole("button", { name: "Guardar idea" }).click()
  await expect(page.getByText("Guardé tu idea y la sumé a las ideas de la semana.")).toBeVisible()
  await noHayBorrador(page, "borrador:idea-propia-gancho:")
  await abrirDesplegable(page, "Más")
  await page.getByRole("button", { name: "Escribir una idea mía" }).click()
  await expect(page.getByLabel("Tu idea")).toHaveValue("")
  await expect(page.getByText(RECUPERE)).toHaveCount(0)
}
