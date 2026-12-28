import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs"
import { dirname, join } from "node:path"
import AxeBuilder from "@axe-core/playwright"
import { type BrowserContext, expect, type Locator, type Page } from "@playwright/test"
import { createServerClient } from "@supabase/ssr"
import { createClient } from "@supabase/supabase-js"
import { z } from "zod"
import { ETIQUETA_DE_FIRMA, TEXTO_ARMADO } from "@/lib/diseno/deslizador"
import { exigirBaseLocal } from "../integration/base-local"
import { pool, URL_DB } from "../integration/db"
import {
  ARCHIVO_DE_DISPAROS,
  BUZON,
  CARPETA_DE_CAPTURAS,
  CLAVE_ANONIMA,
  CLAVE_DE_SERVICIO,
  SUPABASE_URL,
  URL_DE_LA_APP,
  URL_SERVICIOS,
} from "./entorno"

const Mensajes = z.object({
  messages: z.array(z.object({ To: z.array(z.object({ Address: z.string() })), Snippet: z.string() })),
})

/**
 * The budget as `pnpm db:reset` leaves it: cap 40, the limit at twice the cap, no month reactivated, no spend, no limit
 * notice and both switches on. The budget spec runs it around each test and the global teardown at the end.
 */
export async function limpiarPresupuesto(): Promise<void> {
  exigirBaseLocal(URL_DB)
  await pool.query(
    "update public.ajustes set tope_mensual_usd = 40, limite_duro_usd = null, motor_semanal_activo = true, fusiones_nocturnas_activas = true, usd_por_hora_transcripcion = 0.22",
  )
  await pool.query("delete from public.gastos")
  await pool.query("delete from public.limites_del_mes")
  await pool.query("delete from public.avisos where clave like 'limite_alcanzado:%'")
}

export async function vaciarBuzon(): Promise<void> {
  const respuesta = await fetch(`${BUZON}/api/v1/messages`, { method: "DELETE" })
  if (!respuesta.ok) throw new Error(`No pude vaciar el buzón local: ${respuesta.status}`)
}

/** The six digits of the newest email sent to `correo`, read from the local mail catcher (never a real mailbox). */
export async function leerCodigo(correo: string): Promise<string> {
  for (let intento = 0; intento < 30; intento++) {
    const respuesta = await fetch(`${BUZON}/api/v1/messages`)
    const { messages } = Mensajes.parse(await respuesta.json())
    const mensaje = messages.find((candidato) => candidato.To.some((para) => para.Address === correo))
    const codigo = /\b(\d{6})\b/.exec(mensaje?.Snippet ?? "")?.[1]
    if (codigo) return codigo
    await new Promise((resolver) => setTimeout(resolver, 500))
  }
  throw new Error(`No llegó ningún código a ${correo} al buzón local.`)
}

const Disparo = z.object({
  tarea: z.enum(["producir", "grabar", "voz", "armar"]),
  piezaId: z.string(),
  clave: z.string(),
  nueva: z.boolean().optional(),
  intento: z.number().optional(),
  retraso: z.string().optional(),
})

const DisparoDeMaterial = z.object({
  tarea: z.literal("procesar-material"),
  materialId: z.string(),
  clave: z.string(),
})

const DisparoDeMaterialDeLote = DisparoDeMaterial.extend({ tarea: z.literal("procesar-material-de-lote") })

const DisparoDelMotor = z.object({ tarea: z.literal("motor-manual"), semana: z.string(), clave: z.string() })

const DisparoDelTaller = z.object({
  tarea: z.literal("taller-combinar"),
  rondaId: z.string(),
  intento: z.number(),
  clave: z.string(),
})

const CualquierDisparo = z.union([
  Disparo,
  DisparoDeMaterial,
  DisparoDeMaterialDeLote,
  DisparoDelMotor,
  DisparoDelTaller,
])

export function limpiarDisparos(): void {
  mkdirSync(dirname(ARCHIVO_DE_DISPAROS), { recursive: true })
  rmSync(ARCHIVO_DE_DISPAROS, { force: true })
}

function leerDisparos(): z.infer<typeof CualquierDisparo>[] {
  if (!existsSync(ARCHIVO_DE_DISPAROS)) return []
  return readFileSync(ARCHIVO_DE_DISPAROS, "utf-8")
    .split("\n")
    .filter((linea) => linea.trim() !== "")
    .map((linea) => CualquierDisparo.parse(JSON.parse(linea)))
}

/** The piece runs the app would have started (Trigger.dev is never called in tests). */
export function disparosRegistrados(): z.infer<typeof Disparo>[] {
  return leerDisparos().flatMap((disparo) =>
    disparo.tarea === "procesar-material" ||
    disparo.tarea === "procesar-material-de-lote" ||
    disparo.tarea === "motor-manual" ||
    disparo.tarea === "taller-combinar"
      ? []
      : [disparo],
  )
}

/** The material runs the Biblioteca would have started, each with its key. */
export function disparosDeMateriales(): z.infer<typeof DisparoDeMaterial>[] {
  return leerDisparos().flatMap((disparo) => (disparo.tarea === "procesar-material" ? [disparo] : []))
}

/** The runs a folder would have started, in its own queue (8a-1). */
export function disparosDeLote(): z.infer<typeof DisparoDeMaterialDeLote>[] {
  return leerDisparos().flatMap((disparo) => (disparo.tarea === "procesar-material-de-lote" ? [disparo] : []))
}

/** The engine runs «Proponer ahora» would have started, each with its key. */
export function disparosDelMotor(): z.infer<typeof DisparoDelMotor>[] {
  return leerDisparos().flatMap((disparo) => (disparo.tarea === "motor-manual" ? [disparo] : []))
}

/** The Taller rounds the app would have started, each with its attempt and key. */
export function disparosDelTaller(): z.infer<typeof DisparoDelTaller>[] {
  return leerDisparos().flatMap((disparo) => (disparo.tarea === "taller-combinar" ? [disparo] : []))
}

/** An alert with that text. Next adds its own empty `role=alert` (the route announcer), so a bare role matches two. */
export function alerta(page: Page, texto: string) {
  return page.getByRole("alert").filter({ hasText: texto })
}

export async function capturar(page: Page, nombre: string, opciones: { completa?: boolean } = {}): Promise<string> {
  mkdirSync(CARPETA_DE_CAPTURAS, { recursive: true })
  const ruta = join(CARPETA_DE_CAPTURAS, `${nombre}.png`)
  await page.screenshot({ path: ruta, fullPage: opciones.completa ?? false })
  return ruta
}

const VOZ = readFileSync(join(__dirname, "fixtures", "voz.wav"))
const VIDEO = readFileSync(join(__dirname, "fixtures", "video.webm"))
const AVATAR_A = readFileSync(join(__dirname, "fixtures", "avatar-a.png"))
const AVATAR_B = readFileSync(join(__dirname, "fixtures", "avatar-b.png"))

/** The app signs links to a store that tests do not have: these answer them with two small real files. */
export async function simularMedios(page: Page): Promise<void> {
  await page.route("https://almacen.test/**", async (ruta) => {
    const url = ruta.request().url()
    if (url.includes("/voces/")) {
      await ruta.fulfill({ status: 200, contentType: "audio/wav", body: VOZ })
    } else if (url.includes("/avatares/")) {
      await ruta.fulfill({ status: 200, contentType: "image/png", body: url.includes("look-b") ? AVATAR_B : AVATAR_A })
    } else if (url.includes("/videos/")) {
      await ruta.fulfill({ status: 200, contentType: "video/webm", body: VIDEO })
    } else if (url.includes("/carruseles/") && url.includes(".png")) {
      await ruta.fulfill({ status: 200, contentType: "image/png", body: AVATAR_A })
    } else if (url.includes("/carruseles/") && url.includes(".pdf")) {
      await ruta.fulfill({ status: 200, contentType: "application/pdf", body: "%PDF-1.7" })
    } else {
      await ruta.fulfill({ status: 404, body: "" })
    }
  })
}

/** Signs a seed user in through the real Auth API and gives the browser the cookies the app at `url` would have set. */
export async function entrarComo(context: BrowserContext, correo: string, url: string = URL_DE_LA_APP): Promise<void> {
  const servicio = createClient(SUPABASE_URL, CLAVE_DE_SERVICIO, { auth: { persistSession: false } })
  const enlace = await servicio.auth.admin.generateLink({ type: "magiclink", email: correo })
  if (enlace.error) throw new Error(`No pude generar el código de ${correo}: ${enlace.error.message}`)
  const galletas = new Map<string, string>()
  const cliente = createServerClient(SUPABASE_URL, CLAVE_ANONIMA, {
    cookies: {
      getAll: () => [...galletas].map(([name, value]) => ({ name, value })),
      setAll: (nuevas) => {
        for (const { name, value } of nuevas) galletas.set(name, value)
      },
    },
  })
  const sesion = await cliente.auth.verifyOtp({ email: correo, token: enlace.data.properties.email_otp, type: "email" })
  if (sesion.error) throw new Error(`No pude entrar como ${correo}: ${sesion.error.message}`)
  await context.clearCookies({ domain: new URL(url).hostname })
  await context.addCookies([...galletas].map(([name, value]) => ({ name, value, url })))
}

export const GUION_VALIDO = readFileSync(
  join(__dirname, "..", "fixtures", "goldens", "2026-09-30-deseo-se-esconde", "guion.txt"),
  "utf-8",
).trim()
export const TEXTO_VALIDO =
  "El deseo no se apaga: se esconde detrás del cansancio y la rutina.\n\nVideo hecho con mi avatar digital."

/**
 * A LinkedIn text that follows every rule of the review, so the screens show it without a finding: a short hook, plain
 * numbers for the list, one closing question, the cited source and the fixed avatar notice. It goes with the scene's
 * video ("Tus datos en una app de bienestar", ética y regulación).
 */
export const TEXTO_LINKEDIN_VALIDO = [
  "Una app de bienestar puede saber cómo duermes, qué te angustia y con quién discutes.",
  "Muchas personas le cuentan a una aplicación cosas que todavía no le han dicho a nadie. Lo hacen de noche, desde el celular, sin pensar mucho en quién más va a leer esos datos.",
  "La Mozilla Foundation revisó las políticas de privacidad de las apps de salud mental más descargadas y encontró que muchas protegían poco la información de quienes las usan. En Chile, además, la regulación de estas herramientas avanza más lento que su uso.",
  "Desde la psicología clínica, lo que se comparte en un espacio terapéutico está protegido por el secreto profesional. Esa protección todavía no existe de la misma forma cuando quien escucha es un software.",
  "Tres revisiones antes de instalar una app de este tipo:",
  "1. Mira quién guarda lo que escribes y por cuánto tiempo.\n2. Busca si la app vende o comparte datos con otras empresas.\n3. Fíjate si puedes borrar tu historial completo cuando quieras.",
  "Ninguna toma más de cinco minutos, y cuidan algo que cuesta mucho recuperar.",
  "Si trabajas en salud, en educación o en recursos humanos y recomiendas estas herramientas, vale la pena hacer la misma revisión antes de sugerirlas.",
  "¿Qué te gustaría saber de una app antes de contarle cómo te sientes?",
  "Fuente: Mozilla Foundation · Privacy Not Included: Mental Health Apps (2023)",
  "Este video lo narra mi avatar digital, creado con IA a partir de mi imagen y mi voz. El contenido lo revisé y aprobé yo.",
  "#saludmental #privacidad #psicologia",
].join("\n\n")

interface EstadoDeServicios {
  anthropic?: "ok" | "401" | "500"
  heygen?: "ok" | "401"
  elevenlabs?: "ok" | "401"
  instagram?: "ok" | "rechazo"
  push?: "ok" | "410" | "503"
  heygenSaldo?: number
  elevenlabsUsados?: number
}

/** Steers the fake outside world and clears what it remembers. */
export async function configurarServicios(estado: EstadoDeServicios = {}): Promise<void> {
  const respuesta = await fetch(`${URL_SERVICIOS}/__estado`, { method: "POST", body: JSON.stringify(estado) })
  if (!respuesta.ok) throw new Error(`No pude configurar los servicios falsos: ${respuesta.status}`)
}

const Registro = z.array(z.object({ metodo: z.string(), ruta: z.string(), cuerpo: z.string() }))

/** What the fake outside world was asked since `configurarServicios`. */
export async function registroDeServicios() {
  return Registro.parse(await (await fetch(`${URL_SERVICIOS}/__registro`)).json())
}

const HOSTS_PERMITIDOS = new Set(["127.0.0.1", "localhost", "almacen.test"])

/**
 * Nothing real is reachable from a spec: every request to a host that is not the app, the local stack or the fake store
 * is aborted. Routes a spec registers afterwards take precedence, so it can still answer a specific external address.
 */
export async function bloquearRedExterna(page: Page): Promise<void> {
  await page.route(
    (url) => !HOSTS_PERMITIDOS.has(url.hostname),
    (ruta) => ruta.abort("blockedbyclient"),
  )
}

/** Drags the thumb of the sign track to the end, the way a finger does. */
export async function deslizarHastaElFinal(page: Page): Promise<void> {
  const pista = page.getByRole("slider", { name: ETIQUETA_DE_FIRMA })
  await pista.scrollIntoViewIfNeeded()
  const caja = await pista.boundingBox()
  const pulgar = await page.getByTestId("pulgar-firma").boundingBox()
  if (!caja || !pulgar) throw new Error("La firma no tiene caja")
  const y = pulgar.y + pulgar.height / 2
  await page.mouse.move(pulgar.x + pulgar.width / 2, y)
  await page.mouse.down()
  await page.mouse.move(caja.x + caja.width, y, { steps: 14 })
  await page.mouse.up()
}

/** Signs without dragging: a tap arms the track, a second one after 400 ms signs (decision 5). */
export async function firmarConDosToques(page: Page): Promise<void> {
  const pista = page.getByRole("slider", { name: ETIQUETA_DE_FIRMA })
  await pista.click()
  await expect(pista).toHaveAttribute("aria-valuetext", TEXTO_ARMADO)
  // A second tap sooner than 400 ms is ignored as an accidental double tap: wait like a person would.
  await page.waitForTimeout(500)
  await pista.click()
}

/** Opens a native disclosure by the text of its summary, when it is folded: the first in the page, or inside `dentro` (a bar, a block) when given. */
export async function abrirDesplegable(dentro: Page | Locator, titulo: string): Promise<void> {
  const pagina = "page" in dentro ? dentro.page() : dentro
  const detalles = dentro.locator("details", { has: pagina.locator("summary", { hasText: titulo }) }).first()
  const abierto = await detalles.evaluate((elemento) => (elemento as HTMLDetailsElement).open)
  if (!abierto) await detalles.locator("summary").first().click()
}

export async function desconectarLinkedin() {
  await pool.query("delete from vault.secrets where name = 'linkedin'")
  await pool.query(
    "update public.ajustes set linkedin_miembro = null, linkedin_nombre = null, linkedin_token_expira_en = null, linkedin_conectado_en = null",
  )
}

/** Connected with a token that lasts 9 days and a half, which Coni reads as "Vence en 10 días". */
export async function conectarLinkedin() {
  await desconectarLinkedin()
  await pool.query("select vault.create_secret('AQV_token_de_prueba', 'linkedin')")
  await pool.query(
    "update public.ajustes set linkedin_miembro = 'urn:li:person:abc123XYZ', linkedin_nombre = 'Coni del Rosario', linkedin_conectado_en = now(), linkedin_token_expira_en = now() + interval '9 days 12 hours'",
  )
}

/**
 * Decision 6 at the accessibility sizes: the root at 212.5 % (34 px, under 18 rem across a 390 px phone), then the head
 * script's check again, as iOS triggers it when the app comes back with a new text size.
 */
export async function conLetraGrande(page: Page): Promise<void> {
  // The screen streams in after its loading state: what is measured at large text is the screen, not the skeleton.
  await expect(page.getByRole("status", { name: "Cargando" })).toHaveCount(0)
  await page.addStyleTag({ content: "html { font-size: 212.5% !important }" })
  await page.evaluate(() => window.dispatchEvent(new Event("resize")))
  await expect(page.locator("html")).toHaveAttribute("data-letra", "grande")
}

/**
 * Every layout shift since the navigation started, added up. Call it right after `goto`, before any tap: headless
 * Chromium marks a page's first shifts `hadRecentInput` (the navigation counts as input), so none is left out.
 */
export async function desplazamientoAcumulado(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolver) => {
        new PerformanceObserver((lista, observador) => {
          observador.disconnect()
          resolver(
            lista
              .getEntries()
              .flatMap((e) => ("value" in e ? [Number(e.value)] : []))
              .reduce((suma, valor) => suma + valor, 0),
          )
        }).observe({ type: "layout-shift", buffered: true })
        // With no shift at all the observer never calls back.
        setTimeout(() => resolver(0), 500)
      }),
  )
}

/** WCAG 2.x AA findings of the page as it is now, one line each, named after the state being checked. */
export async function revisarConAxe(page: Page, estado: string): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze()
  return violations.map((v) => `${estado}: ${v.id} ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)
}

/**
 * Taps a link and waits for its address. It used to tap again when Next 16.2.6 dropped the navigation (issue 71); on
 * 16.4.5 six retry-free repetitions of every spec that uses it passed, so one tap is the test.
 */
export async function tocarYLlegar(page: Page, enlace: Locator, direccion: RegExp): Promise<void> {
  await enlace.click()
  await expect(page).toHaveURL(direccion)
}

/** The Biblioteca's sections on the phone: below md the tabs fold into a menu behind one button. */
export function menuDeSecciones(page: Page): { nav: Locator; boton: Locator } {
  const nav = page.getByRole("navigation", { name: "Secciones de la Biblioteca" })
  return { nav, boton: nav.getByRole("button", { name: /^Sección de la Biblioteca: / }) }
}

/** Opens the section menu, tapping again if the first tap landed before hydration; hands back its links. */
export async function abrirMenuDeSecciones(page: Page): Promise<Locator> {
  const { nav, boton } = menuDeSecciones(page)
  await expect(async () => {
    if ((await boton.getAttribute("aria-expanded")) !== "true") await boton.click()
    await expect(boton).toHaveAttribute("aria-expanded", "true", { timeout: 1000 })
  }).toPass({ timeout: 10_000 })
  return nav.getByRole("link")
}

/** Opens the section menu and taps a section until it arrives. */
export async function irASeccion(page: Page, nombre: string, direccion: RegExp): Promise<void> {
  const { nav } = menuDeSecciones(page)
  await expect(async () => {
    await abrirMenuDeSecciones(page)
    await nav.getByRole("link", { name: nombre }).click({ timeout: 2000 })
    await expect(page).toHaveURL(direccion, { timeout: 2000 })
  }).toPass({ timeout: 10_000 })
}
