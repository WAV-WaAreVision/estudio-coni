import { expect, type Page, test } from "@playwright/test"
import { pool } from "../integration/db"
import { bloquearRedExterna, limpiarDisparos, revisarConAxe } from "./ayudas"
import { AUTORA, CREDENCIAL, EVENTO, EVENTO_RENOMBRADO, sembrarBiblioteca, vaciarBiblioteca } from "./biblioteca-escena"

// Runs only in the `escritorio` project: a computer, 1280 x 900. Change 5b-1: the event a material comes from, chosen at upload and edited from the detail.

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  await sembrarBiblioteca()
  limpiarDisparos()
})

test.afterAll(async () => {
  // The events are only deleted once no material points at them: vaciarBiblioteca empties the materials first.
  await vaciarBiblioteca()
})

async function subirConEventoNuevo(page: Page, titulo: string): Promise<string> {
  await page.goto("/biblioteca/subir")
  await page.getByLabel("Pega un enlace o elige un archivo").fill("Lo que dije en el simposio sobre carga mental.")
  await expect(page.getByText("Tipo: Texto")).toBeVisible()
  await page.getByLabel(/^Título/).fill(titulo)
  await page.getByLabel("Autor", { exact: true }).fill("Daniela")
  await page.getByRole("button", { name: `${AUTORA}, ${CREDENCIAL}` }).click()
  const evento = page.getByRole("group", { name: "¿Es parte de un evento? (opcional)" })
  await evento.getByRole("button", { name: "Elegir evento" }).click()
  await evento.getByRole("button", { name: "Evento nuevo" }).click()
  await evento.getByLabel("Nombre del evento").fill(EVENTO)
  await evento.getByLabel(/^Año/).fill("2025")
  await evento.getByLabel(/^Organizador/).fill("Universidad Católica")
  expect(await revisarConAxe(page, "subir con evento nuevo")).toEqual([])
  await evento.getByRole("button", { name: "Crear evento" }).click()
  await expect(evento.getByText(`${EVENTO} (2025)`)).toBeVisible()
  await page.getByRole("radio", { name: "Referente" }).check()
  await page.getByRole("checkbox", { name: "Este material no contiene datos de pacientes" }).check()
  await page.getByRole("button", { name: "Subir", exact: true }).click()
  await expect(page).toHaveURL(/\/biblioteca\?subido=1$/)
  const { rows } = await pool.query<{ id: string; anio: number | null; evento: string | null }>(
    `select m.id, m.anio, f.nombre as evento from public.materiales m left join public.fuentes f on f.id = m.fuente_id
     where m.titulo = $1`,
    [titulo],
  )
  expect(rows).toEqual([{ id: expect.any(String), anio: 2025, evento: EVENTO }])
  return rows[0]?.id ?? ""
}

test("Coni uploads a material with a new event and sees it in the material's detail", async ({ page }) => {
  const id = await subirConEventoNuevo(page, "Charla en el simposio")
  await page.goto(`/biblioteca/materiales/${id}`)
  const evento = page.getByRole("region", { name: "Evento" })
  await expect(evento.getByText(`${EVENTO} (2025)`)).toBeVisible()
  expect(await revisarConAxe(page, "detalle con evento")).toEqual([])
})

test("Coni renames the event from one material and the other material of the event shows the new name", async ({
  page,
}) => {
  const id = await subirConEventoNuevo(page, "Primera charla del simposio")
  const { rows } = await pool.query<{ id: string }>(
    `insert into public.materiales (titulo, tipo, autor_id, rol, texto_pegado, declaracion_sin_pacientes_en, subido_por,
       fuente_id)
     select 'Segunda charla del simposio', 'post', m.autor_id, 'referente', 'texto', now(), m.subido_por, m.fuente_id
     from public.materiales m where m.id = $1 returning id`,
    [id],
  )
  const otro = rows[0]?.id ?? ""

  await page.goto(`/biblioteca/materiales/${id}`)
  const evento = page.getByRole("region", { name: "Evento" })
  await evento.getByRole("button", { name: "Editar evento" }).click()
  await expect(evento.getByText("Cambia en los 2 materiales de este evento.")).toBeVisible()
  expect(await revisarConAxe(page, "editar evento")).toEqual([])
  await evento.getByLabel("Nombre del evento").fill(EVENTO_RENOMBRADO)
  await evento.getByRole("button", { name: "Guardar evento" }).click()
  await expect(evento.getByText(`${EVENTO_RENOMBRADO} (2025)`)).toBeVisible()

  await page.goto(`/biblioteca/materiales/${otro}`)
  await expect(page.getByRole("region", { name: "Evento" }).getByText(`${EVENTO_RENOMBRADO} (2025)`)).toBeVisible()
})

test("Coni takes a material out of its event from the detail, and it keeps its year", async ({ page }) => {
  const id = await subirConEventoNuevo(page, "Charla que no era del simposio")
  await page.goto(`/biblioteca/materiales/${id}`)
  const evento = page.getByRole("region", { name: "Evento" })
  await evento.getByRole("button", { name: "Cambiar evento" }).click()
  await evento.getByRole("button", { name: "Quitar evento" }).click()
  await expect(evento.getByText("Sin evento")).toBeVisible()
  await expect
    .poll(async () => (await pool.query("select fuente_id, anio from public.materiales where id = $1", [id])).rows[0])
    .toEqual({ fuente_id: null, anio: 2025 })
})
