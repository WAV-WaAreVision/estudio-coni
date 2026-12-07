import { readFileSync } from "node:fs"
import { join } from "node:path"
import { expect, type Locator, type Page } from "@playwright/test"
import { pool } from "../integration/db"
import { ajustarPieza } from "../integration/siembra"
import { PIEZAS, sembrarCarruselDeEscena, sembrarPiezaDeEscena, vozDe } from "./escena"

// The four signatures of change 28b, shared by firma.spec.ts (phone) and firma.escritorio.ts (computer): how each gate
// is seeded, made ready to sign and signed, and what its post-signature view says.

const BASE = JSON.parse(readFileSync(join(__dirname, "..", "fixtures", "coni.config.json"), "utf-8"))
const LOOKS = [
  { avatar_id: "look-a", nombre: "Estudio", imagen: "avatares/look-a.png" },
  { avatar_id: "look-b", nombre: "Terraza", imagen: "avatares/look-b.png" },
]

/** The avatar looks of reel gate 1. Put back with `soltarProduccion` when the spec ends. */
export async function conProduccion(): Promise<void> {
  await pool.query("update public.ajustes set produccion = $1::jsonb", [
    JSON.stringify({ ...BASE, heygen: { ...BASE.heygen, avatares: LOOKS } }),
  ])
}

export async function soltarProduccion(): Promise<void> {
  await pool.query("update public.ajustes set produccion = '{}'::jsonb")
}

export const TEXTO_CAIDA = "No se pudo guardar tu firma. Todavía no se publicó nada y tu texto está intacto."
export const ESTO_CAMBIO = /Esto cambió mientras lo revisabas/
export const ARMANDO = "Estoy armando las láminas"
export const GRABANDO = "Estoy grabando tu video."

export interface Puerta {
  nombre: string
  /** Seeds the piece at this gate and returns its id. */
  sembrar: () => Promise<string>
  ruta: (id: string) => string
  /** What she does before the track opens: listen, watch, pick, page through the slides. */
  preparar: (page: Page) => Promise<void>
  deslizador: string
  /** The line the post-signature view confirms with. */
  confirmacion: RegExp
  /** Where the signature leaves the piece. */
  estado: string
  /** The reel's gate 1 keeps the focus on «Deshacer» (The Undo Window Rule); the rest focus the confirmation. */
  deshacer: boolean
  /** Its post-signature screen polls every 4 s (the render or the build is running); a scheduled piece does not. */
  sondea: boolean
}

async function elegirEstudio(page: Page) {
  await page.getByRole("radio", { name: "Estudio" }).locator("xpath=ancestor::label").click()
  await expect(page.getByRole("radio", { name: "Estudio" })).toBeChecked()
}

export const GUION: Puerta = {
  nombre: "reel gate 1",
  sembrar: async () => {
    const id = await sembrarPiezaDeEscena("guion_por_aprobar", PIEZAS.guion)
    await ajustarPieza(id, { audio_id: vozDe(id, PIEZAS.guion.guion), explicacion: null })
    return id
  },
  ruta: (id) => `/guion/${id}`,
  preparar: async (page) => {
    await elegirEstudio(page)
    await page.getByRole("button", { name: "Escuchar la voz" }).click()
    await expect(page.getByText("La escuchaste completa")).toBeVisible({ timeout: 15_000 })
  },
  deslizador: "Desliza para firmar",
  confirmacion: /^Firmaste$/,
  estado: "en_render",
  deshacer: true,
  sondea: true,
}

export const VIDEO: Puerta = {
  nombre: "reel gate 2",
  sembrar: () => sembrarPiezaDeEscena("video_por_aprobar", PIEZAS.video, { video_id: "videos/e2e.webm" }),
  ruta: (id) => `/video/${id}`,
  preparar: async (page) => {
    await page.getByRole("button", { name: "Reproducir el video" }).click()
    await expect(page.getByText("Lo viste completo")).toBeVisible({ timeout: 15_000 })
    await page.getByRole("checkbox", { name: /Revisé labios/ }).check()
  },
  deslizador: "Desliza para firmar",
  confirmacion: /^Programado para el /,
  estado: "programado",
  deshacer: false,
  sondea: false,
}

export const CARRUSEL_1: Puerta = {
  nombre: "carousel gate 1",
  sembrar: () => sembrarCarruselDeEscena("guion_por_aprobar"),
  ruta: (id) => `/guion/${id}`,
  preparar: async () => {},
  deslizador: "Desliza para firmar",
  confirmacion: new RegExp(`^${ARMANDO}`),
  estado: "armando_carrusel",
  deshacer: false,
  sondea: true,
}

export const CARRUSEL_2: Puerta = {
  nombre: "carousel gate 2",
  sembrar: () => sembrarCarruselDeEscena("carrusel_por_aprobar"),
  ruta: (id) => `/guion/${id}`,
  preparar: async (page) => {
    await expect(page.getByRole("img", { name: /^Lámina 1 de 6/ })).toBeVisible()
    for (let i = 1; i < 6; i += 1) await page.getByRole("button", { name: "Lámina siguiente" }).click()
  },
  deslizador: "Desliza para programar",
  confirmacion: /^Programado para el /,
  estado: "programado",
  deshacer: false,
  sondea: false,
}

export const PUERTAS = [GUION, VIDEO, CARRUSEL_1, CARRUSEL_2] as const

/** Another carousel waiting at gate 1, on its own idea, so the post-signature view has a next piece. */
export async function otroCarruselEsperando(titulo = "El deseo no se apaga, se esconde"): Promise<string> {
  return sembrarCarruselDeEscena("guion_por_aprobar", { titulo })
}

export async function firmar(page: Page, puerta: Puerta = CARRUSEL_1): Promise<void> {
  const pista = page.getByRole("slider", { name: puerta.deslizador })
  await expect(pista).toHaveAttribute("aria-disabled", "false")
  await pista.focus()
  await page.keyboard.press("End")
}

/** The address after the signature: `?firmada=<n>`, with or without the marker a later redraw adds. */
export const conFirmada = (version: number) => new RegExp(`[?&]firmada=${version}(&|$)`)

/** The marker of the redraw on screen, or null before the first one. */
async function marcaDeRedibujo(page: Page): Promise<string | null> {
  return new URL(page.url()).searchParams.get("v")
}

/**
 * Waits for `cuantos` more redraws of the polling (`?v=` changes every 4 s): the second one surely asked the server
 * after anything written before this call.
 */
export async function esperarRedibujos(page: Page, cuantos = 2): Promise<void> {
  for (let i = 0; i < cuantos; i += 1) {
    const antes = await marcaDeRedibujo(page)
    await expect.poll(() => marcaDeRedibujo(page), { timeout: 15_000 }).not.toBe(antes)
  }
}

/** The element with the focus contains `texto`. */
export async function focoEn(page: Page, texto: RegExp): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.textContent ?? ""), { timeout: 5_000 })
    .toMatch(texto)
}

export function siguienteA(page: Page): Locator {
  return page.getByRole("link", { name: /^Siguiente: / })
}
