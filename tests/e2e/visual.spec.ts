import { mkdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { expect, type Locator, type Page, test } from "@playwright/test"
import { instanteLocal } from "@/lib/dominio/fechas"
import { lunesDeLaSemana, sumarDias } from "@/lib/dominio/metricas"
import { claveDeToma } from "@/lib/dominio/voz"
import { huellaDelGuion, TEXTO_SIN_VOZ } from "@/lib/produccion/voz"
import { leerConfigProduccion } from "@/lib/proveedores/config"
import { pool } from "../integration/db"
import {
  ajustarPieza,
  leerFila,
  marcarPublicacion,
  moverHoraAprobada,
  proponerFecha,
  quitarPublicacion,
  sembrarIdea,
  vaciarPiezasEIdeas,
} from "../integration/siembra"
import {
  abrirDesplegable,
  bloquearRedExterna,
  conectarLinkedin,
  configurarServicios,
  conLetraGrande,
  desconectarLinkedin,
  simularMedios,
  TEXTO_LINKEDIN_VALIDO,
} from "./ayudas"
import {
  AUTORA,
  sembrarAutoresYTemas,
  sembrarBiblioteca,
  sembrarBorradores,
  sembrarSemana,
  TEMA_PRINCIPAL,
  TITULO_LISTO,
} from "./biblioteca-escena"
import {
  avatarYaVisto,
  conAngulo,
  IDEAS,
  PIEZAS,
  sembrarCarruselDeEscena,
  sembrarEscena,
  sembrarPiezaDeEscena,
  sembrarPublicadasConAngulo,
} from "./escena"

/**
 * 390 px captures of every screen, light only, for two jobs: the review sheet against the mockups (`pnpm comparar`,
 * which wants VISUAL_SHEET=1: device scale and no masks, to read) and the committed baselines every later run diffs
 * against (css scale, moving data masked). The app server reads the real clock, which a test cannot freeze: the masks
 * hide every element marked data-snapshot="varia" (dates, times, balances, durations, the month grid), and the month
 * grid is held at six rows whatever the month (`capturaDe`). The Agenda also moves with
 * the weekday (how many of this week's slots are left decides where every piece lands), so its two captures pin the
 * scene's dated pieces to next week's three slots and show only that week (`soloLaSemanaQueViene`).
 */
const PARA_LA_HOJA = Boolean(process.env.VISUAL_SHEET)
// VISUAL_FINALES=<folder> writes plain 390 px css PNGs of every screen there (no masks, no comparison) for review by eye.
const CARPETA_FINALES = process.env.VISUAL_FINALES

const BASE = JSON.parse(readFileSync(join(__dirname, "..", "fixtures", "coni.config.json"), "utf-8"))
const LOOKS = [
  { avatar_id: "look-a", nombre: "Estudio", imagen: "avatares/look-a.png" },
  { avatar_id: "look-b", nombre: "Terraza", imagen: "avatares/look-b.png" },
]
const CONFIG = { ...BASE, heygen: { ...BASE.heygen, avatares: LOOKS } }

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  await pool.query("delete from vault.secrets where name in ('anthropic', 'heygen', 'elevenlabs')")
  for (const nombre of ["anthropic", "heygen", "elevenlabs"]) {
    await pool.query("select vault.create_secret($1, $2)", [`llave-de-${nombre}-e2e`, nombre])
  }
  await pool.query("update public.ajustes set produccion = $1::jsonb", [JSON.stringify(CONFIG)])
  await configurarServicios()
  await simularMedios(page)
  await avatarYaVisto()
})

test.afterAll(async () => {
  await pool.query("delete from vault.secrets where name in ('anthropic', 'heygen', 'elevenlabs')")
})

// What moves with the real clock (relative dates, times, balances, durations) carries data-snapshot="varia" in the app.
// The mask is painted in the honda stone (--piedra-honda of app/globals.css) so it reads as a sunken tile.
const COLOR_DE_MASCARA = "#dcdcdb"

function mascaras(page: Page) {
  return [page.locator('[data-snapshot="varia"]')]
}

async function capturaDe(page: Page, nombre: string, ocultar: Locator[] = []) {
  // Ajustes streams its status block and its accounts behind Suspense: wait until the skeletons are gone.
  await page.waitForLoadState("networkidle")
  await expect(page.locator("output[aria-label^='Revisando']")).toHaveCount(0)
  await page.evaluate(() => document.fonts.ready)
  // A full-page capture would stop the sticky nav and bars halfway down (the idea's actions too): let them take their
  // place in the flow.
  await page.addStyleTag({
    content:
      "nav[aria-label='Secciones'], [data-barra-de-firma], [data-barra-de-lote], [data-barra-flotante] { position: static !important }",
  })
  if (!PARA_LA_HOJA && !CARPETA_FINALES) {
    // Inicio's week is masked, but a week across two months ("26 de octubre al 1 de noviembre") wraps under the
    // greeting and moves the whole screen: a fixed one-month week keeps the line the baseline was taken with.
    await page.evaluate(() => {
      for (const nodo of document.querySelectorAll('[data-snapshot="varia"]')) {
        if (nodo.childElementCount === 0 && nodo.textContent?.startsWith("Semana del ")) {
          nodo.textContent = "Semana del 5 al 11 de octubre"
        }
        // The scheduled reel publishes tomorrow: with large text a long weekday ("miércoles 28 · 10:00") wraps the
        // masked row to a second line. A fixed short date keeps the one line the baselines were taken with.
        if (nodo.childElementCount === 0 && nodo.textContent?.startsWith("Programado · ")) {
          nodo.textContent = "Programado · martes 6 · 10:00"
        }
      }
      // Gate 2 (reel or carousel) proposes her next free slot after the real clock: "martes 27 de octubre · 19:00" in
      // the morning, "jueves 29 de octubre · 19:00" that evening, "sábado 7 de noviembre · 19:00" later on. The masked
      // date is as wide as its text, so the "Cambiar" beside it dropped to a line of its own or came back with the time
      // of day. No seeded date can hold the width (the month name changes it), so the label is one fixed short date.
      for (const nodo of document.querySelectorAll('section[aria-labelledby="fecha"] [data-snapshot="varia"]')) {
        if (nodo.childElementCount === 0) nodo.textContent = "jueves 8 de octubre · 19:00"
      }
      // The month grid is masked, but its height follows the real month: six weeks in November 2026, five in
      // December, four in February 2027. Six rows as tall as a day's row keep the masked block, and everything below
      // it, where the baseline has them in any month.
      for (const grilla of document.querySelectorAll<HTMLElement>('ol[data-snapshot="varia"]')) {
        const fila = grilla.firstElementChild?.getBoundingClientRect().height ?? 0
        grilla.style.gridTemplateRows = `repeat(6, ${fila}px)`
      }
    })
  }
  if (CARPETA_FINALES) {
    mkdirSync(CARPETA_FINALES, { recursive: true })
    await page.screenshot({ path: join(CARPETA_FINALES, `${nombre}.png`), fullPage: true, scale: "css" })
    return
  }
  await expect(page).toHaveScreenshot(`${nombre}.png`, {
    fullPage: true,
    ...(PARA_LA_HOJA
      ? { scale: "device" as const }
      : { mask: [...mascaras(page), ...ocultar], maskColor: COLOR_DE_MASCARA }),
  })
}

const ZONA = "America/Santiago"

/** 19:00 (her publishing hour) on the day `dias` after next week's Monday, as an ISO instant. */
function aLasSieteDeLaSemanaQueViene(dias: number): string {
  const [anio, mes, dia] = sumarDias(lunesDeLaSemana(Date.now(), ZONA), 7 + dias)
    .split("-")
    .map(Number)
  return new Date(
    instanteLocal({ anio: anio ?? 0, mes: mes ?? 0, dia: dia ?? 0, hora: 19, minuto: 0 }, ZONA),
  ).toISOString()
}

/**
 * Where the Agenda puts a piece depends on how many of this week's slots are left (none on a Sunday night, three on a
 * Monday), so the rows moved from one week group to another with the weekday. Next week's three slots (Tuesday,
 * Thursday and Saturday at 19:00) are filled whatever today is: the script and the video with a stored proposal and the
 * scheduled reel on Saturday. The piece being recorded is left without a date, so Repartir still has one to place, and
 * it lands outside next week (this week's last slot or the week after).
 */
async function fijarLaSemanaQueViene(guion: string, video: string): Promise<void> {
  await proponerFecha(guion, aLasSieteDeLaSemanaQueViene(1))
  await proponerFecha(video, aLasSieteDeLaSemanaQueViene(3))
  const { rows } = await pool.query<{ id: string }>("select id from public.piezas where estado = 'programado'")
  for (const { id } of rows) await moverHoraAprobada(id, aLasSieteDeLaSemanaQueViene(5))
}

/**
 * The baseline keeps the Agenda's header and next week's group, pinned above; this week's group and the two after it
 * hold whatever the weekday leaves there (the free slot, the proposal Repartir makes, "Sin espacios…"), so they are
 * taken out of the capture. The sheet and the plain finals keep the whole screen.
 */
async function soloLaSemanaQueViene(page: Page): Promise<void> {
  if (PARA_LA_HOJA || CARPETA_FINALES) return
  const semanas = page.locator('section[aria-labelledby^="semana-"]')
  await expect(semanas).toHaveCount(4)
  await page.evaluate(() => {
    const grupos = document.querySelectorAll<HTMLElement>('section[aria-labelledby^="semana-"]')
    grupos.forEach((grupo, i) => {
      if (i !== 1) grupo.style.display = "none"
    })
  })
}

const PANTALLAS = [
  ["inicio", "/"],
  ["ideas", "/ideas"],
  ["calendario-mes", "/calendario"],
  ["ajustes", "/ajustes"],
  ["ajustes-cuentas", "/ajustes/cuentas"],
  ["l", "/l"],
] as const

for (const [nombre, ruta] of PANTALLAS) {
  test(nombre, async ({ page }) => {
    await sembrarEscena()
    await page.goto(ruta)
    await capturaDe(page, nombre)
  })
}

test("calendario-ritmo", async ({ page }) => {
  await sembrarEscena()
  // The server reads the real clock and the scene's reel goes out tomorrow, which is or is not one of her days (Tuesday,
  // Thursday, Saturday) and is or is not in this week, so the grid came and went with the date. The reel is put on this
  // week's Saturday at 19:00 instead: always in the last row, and the week's last slot, so no slot after it is ever
  // counted as missed whatever today is.
  const zona = "America/Santiago"
  const [anio, mes, dia] = sumarDias(lunesDeLaSemana(Date.now(), zona), 5).split("-").map(Number)
  const sabado = instanteLocal({ anio: anio ?? 0, mes: mes ?? 0, dia: dia ?? 0, hora: 19, minuto: 0 }, zona)
  const { rows } = await pool.query<{ id: string }>("select id from public.piezas where estado = 'programado'")
  for (const { id } of rows) await moverHoraAprobada(id, new Date(sabado).toISOString())
  await page.goto("/calendario?vista=ritmo")
  await capturaDe(page, "calendario-ritmo")
})

test("ideas elegir varias", async ({ page }) => {
  await sembrarEscena()
  await page.goto("/ideas")
  await page.getByRole("button", { name: "Elegir varias" }).click()
  const casillas = page.getByRole("checkbox")
  await casillas.nth(0).check()
  await casillas.nth(1).check()
  await expect(page.getByRole("region", { name: "Ideas elegidas" })).toBeVisible()
  await capturaDe(page, "ideas-elegir-varias")
})

test("calendario-agenda", async ({ page }) => {
  const { guion, video } = await sembrarEscena()
  await fijarLaSemanaQueViene(guion, video)
  await page.goto("/calendario?vista=agenda")
  await expect(page.getByText("1 pieza en camino sin fecha propuesta.")).toBeVisible()
  await soloLaSemanaQueViene(page)
  await capturaDe(page, "calendario-agenda")
})

test("calendario agenda con propuestas", async ({ page }) => {
  const { guion, video } = await sembrarEscena()
  await fijarLaSemanaQueViene(guion, video)
  await page.goto("/calendario?vista=agenda")
  await page.getByRole("button", { name: "Repartir fechas" }).click()
  // The toast is fixed: in a full-page capture it would sit over the rows. It closes by itself after 8 s.
  await expect(page.getByText("Propuse fecha para 1 pieza. Puedes cambiarla.")).toBeVisible()
  await expect(page.getByText(/^Propuse fecha para/)).toHaveCount(0, { timeout: 10_000 })
  await page.getByRole("button", { name: `Cambiar la fecha de ${PIEZAS.guion.titulo}` }).click()
  await expect(page.getByRole("group", { name: "¿Qué otro día?" })).toBeVisible()
  await soloLaSemanaQueViene(page)
  await capturaDe(page, "calendario-agenda-propuestas")
})

test("inicio vacio", async ({ page }) => {
  await vaciarPiezasEIdeas()
  for (const idea of IDEAS.slice(1, 3)) await sembrarIdea(idea)
  await page.goto("/")
  await capturaDe(page, "inicio-vacio")
})

test("inicio con fallas", async ({ page }) => {
  const { video } = await sembrarEscena()
  const fallida = await sembrarPiezaDeEscena("en_render", PIEZAS.conFalla)
  await ajustarPieza(fallida, {
    estado: "error_produccion",
    estado_antes_del_error: "en_render",
    explicacion: "HeyGen no pudo terminar el video",
  })
  await ajustarPieza(video, { explicacion: "La hora aprobada pasó sin publicarse. Elige una nueva fecha." })
  await pool.query("delete from public.avisos")
  await page.goto("/")
  await capturaDe(page, "inicio-con-fallas")
})

test("inicio letra grande", async ({ page }) => {
  await sembrarEscena()
  await page.goto("/")
  await conLetraGrande(page)
  await capturaDe(page, "inicio-letra-grande")
})

test("cuentas desconectar", async ({ page }) => {
  await sembrarEscena()
  await conectarLinkedin()
  try {
    await page.goto("/ajustes/cuentas")
    await page.getByText("Desconectar LinkedIn").click()
    await expect(page.getByText("Tus videos dejarán de salir solos ahí y te quedarán para subir a mano.")).toBeVisible()
    await capturaDe(page, "cuentas-desconectar")
  } finally {
    await desconectarLinkedin()
  }
})

test("ajustes cuentas letra grande", async ({ page }) => {
  await sembrarEscena()
  await page.goto("/ajustes/cuentas")
  await conLetraGrande(page)
  await capturaDe(page, "ajustes-cuentas-letra-grande")
})

test("guion por aprobar", async ({ page }) => {
  const { guion } = await sembrarEscena()
  await page.goto(`/guion/${guion}`)
  await capturaDe(page, "guion-por-aprobar")
})

test("guion descartar", async ({ page }) => {
  await sembrarEscena()
  const id = await sembrarPiezaDeEscena("guion_por_aprobar", PIEZAS.guion)
  await page.goto(`/guion/${id}`)
  await page.getByRole("button", { name: "Descartar esta pieza" }).click()
  await capturaDe(page, "guion-descartar")
})

/** The video she already watched to the end: the player reads it from the browser, as on her phone. */
async function videoVisto(page: Page, id: string) {
  const { video_id } = await leerFila(id)
  await page.addInitScript((clave) => window.localStorage.setItem(clave, "1"), `visto:${video_id}`)
}

// Instagram only, watched to the end: the video is ready to sign.
test("video por aprobar", async ({ page }) => {
  const { video } = await sembrarEscena()
  await videoVisto(page, video)
  await page.goto(`/video/${video}`)
  await capturaDe(page, "video-por-aprobar")
})

// LinkedIn and Instagram: the LinkedIn text leads ("Así sale en LinkedIn") and the caption folds under it.
test("video por aprobar con linkedin", async ({ page }) => {
  const { video } = await sembrarEscena()
  await ajustarPieza(video, { texto_linkedin: TEXTO_LINKEDIN_VALIDO })
  await pool.query("update public.ajustes set destinos_por_defecto = '{instagram,linkedin}'")
  try {
    await videoVisto(page, video)
    await page.goto(`/video/${video}`)
    await expect(page.getByRole("heading", { name: "Así sale en LinkedIn" })).toBeVisible()
    await capturaDe(page, "video-por-aprobar-con-linkedin")
  } finally {
    await pool.query("update public.ajustes set destinos_por_defecto = '{instagram}'")
  }
})

test("video sin terminar", async ({ page }) => {
  const { video } = await sembrarEscena()
  await page.goto(`/video/${video}`)
  await capturaDe(page, "video-sin-terminar")
})

test("video sin terminar letra grande", async ({ page }) => {
  const { video } = await sembrarEscena()
  await page.goto(`/video/${video}`)
  await conLetraGrande(page)
  await capturaDe(page, "video-sin-terminar-letra-grande")
})

/** The scene's script in any state of gate 1, always with its backing, so every state can show its source line. */
async function guionSembrado(estado: "guion_por_aprobar" | "grabando_voz" | "en_render") {
  await vaciarPiezasEIdeas()
  return sembrarPiezaDeEscena(estado, PIEZAS.guion)
}

test("guion sin voz", async ({ page }) => {
  const id = await guionSembrado("guion_por_aprobar")
  // The seed leaves TEXTO_SIN_VOZ on a script without a voice; with no failure the block is the neutral one.
  await ajustarPieza(id, { audio_id: null, explicacion: null })
  await page.goto(`/guion/${id}`)
  await expect(page.getByText("Falta preparar tu voz.")).toBeVisible()
  await capturaDe(page, "guion-sin-voz")
})

test("guion con voz", async ({ page }) => {
  const id = await guionSembrado("guion_por_aprobar")
  const fila = await leerFila(id)
  const config = leerConfigProduccion(CONFIG)
  await ajustarPieza(id, {
    audio_id: claveDeToma(id, huellaDelGuion(fila.guion, config.elevenlabs), fila.intento),
    explicacion: null,
  })
  await page.goto(`/guion/${id}`)
  await expect(page.getByRole("button", { name: "Escuchar la voz" })).toBeVisible()
  await capturaDe(page, "guion-con-voz")
})

/** The look already chosen. Only Coni may choose it (a trigger): the seed writes it with the triggers off. */
async function lookElegido(id: string) {
  const cliente = await pool.connect()
  try {
    await cliente.query("begin")
    await cliente.query("set local session_replication_role = replica")
    await cliente.query("update public.piezas set avatar_id = 'look-a', version = version + 1 where id = $1", [id])
    await cliente.query("commit")
  } finally {
    cliente.release()
  }
}

/** Her voice of this take, already heard to the end, and the look already chosen: gate 1 ready to sign (v6 2). */
async function vozEscuchada(page: Page, id: string) {
  const fila = await leerFila(id)
  const clave = claveDeToma(id, huellaDelGuion(fila.guion, leerConfigProduccion(CONFIG).elevenlabs), fila.intento)
  await ajustarPieza(id, { audio_id: clave, explicacion: null })
  await lookElegido(id)
  await page.addInitScript((visto) => window.localStorage.setItem(visto, "1"), `visto:${clave}`)
}

test("guion escuchada", async ({ page }) => {
  const id = await guionSembrado("guion_por_aprobar")
  await vozEscuchada(page, id)
  await page.goto(`/guion/${id}`)
  await expect(page.getByText("La escuchaste completa")).toBeVisible()
  await capturaDe(page, "guion-escuchada")
})

test("guion escuchada letra grande", async ({ page }) => {
  const id = await guionSembrado("guion_por_aprobar")
  await vozEscuchada(page, id)
  await page.goto(`/guion/${id}`)
  await expect(page.getByText("La escuchaste completa")).toBeVisible()
  await conLetraGrande(page)
  await capturaDe(page, "guion-escuchada-letra-grande")
})

test("guion sin escuchar", async ({ page }) => {
  const id = await guionSembrado("guion_por_aprobar")
  const fila = await leerFila(id)
  await ajustarPieza(id, {
    audio_id: claveDeToma(id, huellaDelGuion(fila.guion, leerConfigProduccion(CONFIG).elevenlabs), fila.intento),
    explicacion: null,
  })
  await lookElegido(id)
  await page.goto(`/guion/${id}`)
  await expect(page.getByRole("button", { name: "Escuchar la voz" })).toBeVisible()
  await capturaDe(page, "guion-sin-escuchar")
})

test("guion preparando voz", async ({ page }) => {
  await vaciarPiezasEIdeas()
  // With tone marks, as v6 3 draws them in the script she reads while the voice is made.
  const id = await sembrarPiezaDeEscena("grabando_voz", {
    ...PIEZAS.guion,
    guion: `[warm] ${PIEZAS.guion.guion.replace(". ", ". [pause] ")}`,
  })
  await page.goto(`/guion/${id}`)
  await expect(page.getByText("cálido", { exact: true })).toBeVisible()
  await capturaDe(page, "guion-preparando-voz")
})

test("guion falla voz", async ({ page }) => {
  const id = await guionSembrado("guion_por_aprobar")
  // A provider's reason (v6 7): her words in the block, ElevenLabs folded under "Detalle para WAV".
  await ajustarPieza(id, {
    audio_id: null,
    explicacion: `${TEXTO_SIN_VOZ} ElevenLabs respondió 401: la llave no sirve.`,
  })
  await page.goto(`/guion/${id}`)
  await expect(page.getByText("No pude preparar tu voz.")).toBeVisible()
  await expect(page.getByRole("alert").getByText("Detalle para WAV")).toBeVisible()
  await capturaDe(page, "guion-falla-voz")
})

test("guion sin saldo", async ({ page }) => {
  await configurarServicios({ heygenSaldo: 0 })
  const id = await guionSembrado("guion_por_aprobar")
  await vozEscuchada(page, id)
  await page.goto(`/guion/${id}`)
  // Said twice: at the top, before the steps, and at the sign control.
  await expect(page.getByText("No alcanza el saldo para grabar el video.")).toHaveCount(2)
  await capturaDe(page, "guion-sin-saldo")
})

test("guion firmado ventana", async ({ page }) => {
  const id = await guionSembrado("en_render")
  const cliente = await pool.connect()
  try {
    await cliente.query("begin")
    await cliente.query("set local session_replication_role = replica")
    await cliente.query("update public.piezas set puerta1_en = now(), explicacion = null where id = $1", [id])
    await cliente.query("commit")
  } finally {
    cliente.release()
  }
  const { version } = await leerFila(id)
  await page.clock.install()
  await page.goto(`/guion/${id}?firmada=${version}`)
  await expect(page.getByText("Firmaste")).toBeVisible()
  // The 8 s window would close before a slow capture ends: the page clock stops, the seconds are masked.
  await page.clock.pauseAt(new Date(Date.now() + 1000))
  await capturaDe(page, "guion-firmado-ventana", [page.getByText(/^Grabo tu video en/)])
})

test("guion grabando", async ({ page }) => {
  const id = await guionSembrado("grabando_voz")
  await page.goto(`/guion/${id}`)
  await capturaDe(page, "guion-grabando")
})

test("guion error", async ({ page }) => {
  const id = await guionSembrado("en_render")
  await ajustarPieza(id, {
    estado: "error_produccion",
    estado_antes_del_error: "en_render",
    explicacion: "HeyGen no pudo terminar el video",
  })
  await page.goto(`/guion/${id}`)
  await capturaDe(page, "guion-error")
})

/**
 * The server reads the real clock, which a test cannot stop: the reels go out on the 7th, 14th and 21st of last month
 * (Santiago noon), so on any run date they are more than a week old, inside the 12 weeks shown and in three weeks that
 * never cross a month (their titles keep one line). A fourth went out an hour ago, without numbers yet: this month is
 * never an empty «0 reels» over a list of measured ones (every day but the first hour of a month). The page then draws
 * the same screen whatever day it runs; only masked labels (month, weeks) move.
 */
test("metricas", async ({ page }) => {
  await vaciarPiezasEIdeas()
  await pool.query("delete from public.consultas")
  await pool.query("delete from public.clics_enlace_dia")
  const reels = [
    [PIEZAS.video, 7, 2000, 10],
    [PIEZAS.programado, 14, 2400, 121],
    [PIEZAS.guion, 21, 1000, 12],
  ] as const
  for (const [pieza, diaDelMesPasado, alcance, guardados] of reels) {
    const id = await sembrarPiezaDeEscena("publicado", pieza, { media_id: `media_${pieza.titulo}` })
    const cliente = await pool.connect()
    try {
      await cliente.query("begin")
      await cliente.query("set local session_replication_role = replica")
      await cliente.query(
        `update public.piezas set puerta2_publicar_en = (
           date_trunc('month', now() at time zone 'America/Santiago') - interval '1 month'
           + make_interval(days => $2 - 1, hours => 12)
         ) at time zone 'America/Santiago' where id = $1`,
        [id, diaDelMesPasado],
      )
      await cliente.query("commit")
    } finally {
      cliente.release()
    }
    await pool.query(
      "insert into public.metricas_reel (pieza_id, dia, alcance, guardados, compartidos, comentarios, tiempo_promedio) values ($1, (now() at time zone 'America/Santiago')::date, $2, $3, 30, 7, 24400)",
      [id, alcance, guardados],
    )
  }
  const deEsteMes = await sembrarPiezaDeEscena("publicado", PIEZAS.enRender, { media_id: "media_de_este_mes" })
  await moverHoraAprobada(deEsteMes, new Date(Date.now() - 3_600_000).toISOString())
  await page.goto("/metricas")
  await expect(page.getByText(/^Este mes: 1 reel en Instagram/)).toBeVisible()
  await capturaDe(page, "metricas")
})

test("metricas con linkedin", async ({ page }) => {
  await vaciarPiezasEIdeas()
  await pool.query("delete from public.consultas")
  await pool.query("delete from public.clics_enlace_dia")
  await pool.query("delete from public.metricas_linkedin_cuenta")
  const ambas = await sembrarPiezaDeEscena("publicado", PIEZAS.video, { media_id: "media_v1" })
  await marcarPublicacion(ambas, "linkedin")
  const soloLinkedin = await sembrarPiezaDeEscena("publicado", PIEZAS.programado)
  await quitarPublicacion(soloLinkedin, "instagram")
  await marcarPublicacion(soloLinkedin, "linkedin")
  const aMano = await sembrarPiezaDeEscena("publicado_a_mano", PIEZAS.enRender)
  // The flow approves for tomorrow: an hour ago keeps them in this month and in the window every day but the first hour
  // of a month.
  const haceUnaHora = new Date(Date.now() - 3_600_000).toISOString()
  for (const id of [ambas, soloLinkedin, aMano]) await moverHoraAprobada(id, haceUnaHora)
  await pool.query(
    "insert into public.metricas_reel (pieza_id, dia, alcance, guardados, compartidos, comentarios, tiempo_promedio) values ($1, (now() at time zone 'America/Santiago')::date, 2400, 121, 30, 7, 24400)",
    [ambas],
  )
  await pool.query(
    "insert into public.metricas_linkedin (pieza_id, medido_en, impresiones, reacciones, comentarios, compartidos, origen) values ($1, (now() at time zone 'America/Santiago')::date, 1200, 14, 3, 1, 'manual')",
    [ambas],
  )
  await page.goto("/metricas")
  // Its reel has numbers, still under a week old: the comparison does not say it waits for them.
  await expect(page.getByText(/^Tus reels ya tienen números/)).toBeVisible()
  await capturaDe(page, "metricas-con-linkedin")
})

test("calendario ritmo vacio", async ({ page }) => {
  await vaciarPiezasEIdeas()
  await page.goto("/calendario?vista=ritmo")
  await capturaDe(page, "calendario-ritmo-vacio")
})

test("ingreso", async ({ browser }) => {
  const contexto = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    storageState: { cookies: [], origins: [] },
  })
  const page = await contexto.newPage()
  await page.goto("/ingreso")
  await capturaDe(page, "ingreso")
  await contexto.close()
})

test("ingreso con codigo equivocado", async ({ browser }) => {
  const contexto = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    storageState: { cookies: [], origins: [] },
  })
  const page = await contexto.newPage()
  await page.goto("/ingreso")
  await page.getByRole("button", { name: "Mandarme el código" }).click()
  await page.getByRole("textbox", { name: "Número 1 de 6" }).click()
  await page.keyboard.type("000000")
  await expect(page.getByRole("alert").filter({ hasText: "Ese código no sirve" })).toBeVisible()
  await capturaDe(page, "ingreso-codigo-error")
  await contexto.close()
})

test("carrusel por aprobar", async ({ page }) => {
  await sembrarEscena()
  const id = await sembrarCarruselDeEscena("guion_por_aprobar")
  await page.goto(`/guion/${id}`)
  await capturaDe(page, "carrusel-por-aprobar")
})

test("carrusel armando", async ({ page }) => {
  await sembrarEscena()
  const id = await sembrarCarruselDeEscena("armando_carrusel")
  await page.goto(`/guion/${id}`)
  await capturaDe(page, "carrusel-armando")
})

test("carrusel puerta 2", async ({ page }) => {
  await sembrarEscena()
  await simularMedios(page)
  const id = await sembrarCarruselDeEscena("carrusel_por_aprobar")
  await page.goto(`/guion/${id}`)
  await expect(page.getByRole("img", { name: /^Lámina 1 de 6/ })).toBeVisible()
  await capturaDe(page, "carrusel-puerta-2")
})

test("carrusel puerta 2 otra fecha", async ({ page }) => {
  await sembrarEscena()
  await simularMedios(page)
  const id = await sembrarCarruselDeEscena("carrusel_por_aprobar")
  await page.goto(`/guion/${id}`)
  await expect(page.getByRole("img", { name: /^Lámina 1 de 6/ })).toBeVisible()
  await page.getByRole("button", { name: "Cambiar" }).click()
  await page.getByRole("radio", { name: "Otra fecha y hora" }).check()
  // The slots are her next free days after the real clock: their rows are masked whole, so the mask keeps one width
  // whatever the date. The day row stays "Elegir" and the time row shows the schedule hour.
  const horarios = page
    .getByRole("group", { name: "Elige cuándo sale" })
    .locator("label")
    .filter({ hasNotText: "Otra fecha y hora" })
  // Ticking the radio scrolled the page, and a full-page mask is placed from the top: start the capture there.
  await page.evaluate(() => window.scrollTo(0, 0))
  await capturaDe(page, "carrusel-puerta-2-otra-fecha", [horarios])
})

test("carrusel puerta 2 diseno", async ({ page }) => {
  await sembrarEscena()
  await simularMedios(page)
  const id = await sembrarCarruselDeEscena("carrusel_por_aprobar")
  await page.goto(`/guion/${id}`)
  await abrirDesplegable(page, "Pedir cambio")
  await page.getByRole("radio", { name: /El diseño/ }).check()
  await capturaDe(page, "carrusel-puerta-2-diseno")
})

test("carrusel para subir", async ({ page }) => {
  await sembrarEscena()
  const id = await sembrarCarruselDeEscena("para_subir_a_mano")
  await page.goto(`/guion/${id}`)
  await capturaDe(page, "carrusel-para-subir")
})

test("carrusel publicado", async ({ page }) => {
  await sembrarEscena()
  const id = await sembrarCarruselDeEscena("publicado")
  await page.goto(`/guion/${id}`)
  await capturaDe(page, "carrusel-publicado")
})

test("carrusel error", async ({ page }) => {
  await sembrarEscena()
  const id = await sembrarCarruselDeEscena("error_produccion")
  await page.goto(`/guion/${id}`)
  await capturaDe(page, "carrusel-error")
})

test("biblioteca: the phone list and a material's detail", async ({ page }) => {
  const escena = await sembrarBiblioteca()
  await page.goto("/biblioteca")
  await expect(page.getByRole("list", { name: "Materiales" })).toBeVisible()
  await capturaDe(page, "biblioteca-lista")
  await page.goto(`/biblioteca/materiales/${escena.listo}`)
  await expect(page.getByRole("heading", { name: TITULO_LISTO, level: 1 })).toBeVisible()
  await capturaDe(page, "biblioteca-detalle")
})

test("biblioteca: Subir with a document picked", async ({ page }) => {
  await sembrarBiblioteca()
  await page.goto("/biblioteca/subir")
  const selector = page.waitForEvent("filechooser")
  await page.getByRole("button", { name: "Elegir archivo" }).click()
  await (await selector).setFiles({
    name: "apego-adulto.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\n%%EOF\n"),
  })
  await page.getByLabel(/^Título/).fill("Apego adulto en la consulta")
  await expect(page.getByText("Tipo: Documento")).toBeVisible()
  await capturaDe(page, "biblioteca-subir")
})

test("biblioteca: Autores and Temas on the phone, and an author's and a topic's page", async ({ page }) => {
  // Temas' pillar chips read the published pieces with an angle, which the scene does not own: none here.
  await vaciarPiezasEIdeas()
  const escena = await sembrarAutoresYTemas()
  await page.goto("/biblioteca/autores")
  await expect(page.getByRole("list", { name: "Autores" })).toBeVisible()
  await capturaDe(page, "biblioteca-autores")
  await page.goto(`/biblioteca/autores/${escena.autora}`)
  await expect(page.getByRole("heading", { name: AUTORA, level: 1 })).toBeVisible()
  await capturaDe(page, "biblioteca-autor")
  await page.goto("/biblioteca/temas")
  await expect(page.getByRole("list", { name: "Temas" })).toBeVisible()
  await capturaDe(page, "biblioteca-temas")
  await page.goto(`/biblioteca/temas/${escena.carga}`)
  await expect(page.getByRole("heading", { name: TEMA_PRINCIPAL, level: 1 })).toBeVisible()
  await capturaDe(page, "biblioteca-tema")
})

test("biblioteca: Semana on the phone", async ({ page }) => {
  await sembrarSemana({ estado: "lista" })
  await page.goto("/biblioteca/semana")
  await expect(page.getByRole("region", { name: "Lo que el motor cruzó esta semana" })).toBeVisible()
  await capturaDe(page, "biblioteca-semana")
})

test("biblioteca: a pillar draft's form, Borradores and its approval on the phone", async ({ page }) => {
  await sembrarAutoresYTemas()
  const borradores = await sembrarBorradores()
  await page.goto("/biblioteca/temas/pilar-nuevo?red=instagram")
  await expect(page.getByRole("heading", { name: "Nuevo pilar", level: 1 })).toBeVisible()
  await capturaDe(page, "biblioteca-pilar-nuevo")
  await page.goto("/biblioteca/temas/borradores")
  await expect(page.getByRole("heading", { name: "Borradores", level: 1 })).toBeVisible()
  await capturaDe(page, "biblioteca-borradores")
  await page.goto(`/biblioteca/temas/borradores/${borradores.pilar}/aprobar`)
  await expect(page.getByRole("status").filter({ hasText: "Total:" })).toHaveText("Total: 110 %")
  await capturaDe(page, "biblioteca-aprobar-pilar")
})

// 15d: the angle next to the pillar and its control on gate 1, on the bank's card, and «Falta» in Temas.
test("guion por aprobar con angulo", async ({ page }) => {
  const { guion } = await sembrarEscena()
  await conAngulo(guion, "psicologia-en-la-mesa", "lo-que-construyo")
  await page.goto(`/guion/${guion}`)
  await capturaDe(page, "guion-por-aprobar-angulo")
})

test("ideas con angulo", async ({ page }) => {
  await sembrarEscena()
  await pool.query(
    `update public.ideas set pilar = 'psicologia-en-la-mesa',
            angulo_id = (select id from public.pilar_angulos where slug = 'lo-que-construyo')
      where numero = 1 or origen = 'motor'`,
  )
  // The engine's idea of the week comes first in the deck; both carry the angle, so whichever shows has it.
  await page.goto("/ideas")
  await capturaDe(page, "ideas-angulo")
})

test("biblioteca: Temas with an angle that falls short", async ({ page }) => {
  await vaciarPiezasEIdeas()
  await sembrarAutoresYTemas()
  await sembrarPublicadasConAngulo("psicologia-en-la-mesa", "lo-que-planteo", 6)
  await page.goto("/biblioteca/temas?red=linkedin")
  // On the phone the pillars slide in their own track (spec 15b) and this pillar starts past the screen's edge: Coni
  // slides to it, and so does the capture, or it would only show the start of the track.
  const falta = page.getByRole("link", { name: /Psicología en la mesa\s*Falta Lo que construyo/ })
  await falta.scrollIntoViewIfNeeded()
  await expect(falta).toBeInViewport()
  await capturaDe(page, "biblioteca-temas-falta-angulo")
})
