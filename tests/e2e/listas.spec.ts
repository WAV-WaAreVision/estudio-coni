import { expect, type Page, test } from "@playwright/test"
import { CONI, pool } from "../integration/db"
import { bloquearRedExterna } from "./ayudas"
import {
  cambiarComoConi,
  type EscenaDeListas,
  FRASE_EN_OTRA,
  FRASE_PARA_ASIGNAR,
  FRASE_QUE_NO_CALZA,
  limpiarListas,
  revisarSinBarraEncima,
  sembrarListas,
} from "./listas-escena"

let escena: EscenaDeListas

const RECARGA = "La lista cambió mientras la editabas. Recarga la página."

const fila = (page: Page, etiqueta: string) =>
  page.getByRole("listitem").filter({ has: page.getByText(etiqueta, { exact: true }) })
const banner = (page: Page) => page.getByRole("region", { name: "Cambios sin publicar" })

const marcaDe = async (id: string) =>
  (await pool.query("select valor, origen from public.afirmacion_marcas where id = $1", [id])).rows[0]

const vigenteDe = async (lista: string, red = "todas") =>
  (
    await pool.query<{ id: number }>(
      "select id from public.versiones_de_vocabulario where lista = $1 and red = $2 and estado = 'vigente'",
      [lista, red],
    )
  ).rows[0]?.id

const retirarDetrasDeEscena = (motivo: string) =>
  cambiarComoConi(
    "gancho",
    "todas",
    (valores) => ({
      valores: valores.map((v) => (v.valor === "detras_de_escena" ? { ...v, retirado: true } : v)),
      cambios: [{ accion: "retira", valor: "detras_de_escena", destino: null }],
    }),
    { motivo },
  )

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  escena = await sembrarListas()
})

test.afterEach(limpiarListas)

test("Coni adds a value, fuses two, retires one and publishes the list", async ({ page }) => {
  await page.goto("/ajustes")
  await page.getByRole("link", { name: /^Listas de etiquetas/ }).click()
  await expect(page).toHaveURL(/\/ajustes\/listas$/)
  await expect(page.getByRole("heading", { level: 1, name: "Listas de etiquetas" })).toBeVisible()
  expect(await revisarSinBarraEncima(page, "listas en el celular")).toEqual([])
  await page.getByRole("link", { name: /^Dolor en LinkedIn/ }).click()
  await expect(page.getByRole("heading", { level: 1, name: "Dolor en LinkedIn" })).toBeVisible()
  await page.waitForLoadState("networkidle")

  await page.getByRole("button", { name: "Agregar valor" }).click()
  const agregar = page.getByRole("form", { name: "Agregar valor" })
  await agregar.getByLabel("Nombre").fill("Salud mental en el trabajo")
  await agregar.getByLabel("Descripción").fill("Ansiedad o agotamiento en los equipos.")
  await agregar.getByRole("button", { name: "Agregar a los cambios" }).click()
  await expect(banner(page)).toContainText("Agrega «Salud mental en el trabajo».")

  const resistencia = fila(page, "Resistencia o miedo en los equipos")
  await resistencia.getByRole("button", { name: "Fusionar con…" }).click()
  await resistencia
    .getByLabel("Fusionar «Resistencia o miedo en los equipos» con")
    .selectOption({ label: "Liderar con incertidumbre" })
  await resistencia.getByRole("button", { name: "Fusionar", exact: true }).click()
  await expect(banner(page)).toContainText(
    "Fusiona «Resistencia o miedo en los equipos» con «Liderar con incertidumbre».",
  )

  const temor = fila(page, "Temor a ser juzgada por usar IA")
  await temor.getByRole("button", { name: "Retirar" }).click()
  await temor.getByRole("button", { name: "Retirar" }).click()
  await expect(banner(page)).toContainText("Retira «Temor a ser juzgada por usar IA».")
  expect(await revisarSinBarraEncima(page, "lista con cambios sin publicar en el celular")).toEqual([])

  await banner(page).getByLabel("Motivo").fill("Ordenar los dolores de LinkedIn")
  await banner(page).getByRole("button", { name: "Publicar" }).click()
  await expect(banner(page).getByText(/¿Publico estos cambios\?/)).toBeVisible()
  await banner(page).getByRole("button", { name: "Publicar" }).click()
  await expect(banner(page)).toHaveCount(0)
  await expect(fila(page, "Temor a ser juzgada por usar IA")).toContainText("retirado")
  await expect(fila(page, "Salud mental en el trabajo")).toBeVisible()

  const marca = await pool.query(
    "select valor, origen from public.afirmacion_marcas where afirmacion_id = $1 and marca = 'problema' and red = 'linkedin'",
    [escena.nueva],
  )
  expect(marca.rows).toEqual([{ valor: "liderar_incertidumbre", origen: "extraccion" }])
  const registro = await pool.query(
    "select accion, antes, despues, por_que from public.correcciones_de_etiqueta where afirmacion_id = $1 and campo = 'problema'",
    [escena.nueva],
  )
  expect(registro.rows).toEqual([
    {
      accion: "fusiona",
      antes: "resistencia_miedo",
      despues: "liderar_incertidumbre",
      por_que: "Fusión al publicar la lista dolor de linkedin",
    },
  ])
  const vigente = await pool.query(
    "select motivo, aprobada_por from public.versiones_de_vocabulario where lista = 'dolor' and red = 'linkedin' and estado = 'vigente'",
  )
  expect(vigente.rows).toEqual([{ motivo: "Ordenar los dolores de LinkedIn", aprobada_por: CONI }])
})

test("goes back to the previous version from the history", async ({ page }) => {
  await retirarDetrasDeEscena("Casi no sale")
  await page.goto("/ajustes/listas/gancho")
  await expect(fila(page, "Detrás de escena")).toContainText("retirado")
  await page.getByRole("link", { name: "Historial", exact: true }).click()
  await expect(page.getByRole("heading", { level: 1, name: "Historial de Tipo de gancho" })).toBeVisible()
  await expect(page.getByRole("listitem").filter({ hasText: "Casi no sale" })).toContainText("Vigente")
  // The starting version is found by its motivo.
  const inicial = page.getByRole("listitem").filter({ hasText: "Cambio 6: fórmulas de los manuales de Coni" })
  await page.waitForLoadState("networkidle")
  await inicial.getByRole("button", { name: "Volver a esta versión" }).click()
  await expect(inicial).toContainText("Vuelve «Detrás de escena».")
  await expect(inicial).toContainText("Las etiquetas que una fusión movió quedan donde están.")
  expect(await revisarSinBarraEncima(page, "historial en el celular")).toEqual([])
  await inicial.getByRole("button", { name: "Volver a esta versión" }).click()
  await expect(inicial).toContainText("Vigente")
  const { rows } = await pool.query(
    "select nombre from public.versiones_de_vocabulario where lista = 'gancho' and estado = 'vigente'",
  )
  expect(rows).toEqual([{ nombre: "Lista de partida" }])
})

test("creates a value from Lo que no calzó and its mark moves when the list is published", async ({ page }) => {
  await page.goto("/ajustes/listas")
  await page.getByRole("link", { name: /^Lo que no calzó/ }).click()
  await expect(page.getByRole("heading", { level: 1, name: "Lo que no calzó" })).toBeVisible()
  await page.waitForLoadState("networkidle")
  const grupo = page.getByRole("region", { name: "Dolor en Instagram" })
  await expect(grupo.getByText("Problema en Instagram · Por qué: ningún dolor de Instagram")).toBeVisible()
  await grupo.getByRole("checkbox", { name: FRASE_QUE_NO_CALZA }).check()
  expect(await revisarSinBarraEncima(page, "lo que no calzó en el celular")).toEqual([])
  await grupo.getByRole("button", { name: "Crear valor" }).click()
  const formulario = grupo.getByRole("form", { name: "Crear valor" })
  await expect(formulario.getByLabel("Nombre")).toHaveValue(FRASE_QUE_NO_CALZA)
  await formulario.getByRole("button", { name: "Agregar a los cambios" }).click()

  await expect(page).toHaveURL(/\/ajustes\/listas\/dolor-instagram$/)
  await expect(banner(page)).toContainText(
    `Agrega «${FRASE_QUE_NO_CALZA}». 1 etiqueta de Lo que no calzó pasa a este valor.`,
  )
  // Until it is published, the mark stays in Otro.
  expect(await marcaDe(escena.otro)).toEqual({ valor: "otro", origen: "extraccion" })
  await page.waitForLoadState("networkidle")
  await banner(page).getByLabel("Motivo").fill("Salud mental materna")
  await banner(page).getByRole("button", { name: "Publicar" }).click()
  await banner(page).getByRole("button", { name: "Publicar" }).click()
  await expect(banner(page)).toHaveCount(0)

  expect(await marcaDe(escena.otro)).toEqual({ valor: "depresion_posparto_y_ansiedad_de_crianza", origen: "coni" })
  await page.goto("/ajustes/listas/no-calzo")
  await expect(page.getByRole("checkbox", { name: FRASE_QUE_NO_CALZA })).toHaveCount(0)
  await expect(page.getByRole("checkbox", { name: FRASE_PARA_ASIGNAR })).toBeVisible()
  // Inicio shows nothing new (spec 6d).
  await page.goto("/")
  await expect(page.getByText("Lo que no calzó")).toHaveCount(0)
})

test("assigns a mark that did not fit to a value, keeps another in Otra and opens its idea", async ({ page }) => {
  const destino = (
    await pool.query<{ etiqueta: string }>(
      `select v->>'etiqueta' as etiqueta from public.versiones_de_vocabulario, jsonb_array_elements(valores) v
        where lista = 'dolor' and red = 'instagram' and estado = 'vigente' and v->>'valor' = 'techo_profesional'`,
    )
  ).rows[0]?.etiqueta
  if (!destino) throw new Error("Falta el valor techo_profesional")
  await page.goto("/ajustes/listas/no-calzo")
  await expect(page.getByRole("heading", { level: 1, name: "Lo que no calzó" })).toBeVisible()
  await page.waitForLoadState("networkidle")

  const dolor = page.getByRole("region", { name: "Dolor en Instagram" })
  await dolor.getByRole("checkbox", { name: FRASE_PARA_ASIGNAR }).check()
  await expect(dolor.getByText("1 etiqueta elegida")).toBeVisible()
  await dolor.getByRole("button", { name: "Asignar a…" }).click()
  await dolor.getByLabel("Asignar a…").selectOption({ label: destino })
  await expect(dolor.getByText(`¿Paso 1 etiqueta a «${destino}»?`)).toBeVisible()
  expect(await revisarSinBarraEncima(page, "asignar lo que no calzó en el celular")).toEqual([])
  await dolor.getByRole("button", { name: "Asignar", exact: true }).click()
  await expect(dolor.getByRole("checkbox", { name: FRASE_PARA_ASIGNAR })).toHaveCount(0)
  expect(await marcaDe(escena.paraAsignar)).toEqual({ valor: "techo_profesional", origen: "coni" })

  const emocion = page.getByRole("region", { name: "Emoción" })
  await emocion.getByRole("checkbox", { name: FRASE_EN_OTRA }).check()
  await emocion.getByRole("button", { name: "Otra está bien" }).click()
  await expect(emocion.getByText("¿Dejas 1 etiqueta en Otra?")).toBeVisible()
  await emocion.getByRole("button", { name: "Otra está bien" }).click()
  await expect(page.getByRole("region", { name: "Emoción" })).toHaveCount(0)
  expect(await marcaDe(escena.otra)).toEqual({ valor: "otra", origen: "coni" })

  const texto = (
    await pool.query<{ texto: string }>("select texto from public.afirmaciones where id = $1", [escena.nueva])
  ).rows[0]?.texto
  if (!texto) throw new Error("Falta la idea nueva")
  await page.getByRole("link", { name: `Ver la idea: ${texto}` }).click()
  await expect(page).toHaveURL(new RegExp(`/${escena.nueva}$`))
  await expect(page.getByText(texto).first()).toBeVisible()
})

test("asks to reload when another page changed the draft, before a change and before publishing", async ({
  page,
  context,
}) => {
  const otra = await context.newPage()
  await bloquearRedExterna(otra)
  await page.goto("/ajustes/listas/gancho")
  await otra.goto("/ajustes/listas/gancho")
  await page.waitForLoadState("networkidle")
  await otra.waitForLoadState("networkidle")

  // The other page retires one value; this one still shows the list with no changes.
  await fila(otra, "Mito").getByRole("button", { name: "Retirar" }).click()
  await fila(otra, "Mito").getByRole("button", { name: "Retirar" }).click()
  await expect(banner(otra)).toContainText("Retira «Mito».")
  const filaDeEscena = fila(page, "Escena")
  await filaDeEscena.getByRole("button", { name: "Retirar" }).click()
  await filaDeEscena.getByRole("button", { name: "Retirar" }).click()
  await expect(filaDeEscena.getByText(RECARGA)).toBeVisible()
  await expect(banner(otra)).toBeVisible()

  // Both pages now show the draft with one change; the other one adds a second.
  await page.reload()
  await expect(banner(page)).toContainText("Retira «Mito».")
  await page.waitForLoadState("networkidle")
  await otra.reload()
  await otra.waitForLoadState("networkidle")
  await fila(otra, "Confesión").getByRole("button", { name: "Retirar" }).click()
  await fila(otra, "Confesión").getByRole("button", { name: "Retirar" }).click()
  await expect(banner(otra)).toContainText("Retira «Confesión».")

  const vigente = await vigenteDe("gancho")
  await banner(page).getByLabel("Motivo").fill("Lo que vi")
  await banner(page).getByRole("button", { name: "Publicar" }).click()
  await banner(page).getByRole("button", { name: "Publicar" }).click()
  await expect(banner(page).getByText(RECARGA)).toBeVisible()
  expect(await vigenteDe("gancho")).toBe(vigente)

  await page.reload()
  await expect(banner(page)).toContainText("Retira «Confesión».")
  await page.waitForLoadState("networkidle")
  await banner(page).getByLabel("Motivo").fill("Lo que vi")
  await banner(page).getByRole("button", { name: "Publicar" }).click()
  await banner(page).getByRole("button", { name: "Publicar" }).click()
  await expect(banner(page)).toHaveCount(0)
  expect(await vigenteDe("gancho")).not.toBe(vigente)
  await otra.close()
})

test("the history says to publish or discard first while the list has a draft", async ({ page }) => {
  await retirarDetrasDeEscena("Casi no sale")
  await cambiarComoConi(
    "gancho",
    "todas",
    (valores) => ({
      valores: valores.map((v) => (v.valor === "mito" ? { ...v, retirado: true } : v)),
      cambios: [{ accion: "retira", valor: "mito", destino: null }],
    }),
    { soloBorrador: true },
  )
  await page.goto("/ajustes/listas/gancho/historial")
  await expect(
    page.getByText("Publica o descarta los cambios sin publicar antes de volver a otra versión."),
  ).toBeVisible()
  await expect(page.getByRole("button", { name: "Volver a esta versión" })).toHaveCount(0)
})
