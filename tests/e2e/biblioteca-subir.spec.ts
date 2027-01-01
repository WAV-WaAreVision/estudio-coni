import { readFileSync } from "node:fs"
import { join } from "node:path"
import { expect, type Page, test } from "@playwright/test"
import { pool } from "../integration/db"
import {
  alerta,
  bloquearRedExterna,
  conLetraGrande,
  disparosDeMateriales,
  entrarComo,
  limpiarDisparos,
  revisarConAxe,
  tocarYLlegar,
} from "./ayudas"
import { AUTORA, CREDENCIAL, objetosDelAlmacen, sembrarBiblioteca, vaciarBiblioteca } from "./biblioteca-escena"
import { BALDE_DE_PRUEBA, CORREO_DEL_MANTENEDOR, URL_DEL_ALMACEN } from "./entorno"

const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n")
const PNG = readFileSync(join(__dirname, "fixtures", "avatar-a.png"))
/** Three PNGs of three sizes, so the store tells which one landed at each position. */
const png = (nombre: string, extra: number) => ({
  name: nombre,
  mimeType: "image/png",
  buffer: Buffer.concat([PNG, Buffer.alloc(extra)]),
})

interface Material {
  id: string
  tipo: string
  estado: string
  rol: string
  archivo_clave: string | null
  origen_url: string | null
  texto_pegado: string | null
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  await sembrarBiblioteca()
  limpiarDisparos()
})

/** Through the real "Elegir archivo" button: the native input is hidden (4d). */
async function elegirArchivos(
  page: Page,
  boton: string,
  archivos: { name: string; mimeType: string; buffer: Buffer }[],
) {
  const selector = page.waitForEvent("filechooser")
  await page.getByRole("button", { name: boton }).click()
  await (await selector).setFiles(archivos)
}

async function completar(page: Page, titulo: string, rol: string) {
  await page.getByLabel(/^Título/).fill(titulo)
  await page.getByLabel("Autor", { exact: true }).fill("Daniela")
  await page.getByRole("button", { name: `${AUTORA}, ${CREDENCIAL}` }).click()
  await page.getByRole("radio", { name: rol }).check()
  await page.getByRole("checkbox", { name: "Este material no contiene datos de pacientes" }).check()
}

const subir = (page: Page) => page.getByRole("button", { name: "Subir", exact: true }).click()

async function materialesCon(titulo: string): Promise<Material[]> {
  const { rows } = await pool.query<Material>(
    "select id, tipo, estado, rol, archivo_clave, origen_url, texto_pegado from public.materiales where titulo = $1",
    [titulo],
  )
  return rows
}

async function unicoCon(titulo: string): Promise<Material> {
  const [material, ...otros] = await materialesCon(titulo)
  if (!material || otros.length > 0) throw new Error(`Se esperaba un material «${titulo}»`)
  return material
}

test("Coni uploads a PDF from the Biblioteca: it goes straight to the store and the list says it is being processed", async ({
  page,
}) => {
  const titulo = "Apego adulto en la consulta"
  await page.goto("/biblioteca")
  await tocarYLlegar(page, page.getByRole("link", { name: "Subir", exact: true }), /\/biblioteca\/subir$/)
  await expect(page.getByRole("heading", { name: "Subir material", level: 1 })).toBeVisible()

  await elegirArchivos(page, "Elegir archivo", [{ name: "apego.pdf", mimeType: "application/pdf", buffer: PDF }])
  await expect(page.getByRole("list", { name: "Archivos elegidos" })).toContainText("apego.pdf")
  await expect(page.getByText("Tipo: Documento")).toBeVisible()
  await completar(page, titulo, "Estudio o libro")
  await subir(page)

  await expect(page).toHaveURL(/\/biblioteca\?subido=1$/)
  await expect(page.getByText("Lo estoy procesando.")).toBeVisible()
  const tarjeta = page.getByRole("list", { name: "Materiales" }).getByRole("listitem").filter({ hasText: titulo })
  await expect(tarjeta).toContainText("Procesando")

  const material = await unicoCon(titulo)
  expect(material).toMatchObject({ tipo: "documento", estado: "procesando", rol: "evidencia" })
  expect(material.archivo_clave).toBe(`materiales/${material.id}/original.pdf`)
  expect((await objetosDelAlmacen())[`/${BALDE_DE_PRUEBA}/${material.archivo_clave}`]).toEqual({
    bytes: PDF.byteLength,
    tipo: "application/pdf",
    firmada: true,
  })
  expect(disparosDeMateriales()).toEqual([
    { tarea: "procesar-material", materialId: material.id, clave: `procesar-material:${material.id}` },
  ])
})

test("a YouTube link keeps a pasted transcript with the address and starts the run", async ({ page }) => {
  const titulo = "Carga mental en video"
  const url = "https://www.youtube.com/watch?v=z2TSHNK8fY8"
  const transcripcion = "0:00\nHoy hablamos\n0:04\nde la carga mental."
  await page.goto("/biblioteca/subir")
  await page.getByLabel("Pega un enlace o elige un archivo").fill(url)
  await expect(page.getByText("Tipo: Video de YouTube")).toBeVisible()
  await expect(page.getByText(/Cópiala con las marcas de tiempo \(0:00\)/)).toBeVisible()
  await expect(page.getByText(/Mostrar transcripción/)).toBeVisible()
  await completar(page, titulo, "Referente")

  await page.getByLabel("Transcripción del video").fill(transcripcion)
  await subir(page)

  await expect(page).toHaveURL(/\/biblioteca\?subido=1$/)
  const material = await unicoCon(titulo)
  expect(material).toMatchObject({
    tipo: "link",
    origen_url: url,
    texto_pegado: transcripcion,
    archivo_clave: null,
  })
  expect(disparosDeMateriales()).toEqual([
    { tarea: "procesar-material", materialId: material.id, clave: `procesar-material:${material.id}` },
  ])
})

test("a YouTube link without its transcript is refused before uploading (#166)", async ({ page }) => {
  const titulo = "Carga mental sin transcripción"
  const url = "https://youtu.be/z2TSHNK8fY8"
  await page.goto("/biblioteca/subir")
  await page.getByLabel("Pega un enlace o elige un archivo").fill(url)
  await expect(page.getByText("Tipo: Video de YouTube")).toBeVisible()
  await completar(page, titulo, "Referente")

  await subir(page)

  await expect(alerta(page, "Falta la transcripción del video.")).toBeVisible()
  await expect(page).toHaveURL(/\/biblioteca\/subir$/)
  expect(disparosDeMateriales()).toEqual([])
})

test("three images keep the order she gives them, in the database and in the store", async ({ page }) => {
  const titulo = "Carrusel de pausas activas"
  await page.goto("/biblioteca/subir")
  await elegirArchivos(page, "Elegir archivo", [png("uno.png", 1), png("dos.png", 2), png("tres.png", 3)])
  await expect(page.getByText("Tipo: 3 imágenes")).toBeVisible()
  const lista = page.getByRole("list", { name: "Imágenes en orden" })
  await expect(lista.getByRole("listitem")).toHaveCount(3)

  await page.getByRole("button", { name: "Mover la imagen 3 antes" }).click()
  await expect(lista.getByRole("listitem").nth(1)).toHaveAttribute("data-nombre", "tres.png")
  await page.getByLabel("Link de referencia (no se abre)").fill("https://instagram.com/p/abc")
  await completar(page, titulo, "Referente")
  await subir(page)

  await expect(page).toHaveURL(/\/biblioteca\?subido=1$/)
  const material = await unicoCon(titulo)
  expect(material).toMatchObject({ tipo: "imagen", origen_url: "https://instagram.com/p/abc" })
  const { rows } = await pool.query<{ orden: number; archivo_clave: string }>(
    "select orden, archivo_clave from public.materiales_archivos where material_id = $1 order by orden",
    [material.id],
  )
  expect(rows.map((fila) => fila.orden)).toEqual([1, 2, 3])
  expect(material.archivo_clave).toBe(rows[0]?.archivo_clave)
  const objetos = await objetosDelAlmacen()
  expect(rows.map((fila) => objetos[`/${BALDE_DE_PRUEBA}/${fila.archivo_clave}`])).toEqual([
    { bytes: PNG.byteLength + 1, tipo: "image/png", firmada: true },
    { bytes: PNG.byteLength + 3, tipo: "image/png", firmada: true },
    { bytes: PNG.byteLength + 2, tipo: "image/png", firmada: true },
  ])
  expect(disparosDeMateriales()).toHaveLength(1)
})

test("a failed upload leaves no material, starts nothing and says which file failed", async ({ page }) => {
  const titulo = "Una subida que se cae"
  // Registered after bloquearRedExterna, so it is asked first: only the browser's PUT to the store is cut.
  await page.route(`${URL_DEL_ALMACEN}/**`, (ruta) =>
    ruta.request().method() === "PUT" ? ruta.abort("failed") : ruta.fallback(),
  )
  await page.goto("/biblioteca/subir")
  await elegirArchivos(page, "Elegir archivo", [{ name: "caida.pdf", mimeType: "application/pdf", buffer: PDF }])
  await completar(page, titulo, "Referente")
  await subir(page)

  await expect(alerta(page, "No pude subir caida.pdf. Revisa tu conexión e inténtalo de nuevo.")).toBeVisible()
  await expect(page).toHaveURL(/\/biblioteca\/subir$/)
  await expect(page.getByRole("link", { name: "Cancelar" })).toBeVisible()
  expect(await materialesCon(titulo)).toEqual([])
  expect(disparosDeMateriales()).toEqual([])
})

test("Volver a Biblioteca and Cancelar both go back to the list and leave nothing behind (4e)", async ({ page }) => {
  const { rows: antes } = await pool.query<{ n: number }>("select count(*)::int as n from public.materiales")
  await page.goto("/biblioteca/subir")
  await page.getByLabel("Pega un enlace o elige un archivo").fill("https://ejemplo.cl/nota")
  await tocarYLlegar(page, page.getByRole("link", { name: "Volver a Biblioteca" }), /\/biblioteca$/)
  await page.goto("/biblioteca/subir")
  await tocarYLlegar(page, page.getByRole("link", { name: "Cancelar" }), /\/biblioteca$/)
  const { rows: despues } = await pool.query<{ n: number }>("select count(*)::int as n from public.materiales")
  expect(despues[0]?.n).toBe(antes[0]?.n)
})

test("with nothing uploaded yet, the empty list offers Subir too", async ({ page }) => {
  await vaciarBiblioteca()
  await page.goto("/biblioteca")
  await expect(page.getByText("Aún no hay material en la Biblioteca.")).toBeVisible()
  await expect(page.getByRole("link", { name: "Subir", exact: true })).toHaveCount(2)
  await tocarYLlegar(page, page.getByRole("link", { name: "Subir", exact: true }).last(), /\/biblioteca\/subir$/)
})

test("only Coni: without a session it asks to sign in, and the maintainer is refused Subir", async ({ browser }) => {
  const sinSesion = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  const visitante = await sinSesion.newPage()
  await visitante.goto("/biblioteca/subir")
  await expect(visitante).toHaveURL(/\/ingreso$/)
  await sinSesion.close()

  const contexto = await browser.newContext()
  await entrarComo(contexto, CORREO_DEL_MANTENEDOR)
  const wav = await contexto.newPage()
  await wav.goto("/biblioteca/subir")
  await expect(wav.getByRole("heading", { name: "Esta app es solo para Coni." })).toBeVisible()
  await expect(wav.getByRole("form", { name: "Subir material" })).toHaveCount(0)
  await contexto.close()
})

test("Subir passes WCAG 2.x AA empty, with a link, choosing the type, with images and with an error (4n)", async ({
  page,
}) => {
  const hallazgos: string[] = []
  await page.goto("/biblioteca/subir")
  hallazgos.push(...(await revisarConAxe(page, "subir vacío")))

  await page.getByLabel("Pega un enlace o elige un archivo").fill("https://youtu.be/abc123")
  await expect(page.getByLabel("Transcripción del video")).toBeVisible()
  hallazgos.push(...(await revisarConAxe(page, "subir con un video de YouTube")))

  await page.getByRole("button", { name: "Cambiar el tipo" }).click()
  await expect(page.getByRole("combobox", { name: "Tipo" })).toBeFocused()
  hallazgos.push(...(await revisarConAxe(page, "subir eligiendo el tipo")))
  await page.getByRole("combobox", { name: "Tipo" }).selectOption("link")

  await elegirArchivos(page, "Elegir archivo", [png("uno.png", 1), png("dos.png", 2)])
  await expect(page.getByRole("list", { name: "Imágenes en orden" })).toBeVisible()
  hallazgos.push(...(await revisarConAxe(page, "subir con imágenes")))

  await subir(page)
  await expect(alerta(page, "Elige el autor.")).toBeVisible()
  hallazgos.push(...(await revisarConAxe(page, "subir con un error")))
  expect(hallazgos).toEqual([])
})

test("at 375 px with large text Subir fits: nothing scrolls sideways, its buttons 44 px or more (4c)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto("/biblioteca/subir")
  await conLetraGrande(page)
  await page.getByLabel("Pega un enlace o elige un archivo").fill("https://www.youtube.com/watch?v=abc123")

  for (const nombre of ["Elegir archivo", "Cambiar el tipo", "Subir"]) {
    const boton = page.getByRole("button", { name: nombre, exact: true })
    await expect(boton).toBeVisible()
    expect((await boton.boundingBox())?.height ?? 0, nombre).toBeGreaterThanOrEqual(44)
  }
  const volver = page.getByRole("link", { name: "Volver a Biblioteca" })
  expect((await volver.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
  const sinDesborde = await page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  )
  expect(sinDesborde).toBe(true)
  expect(await revisarConAxe(page, "subir con letra grande")).toEqual([])
})

test("an Apple episode says its podcast and its cost, and is kept as an audio with her link (8b)", async ({ page }) => {
  const url = "https://podcasts.apple.com/cl/podcast/pareja-y-deseo/id12?i=5"
  const titulo = "Carga mental en podcast"
  await page.goto("/biblioteca/subir")
  await page.getByLabel("Pega un enlace o elige un archivo").fill(url)
  const tarjeta = page.getByRole("region", { name: "Lo que trae el enlace" })
  await expect(tarjeta).toContainText("La carga mental")
  await expect(tarjeta).toContainText("Pareja y deseo · 11 de agosto de 2026 · 19 min")
  await expect(tarjeta).toContainText("US$")
  await completar(page, titulo, "Referente")
  await subir(page)

  await expect(page).toHaveURL(/\/biblioteca\?subido=1$/)
  const material = await unicoCon(titulo)
  expect(material).toMatchObject({ tipo: "audio", origen_url: url, archivo_clave: null, estado: "procesando" })
  expect(disparosDeMateriales().map(({ materialId }) => materialId)).toEqual([material.id])
  await page.goto(`/biblioteca/materiales/${material.id}`)
  await expect(page.getByRole("link", { name: /Abrir el original/ })).toHaveAttribute("href", url)
})

test("a Spotify episode waits for her to say which one it is (8b)", async ({ page }) => {
  const titulo = "Carga mental desde Spotify"
  await page.goto("/biblioteca/subir")
  await page
    .getByLabel("Pega un enlace o elige un archivo")
    .fill("https://open.spotify.com/episode/4miIEPqsmod6nMAHSxARtF")
  const episodio = page.getByRole("radio", { name: "La carga mental" })
  await expect(episodio).not.toBeChecked()
  expect(await revisarConAxe(page, "subir con un episodio")).toEqual([])
  await completar(page, titulo, "Referente")
  await subir(page)
  await expect(alerta(page, "Elige el episodio antes de subirlo.")).toBeVisible()
  expect(await materialesCon(titulo)).toEqual([])

  await episodio.check()
  await subir(page)
  await expect(page).toHaveURL(/\/biblioteca\?subido=1$/)
  expect(await unicoCon(titulo)).toMatchObject({ tipo: "audio" })
})
