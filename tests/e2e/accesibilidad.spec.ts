import { readFileSync } from "node:fs"
import { join } from "node:path"
import AxeBuilder from "@axe-core/playwright"
import { expect, type Page, test } from "@playwright/test"
import { TEXTO_NO_ESCRIBI, TEXTO_NO_TERMINE, TEXTO_VIDEO_DETENIDO } from "@/app/(app)/guion/[id]/textos"
import { TEXTO_ARMADO } from "@/lib/diseno/deslizador"
import { TEXTO_LIMITE } from "@/lib/presupuesto/limite"
import { TEXTO_SIN_VOZ } from "@/lib/produccion/voz"
import { pool } from "../integration/db"
import {
  ajustarPieza,
  marcarPublicacion,
  moverHoraAprobada,
  quitarPublicacion,
  sembrarIdea,
  sembrarPieza,
  vaciarPiezasEIdeas,
} from "../integration/siembra"
import {
  abrirDesplegable,
  alerta,
  bloquearRedExterna,
  conectarLinkedin,
  configurarServicios,
  conLetraGrande,
  desconectarLinkedin,
  limpiarPresupuesto,
  simularMedios,
} from "./ayudas"
import {
  FUENTES,
  lineaDeFuenteDe,
  PIEZAS,
  sembrarCarruselDeEscena,
  sembrarEscena,
  sembrarPiezaDeEscena,
} from "./escena"
import { publicarPaginaDeIa, quitarPaginaDeIa, TEXTO_DE_PRUEBA } from "./pagina-de-ia"

test("the app text is set in Geist, one family", async ({ page }) => {
  await page.goto("/")
  const familia = await page.evaluate(() => getComputedStyle(document.body).fontFamily)
  expect(familia).toMatch(/Geist/i)
  expect(familia).not.toMatch(/Hanken|Young/i)
  // The approx sign is in the npm Geist and not in the Google subset (brandkit section 4).
  const cargada = await page.evaluate(async () => {
    await document.fonts.ready
    return [...document.fonts].some((f) => /geist/i.test(f.family) && f.status === "loaded")
  })
  expect(cargada).toBe(true)
})

test("the app stays light even when the phone is in dark mode (light only)", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" })
  await page.goto("/")
  const fondo = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  expect(fondo).toBe("rgb(235, 235, 234)") // #ebebea, piedra
  const esquema = await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)
  expect(esquema).toBe("light")
})

// Light only: there is no dark theme to audit.
async function rutas(): Promise<string[]> {
  const { guion, video } = await sembrarEscena()
  // /l/ia is a 404 until something is published (D7).
  await publicarPaginaDeIa(TEXTO_DE_PRUEBA)
  return [
    "/",
    "/ideas",
    "/calendario",
    "/calendario?vista=agenda",
    "/calendario?vista=ritmo",
    "/metricas",
    "/ajustes",
    "/ajustes/cuentas",
    "/ajustes/datos-personales",
    "/ajustes/pagina-de-ia",
    "/ajustes/presupuesto",
    `/guion/${guion}`,
    `/video/${video}`,
    "/l",
    "/l/ia",
  ]
}

/**
 * Gate 1 folds its editor (and the LinkedIn text under "Más opciones") and gate 2 folds its options: a folded control is skipped by axe and by the
 * size audit, so both open them first to measure the script and caption fields, "Guardar cambios", "Pedir cambios" and
 * the rest.
 */
async function abrirPliegues(page: Page, ruta: string): Promise<void> {
  if (ruta.startsWith("/video/")) {
    // Gate 2: the destinations, the zones and "Regrabar video" sit in "Más opciones"; "Cambiar" opens the dates.
    await abrirDesplegable(page, "Más opciones")
    await page.getByRole("button", { name: "Cambiar" }).click()
    await expect(page.getByRole("radio").first()).toBeVisible()
    return
  }
  if (ruta === "/") {
    await abrirPlieguesDeInicio(page)
    return
  }
  if (ruta === "/ideas") {
    // Descartar and "Escribir una idea mía" fold under "Más", beside the card.
    await abrirDesplegable(page, "Más")
    return
  }
  if (ruta === "/ajustes") {
    // WAV's accounts fold under "Para WAV".
    await abrirDesplegable(page, "Para WAV")
    return
  }
  if (ruta === "/metricas") {
    // LinkedIn's manual form folds under "Más opciones".
    await abrirDesplegable(page, "Más opciones")
    return
  }
  if (!ruta.startsWith("/guion/")) return
  await abrirDesplegable(page, "Editar el guion")
  await expect(page.getByRole("button", { name: "Guardar cambios" })).toBeVisible()
  // Without a LinkedIn text there is no "Más opciones" to open.
  if ((await page.locator("summary", { hasText: "Más opciones" }).count()) > 0)
    await abrirDesplegable(page, "Más opciones")
}

/** Inicio folds the week's ideas and the consultations: a folded control is skipped by axe and by the size audit. */
async function abrirPlieguesDeInicio(page: Page): Promise<void> {
  await abrirDesplegable(page, "Elegir ideas de la semana")
  await abrirDesplegable(page, "Consultas")
  await expect(page.getByRole("button", { name: "Llegó una consulta" })).toBeVisible()
}

test.beforeEach(async ({ page }) => {
  // The idea card fades in: axe would read the colours halfway. Reduced motion is also a real way to use the app.
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  await configurarServicios()
  await simularMedios(page)
})

test.afterAll(quitarPaginaDeIa)

test("every screen passes WCAG 2.x AA", async ({ page }) => {
  // Tall enough that the sticky bottom bar never covers content while axe measures target sizes (it depends on scroll).
  await page.setViewportSize({ width: 390, height: 2600 })
  expect(await auditar(page, await rutas())).toEqual([])
})

/** axe on each route with its folds open; `antes` runs after each load (large text). */
async function auditar(page: Page, lista: string[], antes?: (page: Page) => Promise<void>): Promise<string[]> {
  const hallazgos: string[] = []
  for (const ruta of lista) {
    await page.goto(ruta)
    if (antes) await antes(page)
    await abrirPliegues(page, ruta)
    hallazgos.push(...(await hallazgosDeAxe(page, ruta)))
  }
  return hallazgos
}

/** The states v6 draws that the scene does not: a voice that failed, Inicio with failures and a missed time. */
async function estadosNuevos(): Promise<string[]> {
  const { video } = await sembrarEscena()
  const fallaDeVoz = await sembrarPiezaDeEscena("guion_por_aprobar", PIEZAS.conFalla)
  await ajustarPieza(fallaDeVoz, { audio_id: null, explicacion: TEXTO_SIN_VOZ })
  await ajustarPieza(video, { explicacion: "La hora aprobada pasó sin publicarse. Elige una nueva fecha." })
  await pool.query("delete from public.avisos")
  return ["/", `/guion/${fallaDeVoz}`]
}

// Lote 7: the disconnect disclosure of Cuentas is audited by the Lote 6 test below, with LinkedIn connected.
test("the new states pass WCAG 2.x AA: a failed voice, an empty wallet, Inicio with failures", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 2600 })
  const hallazgos = await auditar(page, await estadosNuevos())

  await configurarServicios({ heygenSaldo: 0 })
  const { guion } = await sembrarEscena()
  hallazgos.push(...(await auditar(page, [`/guion/${guion}`])))
  expect(hallazgos).toEqual([])
})

test("the source line on the idea card and at gate 1 passes WCAG 2.x AA", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 2600 })
  const { guion } = await sembrarEscena()
  for (const ruta of ["/ideas", `/guion/${guion}`]) {
    await page.goto(ruta)
    await expect(page.getByText(lineaDeFuenteDe(FUENTES.stanford), { exact: true })).toBeVisible()
  }
  expect(await auditar(page, ["/ideas", `/guion/${guion}`])).toEqual([])
})

test("every screen passes WCAG 2.x AA at large text", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 2600 })
  expect(await auditar(page, await rutas(), conLetraGrande)).toEqual([])
})

test("every screen passes WCAG 2.x AA with more contrast, and the new states too", async ({ page }) => {
  await page.emulateMedia({ contrast: "more", reducedMotion: "reduce" })
  await page.setViewportSize({ width: 390, height: 2600 })
  const hallazgos = await auditar(page, await rutas())
  hallazgos.push(...(await auditar(page, await estadosNuevos())))
  expect(hallazgos).toEqual([])
})

test("more contrast outlines the raised controls and turns the quiet text to ink", async ({ page }) => {
  await page.emulateMedia({ contrast: "more", reducedMotion: "reduce" })
  await sembrarEscena()
  await page.goto("/ajustes")
  await abrirDesplegable(page, "Para WAV")
  await expect(page.getByRole("link", { name: "Cuentas conectadas" })).toBeVisible()
  // Computed colours, not the custom property: the contrast block declares --apagado as var(--tinta).
  const { contorno, colorApagado, colorTinta } = await page.evaluate(() => {
    const control = document.querySelector<HTMLElement>(".shadow-relieve")
    const muestra = document.createElement("span")
    muestra.className = "text-apagado"
    const referencia = document.createElement("span")
    referencia.className = "text-tinta"
    document.body.append(muestra, referencia)
    return {
      contorno: control ? getComputedStyle(control).outlineStyle : "sin control",
      colorApagado: getComputedStyle(muestra).color,
      colorTinta: getComputedStyle(referencia).color,
    }
  })
  expect(contorno).toBe("solid")
  expect(colorApagado).toBe(colorTinta)
})

/** The visible controls smaller than 44 x 44 on the page as it is. */
function controlesChicos(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLElement>(
        "a[href], button, [role=slider], [role=switch], input:not([type=hidden]), select, summary",
      ),
    ]
      .filter((el) => el.offsetParent !== null && !el.closest("[aria-hidden=true], [data-en-linea]"))
      // A native input that is invisible or covers its row is measured through its label: the label is the target.
      .map((el) => ({ el, caja: (el.closest("label") ?? el).getBoundingClientRect() }))
      .filter(({ caja }) => caja.width < 44 || caja.height < 44)
      .map(
        ({ el, caja }) =>
          `${el.tagName} "${el.textContent?.trim().slice(0, 30) || el.getAttribute("aria-label")}" ${Math.round(caja.width)}x${Math.round(caja.height)}`,
      ),
  )
}

test("every control on every screen is at least 44 x 44", async ({ page }) => {
  const hallazgos: string[] = []
  for (const ruta of await rutas()) {
    await page.goto(ruta)
    await abrirPliegues(page, ruta)
    const chicos = await controlesChicos(page)
    hallazgos.push(...chicos.map((chico) => `${ruta}: ${chico}`))
  }
  expect(hallazgos).toEqual([])
})

const BASE = JSON.parse(readFileSync(join(__dirname, "..", "fixtures", "coni.config.json"), "utf-8"))
const LOOK = { avatar_id: "look-a", nombre: "Estudio", imagen: "avatares/look-a.png" }

async function hallazgosDeAxe(page: Page, estado: string): Promise<string[]> {
  // The frame of the video is the user's footage: its contrast is not the app's.
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .exclude("video")
    .analyze()
  return violations.map((v) => `${estado}: ${v.id} ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)
}

// Amendment 1: the states the Soft UI kit adds (Lote 2 on), opened before axe reads them. Later lotes add theirs here.
test("the states the Soft UI kit adds pass WCAG 2.x AA: sign, undo window, failures and the toast", async ({
  page,
}) => {
  // The undo window lasts 8 s and is read twice, open and closed.
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 390, height: 2600 })
  const { guion } = await sembrarEscena()
  const {
    rows: [anterior],
  } = await pool.query<{ produccion: unknown }>("select produccion from public.ajustes limit 1")
  await pool.query("update public.ajustes set produccion = $1::jsonb", [
    JSON.stringify({ ...BASE, heygen: { ...BASE.heygen, avatares: [LOOK] } }),
  ])
  try {
    const hallazgos: string[] = []

    // Gate 1 with the track armed by a first tap: the thumb at the end and the trail in --firma-rastro.
    await page.goto(`/guion/${guion}`)
    await page.getByRole("radio", { name: LOOK.nombre }).locator("xpath=ancestor::label").click()
    await page.getByRole("button", { name: "Escuchar la voz" }).click()
    await expect(page.getByText("La escuchaste completa")).toBeVisible({ timeout: 15_000 })

    // Gate 1 with the editor open and the "Pedir cambios" confirm asked.
    await abrirDesplegable(page, "Editar el guion")
    await page.getByRole("button", { name: "Pedir cambios" }).click()
    await expect(page.getByRole("button", { name: "Sí, pedir cambios" })).toBeVisible()
    hallazgos.push(...(await hallazgosDeAxe(page, "pedir cambios")))
    await page.getByRole("button", { name: "Volver", exact: true }).click()

    // Gate 1 with the discard question open (decision P2 of the carousels part 2 plan), then closed again.
    await page.getByRole("button", { name: "Descartar esta pieza" }).click()
    await expect(page.getByRole("button", { name: "Sí, descartar" })).toBeVisible()
    hallazgos.push(...(await hallazgosDeAxe(page, "descartar en la puerta 1")))
    await page.getByRole("button", { name: "Cancelar" }).click()

    const pista = page.getByRole("slider", { name: "Desliza para firmar" })
    await expect(pista).toHaveAttribute("aria-disabled", "false")
    await pista.click()
    await expect(pista).toHaveAttribute("aria-valuetext", TEXTO_ARMADO)
    hallazgos.push(...(await hallazgosDeAxe(page, "firma armada")))

    // Signing (from the keyboard: the armed tap may have lapsed while axe read) opens the undo window, an <output>
    // holding the focused "Deshacer"; then the recording going on.
    await pista.focus()
    await page.keyboard.press("End")
    await page.waitForURL(/\?firmada=\d+$/)
    await expect(page.getByRole("button", { name: "Deshacer" })).toBeFocused()
    hallazgos.push(...(await hallazgosDeAxe(page, "ventana de deshacer")))
    await expect(page.getByText("Estoy grabando tu video.")).toBeVisible({ timeout: 15_000 })
    await expect(page.getByRole("button", { name: "Deshacer" })).toHaveCount(0)
    hallazgos.push(...(await hallazgosDeAxe(page, "ventana cerrada")))

    // A video that failed: the large error block with its one way forward and the quiet discard.
    const fallida = await sembrarPieza("en_render", {
      estado: "error_produccion",
      estado_antes_del_error: "en_render",
      explicacion: "HeyGen no pudo terminar el video",
    })
    await page.goto(`/guion/${fallida}`)
    await expect(page.getByText(TEXTO_NO_TERMINE)).toBeVisible()
    hallazgos.push(...(await hallazgosDeAxe(page, "error de produccion")))

    // A script that could not be written, with the destructive confirm of the discard asked.
    const sinGuion = await sembrarPieza("guion_en_proceso", { explicacion: "Claude no respondió a tiempo." })
    await page.goto(`/guion/${sinGuion}`)
    await expect(page.getByText(TEXTO_NO_ESCRIBI)).toBeVisible()
    await page.getByRole("button", { name: "Descartar esta pieza" }).click()
    await expect(page.getByRole("button", { name: "Sí, descartar" })).toBeVisible()
    hallazgos.push(...(await hallazgosDeAxe(page, "guion sin escribir")))

    // A render stopped with a reason.
    const detenida = await sembrarPieza("en_render", { explicacion: TEXTO_LIMITE })
    await page.goto(`/guion/${detenida}`)
    await expect(page.getByText(TEXTO_VIDEO_DETENIDO)).toBeVisible()
    hallazgos.push(...(await hallazgosDeAxe(page, "video detenido")))

    // The toast, portalled to <body>, above the bottom nav.
    await page.goto("/")
    await abrirDesplegable(page, "Consultas")
    await page.getByRole("button", { name: "Llegó una consulta" }).click()
    await expect(page.getByRole("status").filter({ hasText: /^Anotada\./ })).toBeVisible()
    hallazgos.push(...(await hallazgosDeAxe(page, "aviso")))

    expect(hallazgos).toEqual([])
  } finally {
    await pool.query("update public.ajustes set produccion = $1::jsonb", [JSON.stringify(anterior?.produccion ?? {})])
  }
})

// Lote 5: Inicio with a failure (the large block holds the one primary), a signable piece (the card) and both folds open.
test("Inicio with a failure, a piece to sign and its folds open passes WCAG 2.x AA", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 2600 })
  await sembrarEscena()
  await sembrarPieza("en_render", {
    estado: "error_produccion",
    estado_antes_del_error: "en_render",
    explicacion: "HeyGen no pudo terminar el video",
  })
  await page.goto("/")
  // Scoped: Next's route announcer is an alert too once the app hydrates.
  await expect(page.getByRole("region", { name: "Necesita atención" }).getByRole("alert")).toContainText(
    "No pude terminar el video.",
  )
  await abrirPlieguesDeInicio(page)
  expect(await hallazgosDeAxe(page, "inicio con falla")).toEqual([])
})

// Lote 6: Cuentas with LinkedIn connected, its danger disclosure and a key's "Más opciones" open.
test("Cuentas with LinkedIn connected and its folds open passes WCAG 2.x AA", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 2600 })
  await sembrarEscena()
  await conectarLinkedin()
  // A stored key folds "Cambiar la llave" under its "Más opciones"; a missing one shows "Agregar la llave" instead.
  await pool.query("delete from vault.secrets where name = 'heygen'")
  await pool.query("select vault.create_secret('llave-de-heygen-e2e', 'heygen')")
  try {
    await page.goto("/ajustes/cuentas")
    await abrirDesplegable(page, "Desconectar LinkedIn")
    await expect(page.getByRole("button", { name: "Sí, desconectar" })).toBeVisible()
    await abrirDesplegable(page, "Más opciones")
    await expect(page.getByRole("button", { name: /^Cambiar la llave de / }).first()).toBeVisible()
    expect(await hallazgosDeAxe(page, "cuentas con pliegues")).toEqual([])
  } finally {
    await pool.query("delete from vault.secrets where name = 'heygen'")
    await desconectarLinkedin()
  }
})

// Change 12a: Presupuesto at the limit with Reactivar open and a limit refused for being under the month's spend.
test("Presupuesto with Reactivar open and a refused limit passes WCAG 2.x AA", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 2600 })
  await limpiarPresupuesto()
  await pool.query(
    "insert into public.gastos (proveedor, paso, mes, estimado_usd, real_usd, estado, clave) values ('heygen', 'e2e', date_trunc('month', now() at time zone 'America/Santiago')::date, 80, 80, 'confirmado', 'e2e-accesibilidad-reactivar')",
  )
  try {
    await page.goto("/ajustes/presupuesto")
    await page.getByRole("button", { name: "Reactivar" }).click()
    await page.getByLabel("Tu límite de este mes", { exact: true }).fill("70")
    await page.getByRole("button", { name: "Confirmar" }).click()
    await expect(alerta(page, "Ese límite no alcanza: ya gastaste US$ 80,00 este mes. Elige uno mayor.")).toBeVisible()
    expect(await hallazgosDeAxe(page, "presupuesto reactivar")).toEqual([])
  } finally {
    await limpiarPresupuesto()
  }
})

// Part 3: Métricas with a LinkedIn post pending, the importer and the manual form open, a manual upload, and Ritmo before the first publication.
test("Métricas with LinkedIn, the importer and the manual form open, and the empty Ritmo, pass WCAG 2.x AA", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 2600 })
  await vaciarPiezasEIdeas()
  const post = await sembrarPieza("publicado", { titulo: "Lo que firma un modelo" })
  await quitarPublicacion(post, "instagram")
  await marcarPublicacion(post, "linkedin")
  // The flow approves for tomorrow; a pending post must already be out.
  await moverHoraAprobada(post, new Date(Date.now() - 2 * 86_400_000).toISOString())
  await sembrarPieza("publicado_a_mano", { titulo: "Subido a mano" })

  await page.goto("/metricas")
  await abrirDesplegable(page, "Más opciones")
  await expect(page.getByLabel("Impresiones de Lo que firma un modelo")).toBeVisible()
  const metricas = await hallazgosDeAxe(page, "metricas con linkedin")

  await vaciarPiezasEIdeas()
  await page.goto("/calendario?vista=ritmo")
  await expect(page.getByRole("link", { name: "Cambiar días y hora" })).toBeVisible()
  const ritmo = await hallazgosDeAxe(page, "ritmo vacio")

  expect([...metricas, ...ritmo]).toEqual([])
})

// Part 4: the batch bar with the motive choice open, the undo toast, the cap question, and the Agenda with a
// proposal and Cambiar open.
test("the batch mode, its undo, the cap question and the Agenda with proposals pass WCAG 2.x AA", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 1600 })
  await vaciarPiezasEIdeas()
  for (const gancho of [
    "Primera idea del lote",
    "Segunda idea del lote",
    "Tercera idea del lote",
    "Cuarta idea del lote",
  ])
    await sembrarIdea({ gancho })

  await page.goto("/ideas")
  await page.getByRole("button", { name: "Elegir varias" }).click()
  await page.getByRole("checkbox", { name: /Primera idea del lote/ }).check()
  await page.getByRole("checkbox", { name: /Segunda idea del lote/ }).check()
  await page.getByRole("button", { name: "Descartar (2)" }).click()
  const motivos = await hallazgosDeAxe(page, "lote con motivos")
  await page.getByRole("button", { name: "Repetida" }).click()
  await expect(page.getByRole("button", { name: "Deshacer" })).toBeVisible()
  const deshacer = await hallazgosDeAxe(page, "lote deshacer")

  await page.getByRole("checkbox", { name: /Tercera idea del lote/ }).check()
  await page.getByRole("checkbox", { name: /Cuarta idea del lote/ }).check()
  await pool.query("update public.ajustes set tope_mensual_usd = 1.5, limite_duro_usd = 1.5")
  try {
    await page.getByRole("button", { name: "Hacer los guiones (2)" }).click()
    await expect(page.getByText("Alcanza para 1 este mes. ¿Hago ese?")).toBeVisible()
  } finally {
    await pool.query("update public.ajustes set tope_mensual_usd = 40, limite_duro_usd = null")
    await pool.query("delete from public.limites_del_mes")
  }
  const tope = await hallazgosDeAxe(page, "lote tope")

  await sembrarPieza("guion_por_aprobar", { titulo: "Pieza con propuesta" })
  await page.goto("/calendario?vista=agenda")
  await page.getByRole("button", { name: "Repartir fechas" }).click()
  await page.getByRole("button", { name: "Cambiar la fecha de Pieza con propuesta" }).click()
  await expect(page.getByRole("group", { name: "¿Qué otro día?" })).toBeVisible()
  const agenda = await hallazgosDeAxe(page, "agenda con propuestas")

  expect([...motivos, ...deshacer, ...tope, ...agenda]).toEqual([])
})

test("the carousel screens and the format choice pass WCAG 2.x AA, also at large text", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 2600 })
  await sembrarEscena()
  const porAprobar = await sembrarCarruselDeEscena("guion_por_aprobar")
  const firmado = await sembrarCarruselDeEscena("armando_carrusel")
  // `auditar` opens a reel's folds on every /guion/ address; a carousel has none of them, so its screens go as they are.
  const hallazgos: string[] = []
  for (const antes of [async () => {}, conLetraGrande]) {
    for (const ruta of [`/guion/${porAprobar}`, `/guion/${firmado}`]) {
      await page.goto(ruta)
      await antes(page)
      hallazgos.push(...(await hallazgosDeAxe(page, ruta)))
    }
  }
  expect(hallazgos).toEqual([])
  expect(await auditar(page, ["/ideas"])).toEqual([])
  expect(await auditar(page, ["/ideas"], conLetraGrande)).toEqual([])

  // The open folds, audited as they are (`auditar` goes to each address first).
  await page.goto(`/guion/${porAprobar}`)
  await abrirDesplegable(page, "Pedir cambio")
  expect(await hallazgosDeAxe(page, "carrusel con Pedir cambio abierto")).toEqual([])
  await page.goto("/ideas")
  await page.getByRole("radio", { name: "Carrusel de LinkedIn" }).check()
  expect(await hallazgosDeAxe(page, "idea con Carrusel de LinkedIn elegido")).toEqual([])
})

test("the carousel's render, gate 2, design change, upload and failure pass WCAG 2.x AA", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 2600 })
  await sembrarEscena()
  const estados = [
    "armando_carrusel",
    "carrusel_por_aprobar",
    "programado",
    "para_subir_a_mano",
    "publicado",
    "error_produccion",
  ] as const
  const rutas: string[] = []
  for (const estado of estados) rutas.push(`/guion/${await sembrarCarruselDeEscena(estado)}`)
  // `auditar` opens a reel's folds on every /guion/ address; a carousel has none of them, so its screens go as they are.
  const hallazgos: string[] = []
  for (const ruta of rutas) {
    await page.goto(ruta)
    hallazgos.push(...(await hallazgosDeAxe(page, ruta)))
  }
  const puerta2 = rutas[1] ?? ""
  await page.goto(puerta2)
  await expect(page.getByRole("img", { name: /^Lámina 1 de 6/ })).toBeVisible()
  await abrirDesplegable(page, "Pedir cambio")
  await page.getByRole("radio", { name: /El diseño/ }).check()
  hallazgos.push(...(await hallazgosDeAxe(page, "puerta 2 con El diseño abierto")))
  hallazgos.push(...(await controlesChicos(page)).map((chico) => `${puerta2}: ${chico}`))
  expect(hallazgos).toEqual([])
})
