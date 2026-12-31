// @vitest-environment node
import { HttpResponse, http } from "msw"
import { describe, expect, it } from "vitest"
import {
  conMarcaDeAviso,
  esTipoDeAviso,
  mensajePush,
  rutaDeAviso,
  seguirMarcaDeAviso,
  TIPOS_DE_AVISO,
  TITULO_DE_PUSH,
  vieneDeAviso,
} from "@/lib/avisos/tipos"
import { Falla, FallaDeConfiguracion } from "@/lib/dominio/falla"
import { avisosReales, canalReal, notificadorEnMemoria, notificadorResend } from "@/lib/proveedores/avisos"
import { servidor } from "../msw"

const AVISO = { tipo: "publicado", clave: "publicado:p1:0" } as const
const CLAVE = "re_clave_secreta_de_prueba"
const OPCIONES = {
  clave: CLAVE,
  remitente: "Estudio Coni <avisos@estudio.test>",
  correoConi: "coni@estudio.test",
  correoWav: "wav@estudio.test",
}

interface Capturada {
  cabeceras: Headers
  cuerpo: Record<string, unknown>
}

function capturando(respuesta: () => Response): { capturas: Capturada[] } {
  const capturas: Capturada[] = []
  servidor.use(
    http.post("https://api.resend.com/emails", async ({ request }) => {
      capturas.push({ cabeceras: request.headers, cuerpo: (await request.json()) as Record<string, unknown> })
      return respuesta()
    }),
  )
  return { capturas }
}

async function rechazo(promesa: Promise<unknown>): Promise<Error> {
  try {
    await promesa
  } catch (error) {
    if (error instanceof Error) return error
    throw error
  }
  throw new Error("Se esperaba un rechazo")
}

function esReintentable(error: Error): boolean {
  return !(error instanceof FallaDeConfiguracion) && !(error instanceof Falla)
}

describe("avisos de subir a mano", () => {
  it("opens the video screen of the piece and says it in the push without naming the reel", () => {
    const aviso = { tipo: "listo_para_subir", piezaId: "p1" } as const
    expect(rutaDeAviso(aviso)).toBe("/video/p1?desde=aviso")
    expect(mensajePush(aviso)).toMatchObject({ cuerpo: "Tu reel está listo para subir", url: "/video/p1?desde=aviso" })
    expect(esTipoDeAviso("listo_para_subir")).toBe(true)
  })
})

describe("notificadorResend", () => {
  // https://resend.com/docs/api-reference/emails/send-email : POST https://api.resend.com/emails, Bearer key,
  // `from`, `to`, `subject` and `text`; answers `{ "id": "..." }`.
  it("sends Coni's notice to her address with the key as a bearer token", async () => {
    const { capturas } = capturando(() => HttpResponse.json({ id: "49a3999c" }))
    expect(await notificadorResend(OPCIONES).aConi("Tu reel ya está publicado.", false, AVISO)).toBe("correo")
    expect(capturas).toHaveLength(1)
    expect(capturas[0]?.cabeceras.get("authorization")).toBe(`Bearer ${CLAVE}`)
    expect(capturas[0]?.cuerpo).toMatchObject({
      from: OPCIONES.remitente,
      to: [OPCIONES.correoConi],
      text: "Tu reel ya está publicado.",
    })
  })

  it("marks an urgent notice in the subject so it is told apart from the rest", async () => {
    const { capturas } = capturando(() => HttpResponse.json({ id: "1" }))
    const avisos = notificadorResend(OPCIONES)
    await avisos.aConi("Algo falló.", true, AVISO)
    await avisos.aConi("Todo bien.", false, AVISO)
    const asuntos = capturas.map((c) => String(c.cuerpo.subject))
    expect(asuntos[0]).not.toBe(asuntos[1])
    expect(asuntos[0]).toContain("importante")
    expect(asuntos.join(" ")).not.toContain("—")
  })

  it("does not call a reel ready for upload an important notice, even though it goes out at once", async () => {
    const { capturas } = capturando(() => HttpResponse.json({ id: "1" }))
    await notificadorResend(OPCIONES).aConi("Tu reel está listo.", true, {
      tipo: "listo_para_subir",
      clave: "listo_para_subir:p1",
      piezaId: "p1",
    })
    expect(String(capturas[0]?.cuerpo.subject)).not.toContain("importante")
  })

  it("sends the daily summary to her address under its own subject", async () => {
    const { capturas } = capturando(() => HttpResponse.json({ id: "1" }))
    const canal = await notificadorResend(OPCIONES).resumenAConi({
      cuerpoPush: "Tienes 2 cosas nuevas",
      texto: "Tienes un guion listo.\nTienes un video listo.",
    })
    expect(canal).toBe("correo")
    expect(capturas[0]?.cuerpo).toMatchObject({
      to: [OPCIONES.correoConi],
      subject: "Resumen de tu estudio",
      text: "Tienes un guion listo.\nTienes un video listo.",
    })
  })

  it("sends WAV's alert to WAV's address with the subject and the technical detail", async () => {
    const { capturas } = capturando(() => HttpResponse.json({ id: "1" }))
    await notificadorResend(OPCIONES).aWav("Falló grabar-pieza", "pieza p1: HeyGen respondió HTTP 500")
    expect(capturas[0]?.cuerpo).toMatchObject({
      from: OPCIONES.remitente,
      to: [OPCIONES.correoWav],
      subject: "Falló grabar-pieza",
      text: "pieza p1: HeyGen respondió HTTP 500",
    })
  })

  // https://resend.com/docs/dashboard/emails/idempotency-keys : `Idempotency-Key` header, the same key within 24 hours
  // answers the first email instead of sending another.
  it("passes WAV's idempotency key to Resend as the Idempotency-Key header, and none when there is no key", async () => {
    const { capturas } = capturando(() => HttpResponse.json({ id: "1" }))
    const avisos = notificadorResend(OPCIONES)
    await avisos.aWav("Coni te avisa", "detalle", "pieza:p1:abc:i2")
    await avisos.aWav("Falló grabar-pieza", "detalle")
    expect(capturas[0]?.cabeceras.get("idempotency-key")).toBe("pieza:p1:abc:i2")
    expect(capturas[1]?.cabeceras.get("idempotency-key")).toBeNull()
  })

  it.each([400, 401, 403, 422])("treats HTTP %i as a configuration problem for WAV", async (estado) => {
    capturando(() =>
      HttpResponse.json({ name: "validation_error", message: "domain not verified" }, { status: estado }),
    )
    const error = await rechazo(notificadorResend(OPCIONES).aWav("a", "b"))
    expect(error).toBeInstanceOf(FallaDeConfiguracion)
    expect(error.message).toContain("domain not verified")
  })

  it.each([409, 429, 500, 503])("treats HTTP %i as a plain error that is retried", async (estado) => {
    capturando(() => HttpResponse.json({ name: "rate_limit_exceeded", message: "slow down" }, { status: estado }))
    const error = await rechazo(notificadorResend(OPCIONES).aConi("a", true, AVISO))
    expect(esReintentable(error)).toBe(true)
  })

  it("treats a dropped connection as a plain error that is retried", async () => {
    capturando(() => HttpResponse.error())
    const error = await rechazo(notificadorResend(OPCIONES).aConi("a", true, AVISO))
    expect(esReintentable(error)).toBe(true)
  })

  it("never puts the key in an error message", async () => {
    capturando(() => new HttpResponse(`bad key ${CLAVE}`, { status: 401 }))
    const error = await rechazo(notificadorResend(OPCIONES).aWav("a", "b"))
    expect(error.message).not.toContain(CLAVE)
  })
})

describe("notificadorEnMemoria", () => {
  it("remembers what was sent to each side", async () => {
    const avisos = notificadorEnMemoria()
    await avisos.aConi("hola", true, AVISO)
    await avisos.resumenAConi({ cuerpoPush: "corto", texto: "largo" })
    await avisos.aWav("asunto", "detalle")
    expect(avisos.aConiEnviados).toEqual([{ mensaje: "hola", urgente: true }])
    expect(avisos.avisosEnviados).toEqual([AVISO])
    expect(avisos.resumenesEnviados).toEqual([{ cuerpoPush: "corto", texto: "largo" }])
    expect(avisos.aWavEnviados).toEqual([{ asunto: "asunto", detalle: "detalle" }])
  })

  it("remembers WAV's idempotency key when there is one", async () => {
    const avisos = notificadorEnMemoria()
    await avisos.aWav("asunto", "detalle", "clave")
    expect(avisos.aWavEnviados).toEqual([{ asunto: "asunto", detalle: "detalle", idempotencia: "clave" }])
  })
})

describe("canalReal y avisosReales", () => {
  const CORREO = {
    RESEND_API_KEY: CLAVE,
    AVISOS_REMITENTE: OPCIONES.remitente,
    AVISOS_CORREO_CONI: OPCIONES.correoConi,
    AVISOS_CORREO_WAV: OPCIONES.correoWav,
  }

  it("sends everything by email while push is not set up (no VAPID variable at all)", async () => {
    const { capturas } = capturando(() => HttpResponse.json({ id: "1" }))
    expect(await canalReal(CORREO).aConi("hola", false, AVISO)).toBe("correo")
    expect(capturas).toHaveLength(1)
  })

  // Issue 7: staging shares Resend's key with production, so its emails must say where they come from and must never
  // reuse a production Idempotency-Key (Resend would answer the staging email instead of sending production's).
  it("marks staging's emails and keeps their idempotency keys apart from production's", async () => {
    const { capturas } = capturando(() => HttpResponse.json({ id: "1" }))
    const staging = canalReal({ ...CORREO, CONIDOLLY_AMBIENTE: "staging" })
    await staging.aWav("Coni no tiene números de sus reels", "detalle", "metricas-sin-numeros:2026-11-09")
    await staging.aConi("hola", false, AVISO)
    expect(capturas.map((c) => c.cuerpo.subject)).toEqual([
      "[staging] Coni no tiene números de sus reels",
      "[staging] Aviso de tu estudio",
    ])
    expect(capturas[0]?.cabeceras.get("idempotency-key")).toBe("staging:metricas-sin-numeros:2026-11-09")
  })

  it("leaves production's subjects and keys as they are", async () => {
    const { capturas } = capturando(() => HttpResponse.json({ id: "1" }))
    await canalReal(CORREO).aWav("Asunto", "detalle", "clave:1")
    expect(capturas[0]?.cuerpo.subject).toBe("Asunto")
    expect(capturas[0]?.cabeceras.get("idempotency-key")).toBe("clave:1")
  })

  it("sends to a fake Resend when RESEND_BASE_URL points at one (the local E2E)", async () => {
    const capturas: string[] = []
    servidor.use(
      http.post("http://servicios.test/emails", async ({ request }) => {
        capturas.push(((await request.json()) as { subject: string }).subject)
        return HttpResponse.json({ id: "1" })
      }),
    )
    await canalReal({ ...CORREO, RESEND_BASE_URL: "http://servicios.test/" }).aWav("Coni te avisa", "detalle")
    expect(capturas).toEqual(["Coni te avisa"])
  })

  it("keeps WAV's idempotency key through the registered notifier the tasks and the action use", async () => {
    const { capturas } = capturando(() => HttpResponse.json({ id: "1" }))
    const avisos = avisosReales({ ...CORREO, SUPABASE_URL: "http://supabase.test", SUPABASE_SERVICE_ROLE_KEY: "x" })
    await avisos.aWav("Coni te avisa", "detalle", "material:m1:abc:f1")
    expect(capturas[0]?.cabeceras.get("idempotency-key")).toBe("material:m1:abc:f1")
  })

  it("refuses RESEND_BASE_URL on Vercel: Coni's mail would go to another address", () => {
    expect(() => canalReal({ ...CORREO, RESEND_BASE_URL: "http://servicios.test", VERCEL: "1" })).toThrow(
      FallaDeConfiguracion,
    )
  })

  it("refuses RESEND_BASE_URL where Trigger.dev runs the tasks: every notice would go to another address", () => {
    expect(() =>
      canalReal({ ...CORREO, RESEND_BASE_URL: "http://servicios.test", TRIGGER_SECRET_KEY: "tr_dev_x" }),
    ).toThrow(FallaDeConfiguracion)
  })

  it("fails loudly when push is half set up instead of quietly dropping it", () => {
    expect(() => canalReal({ ...CORREO, VAPID_SUBJECT: "mailto:wav@estudio.test" })).toThrow(/SUPABASE_URL/)
  })

  it("needs the database to store notices, and says which variable is missing", () => {
    expect(() => avisosReales(CORREO)).toThrow(/SUPABASE_URL/)
  })
})

describe("aviso de la revisión anual", () => {
  it("opens the register in Ajustes and says it in the push without detail", () => {
    const aviso = { tipo: "revision_de_inventario" } as const
    expect(esTipoDeAviso("revision_de_inventario")).toBe(true)
    expect(rutaDeAviso(aviso)).toBe("/ajustes/datos-personales?desde=aviso")
    expect(mensajePush(aviso)).toMatchObject({
      cuerpo: "Te toca revisar tus datos personales",
      url: "/ajustes/datos-personales?desde=aviso",
    })
  })
})

describe("aviso del límite del mes", () => {
  it("opens Ajustes, Presupuesto and says it in the push without the amount", () => {
    const aviso = { tipo: "limite_alcanzado" } as const
    expect(esTipoDeAviso("limite_alcanzado")).toBe(true)
    expect(rutaDeAviso(aviso)).toBe("/ajustes/presupuesto?desde=aviso")
    expect(mensajePush(aviso)).toMatchObject({
      cuerpo: "Llegaste a tu límite de gasto de este mes",
      url: "/ajustes/presupuesto?desde=aviso",
    })
  })
})

describe("aviso del equilibrio de un ángulo", () => {
  it("opens Temas and says it in the push without naming the pillar", () => {
    const aviso = { tipo: "equilibrio_de_angulo" } as const
    expect(esTipoDeAviso("equilibrio_de_angulo")).toBe(true)
    expect(rutaDeAviso(aviso)).toBe("/biblioteca/temas?desde=aviso")
    expect(mensajePush(aviso)).toMatchObject({
      cuerpo: "Un ángulo de tus pilares necesita piezas",
      url: "/biblioteca/temas?desde=aviso",
    })
  })
})

describe("aviso de pausa cerrada", () => {
  it("words the closed pause notice for a lock screen and opens Inicio", () => {
    expect(esTipoDeAviso("pausa_cerrada")).toBe(true)
    expect(mensajePush({ tipo: "pausa_cerrada" })).toEqual({
      titulo: TITULO_DE_PUSH,
      cuerpo: "Ya puedes seguir con lo que estaba en pausa",
      url: "/",
    })
  })
})

describe("la marca de aviso (cambio 28a)", () => {
  it("marks every notice route that opens a screen, so its «Volver» goes to Inicio", () => {
    for (const tipo of TIPOS_DE_AVISO) {
      const ruta = rutaDeAviso({ tipo, piezaId: "p1" })
      expect(vieneDeAviso(new URL(ruta, "https://conidolly.test").search), `${tipo}: ${ruta}`).toBe(true)
    }
  })

  it("leaves Inicio bare: it has no «Volver»", () => {
    expect(rutaDeAviso({ tipo: "guion_listo" })).toBe("/")
    expect(conMarcaDeAviso("/")).toBe("/")
  })

  it("adds the mark after a query the route already has", () => {
    expect(conMarcaDeAviso("/guion/p1")).toBe("/guion/p1?desde=aviso")
    expect(conMarcaDeAviso("/calendario?vista=agenda")).toBe("/calendario?vista=agenda&desde=aviso")
  })

  it("reads the mark from a query, and nothing else counts", () => {
    expect(vieneDeAviso("?desde=aviso")).toBe(true)
    expect(vieneDeAviso("?vista=agenda&desde=aviso")).toBe(true)
    expect(vieneDeAviso("")).toBe(false)
    expect(vieneDeAviso("?desde=calendario")).toBe(false)
  })

  it("keeps the mark through a redirect only when the request had it", () => {
    expect(seguirMarcaDeAviso("/guion/p1", "aviso")).toBe("/guion/p1?desde=aviso")
    expect(seguirMarcaDeAviso("/guion/p1", undefined)).toBe("/guion/p1")
    expect(seguirMarcaDeAviso("/guion/p1", "otra")).toBe("/guion/p1")
  })
})

describe("aviso de carpeta en pausa", () => {
  it("words the brake for a lock screen and opens the folders", () => {
    expect(mensajePush({ tipo: "lote_en_pausa" })).toEqual({
      titulo: TITULO_DE_PUSH,
      cuerpo: "Una carpeta costó más de lo estimado y quedó en pausa",
      url: "/biblioteca/carpetas?desde=aviso",
    })
  })
})
