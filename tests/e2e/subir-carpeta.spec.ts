import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "@playwright/test"
import {
  bloquearRedExterna,
  conLetraGrande,
  disparosDeLote,
  disparosDeMateriales,
  limpiarDisparos,
  revisarConAxe,
} from "./ayudas"
import { sembrarBiblioteca } from "./biblioteca-escena"
import { capturar, carpetaCon, EJEMPLO_DE_CONI, elegirCarpeta, materialesDeLotes, responder } from "./carpeta-escena"
import { URL_DEL_ALMACEN } from "./entorno"

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  await sembrarBiblioteca()
  limpiarDisparos()
})

test("Coni uploads 45 images and 3 videos at once, and the same folder again adds nothing", async ({ page }) => {
  const carpeta = EJEMPLO_DE_CONI()
  await page.goto("/biblioteca/subir")
  await page.getByRole("link", { name: "Subir una carpeta" }).click()
  await elegirCarpeta(page, carpeta)
  await expect(page.getByRole("heading", { name: "Listos para subir (4)" })).toBeVisible()
  await expect(page.getByText(/^45 imágenes/)).toBeVisible()
  await expect(page.getByRole("region", { name: "Costo estimado" })).toContainText("US$")
  await responder(page)
  await capturar(page, "telefono-revision")
  await page.getByRole("button", { name: "Subir 4 materiales" }).click()
  await expect(page.getByRole("button", { name: "Ver mi Biblioteca" })).toBeVisible({ timeout: 60_000 })

  const materiales = await materialesDeLotes()
  expect(materiales.map(({ tipo, titulo, imagenes }) => [tipo, titulo, imagenes])).toEqual([
    ["video", "Apego", 0],
    ["video", "Deseo", 0],
    ["imagen", "Láminas", 45],
    ["video", "Límites", 0],
  ])
  expect(
    disparosDeLote()
      .map((d) => d.materialId)
      .sort(),
  ).toEqual(materiales.map((m) => m.id).sort())
  expect(disparosDeMateriales()).toEqual([])
  // Nothing is left to answer: only the way to her Biblioteca.
  await expect(page.getByRole("button", { name: "Ver mi Biblioteca" })).toBeVisible()
  await expect(page.getByRole("radio", { name: "Referente" })).toHaveCount(0)
  await capturar(page, "telefono-final")

  await page.goto("/biblioteca/subir/carpeta")
  await elegirCarpeta(page, carpeta)
  await expect(page.getByRole("heading", { name: "Ya los subiste (48)" })).toBeVisible()
  await expect(page.getByText("No queda nada listo para subir.")).toBeVisible()
  await capturar(page, "telefono-repetida")
})

test("a file with a patient's data stays out until she opens it", async ({ page }) => {
  const carpeta = carpetaCon({
    "Informe.txt": "Paciente: Juana Pérez\nRUT 12.345.678-5\nMotivo de consulta: ansiedad",
    "Lectura.txt": "La anamnesis es una herramienta de la psicología clínica.",
    ".DS_Store": "x",
  })
  await page.goto("/biblioteca/subir/carpeta")
  await elegirCarpeta(page, carpeta)
  await expect(page.getByRole("heading", { name: "Listos para subir (1)" })).toBeVisible()
  await expect(page.getByRole("heading", { name: "Revisa estos (1)" })).toBeVisible()
  await expect(page.getByRole("heading", { name: "No los voy a subir (1)" })).toBeVisible()
  await expect(page.getByRole("button", { name: /no es de pacientes/ })).toHaveCount(0)
  const nueva = page.waitForEvent("popup")
  await page.getByRole("button", { name: /^Abrir / }).click()
  await (await nueva).close()
  await page.getByRole("button", { name: /no es de pacientes/ }).click()
  await expect(page.getByRole("heading", { name: "Listos para subir (2)" })).toBeVisible()
})

test("the photos of a patient's folder are seen together and answered once", async ({ page }) => {
  const foto = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64",
  )
  const carpeta = carpetaCon({ "Charla/fotos/1.png": null })
  mkdirSync(join(carpeta, "Ficha clínica Juana/fotos"), { recursive: true })
  for (const n of [1, 2, 3]) {
    // Each one its own content, or the review leaves the copies out.
    writeFileSync(
      join(carpeta, `Ficha clínica Juana/fotos/${n}.png`),
      Buffer.concat([foto, Buffer.from(`${carpeta}${n}`)]),
    )
  }
  await page.goto("/biblioteca/subir/carpeta")
  await elegirCarpeta(page, carpeta)
  await expect(page.getByRole("heading", { name: "Listos para subir (1)" })).toBeVisible()
  await expect(page.getByRole("heading", { name: "Revisa estos (3)" })).toBeVisible()
  await page.getByRole("button", { name: /^Abrir 3 imágenes de / }).click()
  await expect(page.getByRole("link", { name: /^\d\.png$/ })).toHaveCount(3)
  await expect(page.getByText("No puedo mostrarla aquí")).toHaveCount(0)
  // Each one has to be on the screen, above the fixed bar, before the answer appears.
  for (const nombre of ["1.png", "2.png", "3.png"]) {
    const enlace = page.getByRole("link", { name: nombre, exact: true })
    await enlace.evaluate((elemento) => elemento.scrollIntoView({ block: "center" }))
    await expect(enlace).toBeInViewport({ ratio: 1 })
  }
  await expect(page.getByRole("button", { name: /no son de pacientes$/ })).toBeVisible()
  await capturar(page, "telefono-fotos-retenidas")
  await page.getByRole("button", { name: /^3 imágenes de .* no son de pacientes$/ }).click()
  await expect(page.getByRole("heading", { name: "Listos para subir (2)" })).toBeVisible()
  await expect(page.getByText("Ficha clínica Juana / fotos")).toBeVisible()
})

test("one file that fails does not stop the others, and only it is tried again", async ({ page }) => {
  const carpeta = carpetaCon({ "a.txt": null, "b.txt": null, "c.txt": null })
  let fallas = 0
  await page.route(`${URL_DEL_ALMACEN}/**`, async (ruta) => {
    if (ruta.request().method() === "PUT" && fallas++ === 0) await ruta.abort()
    else await ruta.fallback()
  })
  await page.goto("/biblioteca/subir/carpeta")
  await elegirCarpeta(page, carpeta)
  await responder(page)
  await page.getByRole("button", { name: "Subir 3 materiales" }).click()
  await expect(page.getByText(/^No se pudo subir/)).toHaveCount(1)
  await expect.poll(async () => (await materialesDeLotes()).length).toBe(2)
  await page.getByRole("button", { name: "Reintentar los que fallaron" }).click()
  await expect(page.getByRole("button", { name: "Ver mi Biblioteca" })).toBeVisible()
  expect(await materialesDeLotes()).toHaveLength(3)
})

for (const [salida, nombre] of [
  ["the app menu", "Métricas"],
  ["the back link", "Volver a Subir material"],
] as const) {
  test(`leaving through ${salida} asks first, and the folder goes on uploading if she leaves`, async ({ page }) => {
    const { promise: soltar, resolve: seguir } = Promise.withResolvers<void>()
    await page.route(`${URL_DEL_ALMACEN}/**`, async (ruta) => {
      if (ruta.request().method() === "PUT") await soltar
      await ruta.fallback()
    })
    const avisos: { tipo: string; texto: string }[] = []
    let aceptar = false
    page.on("dialog", async (aviso) => {
      avisos.push({ tipo: aviso.type(), texto: aviso.message() })
      await (aceptar ? aviso.accept() : aviso.dismiss())
    })
    await page.goto("/biblioteca/subir/carpeta")
    await elegirCarpeta(page, carpetaCon({ "a.txt": null, "b.txt": null, "c.txt": null, "d.txt": null }))
    await responder(page)
    await page.getByRole("button", { name: "Subir 4 materiales" }).click()
    await expect(page.getByText("Deja esta pantalla abierta")).toBeVisible()

    const enlace = page.getByRole("link", { name: nombre, exact: true }).filter({ visible: true })
    await enlace.click()
    expect(avisos).toEqual([{ tipo: "confirm", texto: expect.stringContaining("sigue subiendo") }])
    await expect(page).toHaveURL(/\/biblioteca\/subir\/carpeta$/)
    await expect(page.getByText("Deja esta pantalla abierta")).toBeVisible()

    aceptar = true
    await enlace.click()
    await expect(page).not.toHaveURL(/carpeta$/)
    await expect(page.getByRole("heading", { name: "Subir una carpeta" })).toHaveCount(0)
    // Closing the tab is what would cut it: from any screen it still asks.
    aceptar = false
    await page.close({ runBeforeUnload: true })
    await expect.poll(() => avisos.at(-1)?.tipo).toBe("beforeunload")

    seguir()
    await expect.poll(async () => (await materialesDeLotes()).length, { timeout: 30_000 }).toBe(4)
    expect(disparosDeLote()).toHaveLength(4)
  })
}

test("the folder screen passes WCAG 2.x AA and does not overflow with large text", async ({ page }) => {
  await page.goto("/biblioteca/subir/carpeta")
  await elegirCarpeta(page, carpetaCon({ "Láminas/1.png": null, "ficha clínica.txt": "Hola", "x.exe": "x" }))
  expect(await revisarConAxe(page, "subir una carpeta")).toEqual([])
  await conLetraGrande(page)
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(sobra).toBeLessThanOrEqual(0)
})
