import { expect, type Page, test } from "@playwright/test"
import { pool } from "../integration/db"
import { tema, vec } from "../integration/huellas-comun"
import { bloquearRedExterna, capturar, irASeccion, revisarConAxe } from "./ayudas"
import { DATO, sembrarBuscar, VISIBLE, vaciarBuscar } from "./buscar-escena"

// Change 1-C on the phone. Words only (no VOYAGE_API_KEY), so there are no connections (deviation 12).

const NO_ENCONTRADO = "No encontré lo que buscabas"

let visible: string

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  ;({ visible } = await sembrarBuscar())
})

test.afterEach(() => vaciarBuscar())

const tarjeta = (page: Page, texto: string) => page.getByRole("article").filter({ hasText: texto })

/**
 * Watches the page from now on for the Biblioteca's not-found text: deleting the open collection revalidates its own
 * route before the trip to the list, and that must never draw «No encontré lo que buscabas».
 */
async function vigilarNoEncontrado(page: Page): Promise<void> {
  await page.evaluate((texto) => {
    const registro = window as unknown as { noEncontradoVisto?: boolean }
    // What is drawn, not `textContent`: the page's own flight scripts carry the not-found boundary's words.
    const dibujado = () => document.body.innerText.includes(texto)
    registro.noEncontradoVisto = dibujado()
    new MutationObserver(() => {
      if (dibujado()) registro.noEncontradoVisto = true
    }).observe(document.documentElement, { childList: true, subtree: true, characterData: true })
  }, NO_ENCONTRADO)
}

/** `undefined` if the page was loaded again (the watch died with it), otherwise whether the text ever showed. */
async function seVioNoEncontrado(page: Page): Promise<boolean | undefined> {
  return page.evaluate(() => (window as unknown as { noEncontradoVisto?: boolean }).noEncontradoVisto)
}

test("she saves an idea into a new collection, finds it in Colecciones, renames it, takes the idea out and deletes it", async ({
  page,
}) => {
  await page.goto("/biblioteca/buscar?q=soledad")
  const carta = tarjeta(page, VISIBLE)
  await carta.getByRole("button", { name: "Guardar en colección" }).click()
  await carta.getByLabel("Nombre de la colección").fill("Para el lunes")
  await capturar(page, "1c-guardar-celular", { completa: true })
  expect(await revisarConAxe(page, "selector de colección")).toEqual([])
  await carta.getByRole("button", { name: "Guardar", exact: true }).click()
  await expect(carta.getByRole("status")).toHaveText("Guardada en Para el lunes")
  await expect
    .poll(async () => (await pool.query("select tipo from public.busqueda_eventos")).rows.map((f) => f.tipo))
    .toEqual(["guardado"])

  await irASeccion(page, "Colecciones", /\/biblioteca\/colecciones$/)
  const fila = page.getByRole("link", { name: /Para el lunes/ })
  await expect(fila).toContainText("1 idea")
  await fila.click()
  await expect(page.getByRole("heading", { name: "Para el lunes" })).toBeVisible()
  await expect(page.getByRole("link", { name: VISIBLE })).toBeVisible()
  await capturar(page, "1c-coleccion-celular", { completa: true })
  expect(await revisarConAxe(page, "una colección")).toEqual([])

  await page.getByRole("button", { name: "Renombrar" }).click()
  await page.getByLabel("Nombre de la colección").fill("Para el martes")
  await page.getByRole("button", { name: "Guardar", exact: true }).click()
  await expect(page.getByRole("heading", { name: "Para el martes" })).toBeVisible()

  await page.getByRole("button", { name: "Quitar" }).click()
  await expect(page.getByRole("link", { name: VISIBLE })).toHaveCount(0)
  await expect(page.getByRole("heading", { name: "Para el martes" })).toBeFocused()

  await page.getByRole("button", { name: "Borrar" }).click()
  await expect(page.getByText("¿Borrar “Para el martes”? Las ideas siguen en tu biblioteca.")).toBeVisible()
  await vigilarNoEncontrado(page)
  await page.getByRole("button", { name: "Borrar" }).last().click()
  await expect(page).toHaveURL(/\/biblioteca\/colecciones$/)
  await expect(page.getByRole("link", { name: "Guarda ideas desde Buscar" })).toBeVisible()
  expect(await seVioNoEncontrado(page)).toBe(false)
  expect((await pool.query("select 1 from public.colecciones")).rowCount).toBe(0)
  expect((await pool.query("select 1 from public.afirmaciones where id = $1", [visible])).rowCount).toBe(1)

  // Buscar, reached in the app, no longer offers the deleted collection.
  await page.getByRole("link", { name: "Guarda ideas desde Buscar" }).click()
  await expect(page).toHaveURL(/\/biblioteca\/buscar$/)
  await page.getByLabel("¿Qué buscas?").fill("soledad")
  await page.getByRole("button", { name: "Buscar", exact: true }).click()
  await expect(page).toHaveURL(/\/biblioteca\/buscar\?q=soledad$/)
  await tarjeta(page, VISIBLE).getByRole("button", { name: "Guardar en colección" }).click()
  await expect(tarjeta(page, VISIBLE).getByLabel("Nombre de la colección")).toBeVisible()
  await expect(tarjeta(page, VISIBLE).getByRole("list", { name: "Colecciones" })).toHaveCount(0)
})

test("an idea whose author is still to confirm cannot be saved", async ({ page }) => {
  await pool.query("update public.afirmaciones set autor_id = null where texto = $1", [DATO])
  await page.goto("/biblioteca/buscar?q=soledad")
  await expect(tarjeta(page, DATO).getByText("Confirma el autor para guardarla")).toBeVisible()
  await expect(tarjeta(page, DATO).getByRole("button", { name: "Guardar en colección" })).toHaveCount(0)
  await expect(tarjeta(page, VISIBLE).getByRole("button", { name: "Guardar en colección" })).toBeVisible()
})

test("a saved connection opens the Taller with both topics, from the search", async ({ page }) => {
  const puente = await tema("Puente de prueba", vec({ 7: 1 }))
  const { rows } = await pool.query<{ tema_id: string }>("select tema_id from public.afirmaciones where id = $1", [
    visible,
  ])
  const propio = rows[0]?.tema_id ?? ""
  const { rows: creada } = await pool.query<{ id: string }>(
    "insert into public.colecciones (nombre) values ('Conexiones') returning id",
  )
  const coleccion = creada[0]?.id ?? ""
  await pool.query(
    "insert into public.coleccion_afirmaciones (coleccion_id, afirmacion_id, tema_puente_id) values ($1, $2, $3)",
    [coleccion, visible, puente],
  )
  await page.goto(`/biblioteca/colecciones/${coleccion}`)
  await page.getByRole("link", { name: "Combinar en el Taller" }).click()
  await expect(page).toHaveURL(new RegExp(`/biblioteca/taller\\?temas=${puente},${propio}&desde=buscador$`))
})

// The app's routes stream behind their loading screen, so the status is already sent: the page is what says it, as in
// every Biblioteca not-found spec.
test("an unknown collection and a malformed id are not found", async ({ page }) => {
  for (const id of ["00000000-0000-4000-8000-000000000000", "no-es-un-id"]) {
    await page.goto(`/biblioteca/colecciones/${id}`)
    await expect(page.getByRole("heading", { name: NO_ENCONTRADO, level: 1 }), id).toBeVisible()
  }
})
