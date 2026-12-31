import { expect, type Page, test } from "@playwright/test"
import { MOTIVO_LOTE_EN_PAUSA } from "@/lib/dominio/biblioteca/estado"
import { pool } from "../integration/db"
import {
  bloquearRedExterna,
  conLetraGrande,
  disparosDeLote,
  limpiarDisparos,
  limpiarPresupuesto,
  revisarConAxe,
} from "./ayudas"
import { AUTORA, OTRO_TEMA, sembrarBiblioteca, TEMA_PRINCIPAL } from "./biblioteca-escena"
import { capturar, sembrarCarpeta } from "./carpeta-escena"

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  await limpiarPresupuesto()
  await sembrarBiblioteca()
  limpiarDisparos()
})

const LISTA = { titulo: "Charla sobre apego", estado: "listo", temas: [TEMA_PRINCIPAL] } as const
const boton = (page: Page, name: string) => page.getByRole("button", { name, exact: true })

test("Coni pauses a folder from the Biblioteca and goes on: only what was missing starts", async ({ page }) => {
  await sembrarCarpeta({
    materiales: [
      LISTA,
      { titulo: "Taller", estado: "procesando", enProceso: true },
      { titulo: "Guía", estado: "procesando" },
    ],
    gastado: 0.12,
  })
  await page.goto("/biblioteca")
  await expect(page.getByText(`Carpeta de ${AUTORA} · Procesando · 1 de 3 listos`)).toBeVisible()
  await capturar(page, "telefono-biblioteca-con-carpeta")
  await page.getByRole("link", { name: "Ver cómo va" }).click()
  await expect(page.getByRole("heading", { level: 1, name: `Carpeta de ${AUTORA}` })).toBeVisible()
  await expect(page.getByText(/US\$\s0,12 gastados/)).toBeVisible()
  await capturar(page, "telefono-carpeta-procesando")
  await boton(page, "Pausar").click()
  await expect(page.getByText("En pausa. Termino el paso que ya empecé y no sigo.", { exact: false })).toBeVisible()
  expect(await revisarConAxe(page, "carpeta en pausa")).toEqual([])
  await capturar(page, "telefono-carpeta-en-pausa")
  await boton(page, "Seguir").click()
  await expect(boton(page, "Pausar")).toBeVisible()
  // The one a run still has goes on by itself.
  const { rows } = await pool.query("select id from public.materiales where titulo = 'Guía'")
  await expect.poll(() => disparosDeLote().map((d) => d.materialId)).toEqual([rows[0].id])
})

test("Coni cancels a folder, undoes it, and what is ready was never touched", async ({ page }) => {
  const lote = await sembrarCarpeta({ materiales: [LISTA, { titulo: "Guía", estado: "procesando" }] })
  await page.goto(`/biblioteca/carpetas/${lote}`)
  await boton(page, "Cancelar la carpeta").click()
  await expect(
    page.getByText("Borro el material que no terminó y se pierde lo que ya costó.", { exact: false }),
  ).toBeVisible()
  await capturar(page, "telefono-carpeta-cancelar")
  await boton(page, "Sí, cancelar").click()
  await expect(page.getByText("Carpeta cancelada.")).toBeVisible()
  await expect(page.getByRole("link", { name: "Guía" })).toHaveCount(0)
  await expect(page.getByRole("link", { name: LISTA.titulo })).toBeVisible()
  await boton(page, "Deshacer").click()
  await expect(page.getByText("La recuperé. Está en pausa: toca Seguir cuando quieras.")).toBeVisible()
  await expect(page.getByRole("link", { name: "Guía" })).toBeVisible()
  await expect(boton(page, "Seguir")).toBeVisible()
  expect(disparosDeLote()).toEqual([])
})

test("the brake explains its figures and one tap goes on; a paused material leads to its folder", async ({ page }) => {
  const lote = await sembrarCarpeta({
    materiales: [LISTA, { titulo: "Guía", estado: "procesando", motivo: MOTIVO_LOTE_EN_PAUSA }],
    gastado: 1.3,
    estado: "desvio",
  })
  await page.goto("/biblioteca")
  await page.getByRole("link", { name: "Ver la carpeta" }).click()
  await expect(page).toHaveURL(new RegExp(`/biblioteca/carpetas/${lote}`))
  await expect(
    page.getByText("Esta carpeta ya costó US$ 1,30 y el máximo estimado era US$ 1,00.", { exact: false }),
  ).toBeVisible()
  await capturar(page, "telefono-carpeta-freno")
  await boton(page, "Seguir").click()
  await expect(boton(page, "Pausar")).toBeVisible()
  await expect.poll(() => disparosDeLote().length).toBe(1)
  const { rows } = await pool.query("select tope_usd::float8 as tope from public.lotes where id = $1", [lote])
  expect(rows[0].tope).toBeCloseTo(2.3)
})

test("a finished folder tells what it left, and retries what failed", async ({ page }) => {
  await sembrarCarpeta({
    materiales: [
      { ...LISTA, temas: [TEMA_PRINCIPAL, TEMA_PRINCIPAL, OTRO_TEMA] },
      { titulo: "Escaneo borroso", estado: "fallido", motivo: "El archivo no tiene texto que pueda leer." },
    ],
    gastado: 0.41,
    repetidos: 2,
    estado: "terminado",
  })
  await page.goto("/biblioteca/carpetas")
  await capturar(page, "telefono-carpetas")
  await page.getByRole("link", { name: new RegExp(`Carpeta de ${AUTORA}`) }).click()
  const resumen = page.getByRole("region", { name: "Lo que dejó" })
  await expect(resumen).toContainText("3 ideas")
  await expect(resumen.getByRole("listitem").first()).toContainText(`${TEMA_PRINCIPAL}2 ideas`)
  await expect(page.getByText(/US\$\s0,41 gastados/)).toBeVisible()
  await expect(page.getByText("2 de 4 ya estaban en tu Biblioteca.")).toBeVisible()
  await expect(page.getByText("El archivo no tiene texto que pueda leer.")).toBeVisible()
  expect(await revisarConAxe(page, "carpeta terminada")).toEqual([])
  await capturar(page, "telefono-carpeta-terminada")
  await boton(page, "Reintentar los que fallaron").click()
  await boton(page, "Sí, reintentar").click()
  await expect(boton(page, "Pausar")).toBeVisible()
  await expect.poll(() => disparosDeLote().length).toBe(1)
})

test("with large text nothing of the folder runs off the screen", async ({ page }) => {
  const lote = await sembrarCarpeta({
    materiales: [LISTA, { titulo: "Guía de contención con un nombre muy largo.pdf", estado: "procesando" }],
  })
  await page.goto(`/biblioteca/carpetas/${lote}`)
  await conLetraGrande(page)
  await expect(boton(page, "Pausar")).toBeVisible()
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(sobra).toBeLessThanOrEqual(0)
})
