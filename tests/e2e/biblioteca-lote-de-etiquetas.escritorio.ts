import { expect, test } from "@playwright/test"
import { bloquearRedExterna, capturar, revisarConAxe } from "./ayudas"
import {
  ORADORA,
  sembrarAutoresYTemas,
  sembrarLoteDeEtiquetas,
  sembrarVoces,
  sinEtiquetasDudosas,
  sinVocesPorConfirmar,
} from "./biblioteca-escena"
import { cajaDe, sobraDeAncho } from "./medidas-de-escritorio"

// Runs only in the `escritorio` project; each describe sets its width.
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  const { listo } = await sembrarAutoresYTemas()
  await sembrarLoteDeEtiquetas()
  // Exactly one proposed voice, on the ready material (a YouTube video): the batch takes it first (5d-3), and the
  // three tags still fit in its five.
  await sinVocesPorConfirmar()
  await sembrarVoces(listo)
})

test.afterEach(async () => {
  await sinEtiquetasDudosas()
  await sinVocesPorConfirmar()
})

for (const ancho of [375, 768, 1024, 1280]) {
  test.describe(`at ${ancho} px`, () => {
    test.use({ viewport: { width: ancho, height: 900 } })

    test(`the batch fits ${ancho} px with «Quién habla» first, takes two columns from 1024, passes axe and is captured`, async ({
      page,
    }) => {
      await page.goto("/biblioteca/etiquetas/revisar")
      await expect(page.getByRole("heading", { level: 1, name: "Para revisar esta semana" })).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      expect(await sobraDeAncho(page), `lote a ${ancho}`).toBeLessThanOrEqual(0)
      // «Quién habla» first, as wide as the tags under it, with «Escuchar» at the phrase inside the window.
      const quienHabla = page.getByRole("region", { name: "Quién habla" })
      const etiquetas = page.getByRole("region", { name: "Etiquetas" })
      await expect(quienHabla).toBeVisible()
      const escuchar = quienHabla.getByRole("link", { name: `▶ ${ORADORA} · 1:15` })
      await expect(escuchar).toBeVisible()
      const voces = await cajaDe(quienHabla)
      const lista = await cajaDe(etiquetas)
      expect(voces.bottom, "las voces antes de las etiquetas").toBeLessThanOrEqual(lista.top)
      expect(Math.abs(voces.left - lista.left), `voces alineadas a ${ancho}`).toBeLessThan(1)
      expect(Math.abs(voces.width - lista.width), `voces del ancho de las etiquetas a ${ancho}`).toBeLessThan(1)
      const boton = await cajaDe(escuchar)
      expect(boton.right, `Escuchar dentro de la ventana a ${ancho}`).toBeLessThanOrEqual(ancho)
      if (ancho >= 1024) {
        const fila = await cajaDe(quienHabla.getByRole("listitem").first())
        expect(fila.width, `la voz en una columna de las dos a ${ancho}`).toBeLessThan(voces.width / 2 + 1)
      }
      const tarjetas = page.getByRole("article")
      await expect(tarjetas).toHaveCount(3)
      const primera = await cajaDe(tarjetas.nth(0))
      const segunda = await cajaDe(tarjetas.nth(1))
      if (ancho >= 1024) {
        expect(segunda.left, "dos columnas").toBeGreaterThanOrEqual(primera.right)
        expect(Math.abs(segunda.top - primera.top), "misma fila").toBeLessThan(2)
      } else {
        expect(segunda.top, "una columna").toBeGreaterThanOrEqual(primera.bottom)
      }
      expect(await revisarConAxe(page, `lote a ${ancho}`)).toEqual([])
      await capturar(page, `biblioteca-etiquetas-revisar-${ancho}`, { completa: true })

      await page.waitForLoadState("networkidle")
      await page.getByRole("article").nth(2).getByRole("button", { name: "Cambiar" }).click()
      await expect(page.getByRole("article").nth(2).getByRole("radio").first()).toBeVisible()
      expect(await sobraDeAncho(page), `lote con la lista abierta a ${ancho}`).toBeLessThanOrEqual(0)
      expect(await revisarConAxe(page, `lote con la lista abierta a ${ancho}`)).toEqual([])
      await capturar(page, `biblioteca-etiquetas-revisar-abierta-${ancho}`, { completa: true })
    })
  })
}
