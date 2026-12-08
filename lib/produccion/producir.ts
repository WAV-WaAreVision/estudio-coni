import type Anthropic from "@anthropic-ai/sdk"
import { cambiosDesdePieza, piezaDesdeFila } from "@/lib/datos/piezas"
import {
  actualizarPieza,
  type FilaDePieza,
  guardarBorrador,
  leerPieza,
  leerProduccion,
  liberarGasto,
  reservarGasto,
  revisionAJson,
} from "@/lib/datos/repositorio"
import { respaldoAJson } from "@/lib/datos/respaldo"
import { transicionar } from "@/lib/dominio/estados"
import { Falla, FallaDeConfiguracion } from "@/lib/dominio/falla"
import { conLineaDeFuente, fuentesCitadas, lineaDeFuente } from "@/lib/dominio/fuente"
import { PausaDeProveedor } from "@/lib/dominio/pausas"
import { ajenoDelRespaldo, paraElGuion } from "@/lib/dominio/respaldo"
import {
  bloquea,
  etiquetarJuiciosDeClaude,
  type Hallazgo,
  pideLineasDeAyuda,
  revisarGuion,
  revisarTextoLinkedin,
} from "@/lib/dominio/revision"
import { abrirPausa } from "@/lib/pausas/abrir"
import { avisarLimite, TEXTO_LIMITE } from "@/lib/presupuesto/limite"
import { producirCarrusel } from "@/lib/produccion/carrusel"
import {
  aCuatroDecimales,
  cobroDeRondaFallida,
  confirmarCobroDeFalla,
  ESTIMADO_GUION_CLAUDE_USD,
  explicar,
  type Gastado,
  piezaCambio,
  soltarParaReintentar,
} from "@/lib/produccion/comun"
import { type Contexto, cargarContexto, claveDeGasto } from "@/lib/produccion/contexto"
import { asegurarVoz, type DepsVoz, leerLlaveDeVoz, TEXTO_SIN_VOZ } from "@/lib/produccion/voz"
import {
  costoClaude,
  escribirGuion,
  MODELO_POR_TAREA,
  RechazoDeClaude,
  revisarConClaude,
} from "@/lib/proveedores/anthropic"
import type { Notificador } from "@/lib/proveedores/avisos"
import { leerConfigProduccion } from "@/lib/proveedores/config"
import type { Json } from "@/lib/supabase/database.types"

/**
 * `db` is a `service_role` client: the database triggers keep enforcing the gates on everything it writes. The store
 * and the ElevenLabs base come from `DepsVoz`, because the writer makes her voice of the draft.
 */
export interface DepsProduccion extends DepsVoz {
  avisos: Notificador
  claude: Anthropic
}

export type ResultadoProduccion =
  | { resultado: "producida" }
  | { resultado: "nada_que_hacer" }
  | { resultado: "limite" }
  | { resultado: "rechazado" }

interface Borrador {
  guion: string
  texto: string
  /** Null for a draft an older worker saved, before there was a LinkedIn text. */
  textoLinkedin: string | null
  revision: Json
  respaldo: Json | null
}

// Every video this pipeline makes is an avatar, so every caption must say so.
const ES_AVATAR = true

async function redactarBorrador(
  deps: DepsProduccion,
  contexto: Contexto,
  gastado: Gastado,
): Promise<{ borrador: Borrador; costoUsd: number }> {
  const { claude: cliente } = deps
  const { idea, pilar, angulo, guia, respaldo } = contexto
  const ajeno = ajenoDelRespaldo(respaldo)
  const paraEscribir = respaldo === null ? null : paraElGuion(respaldo)
  const requiereLineasAyuda = pideLineasDeAyuda(idea.alertas)
  const apoyos = respaldo?.afirmaciones ?? []
  const linea = lineaDeFuente(apoyos)
  const fuentes = fuentesCitadas(apoyos)
  const paraElEscritor = { ...idea, pilar, angulo }
  // The app signs the caption with its source line, so every revision pass and the stored draft see what Coni signs.
  const conFuente = <E extends { texto: string }>(escrito: E): E => ({
    ...escrito,
    texto: conLineaDeFuente(escrito.texto, linea),
  })

  // The LinkedIn text is reviewed with the script and the caption: a blocking finding of any of them earns the one
  // correction round, and what is left is stored with its field for the screen that shows it.
  const revisar = (entrada: { guion: string; texto: string; textoLinkedin: string }, lineasAyuda: boolean) => {
    const comun = { esAvatar: ES_AVATAR, requiereLineasAyuda: lineasAyuda, ajeno }
    return [
      ...revisarGuion({ guion: entrada.guion, texto: entrada.texto, ...comun }),
      ...revisarTextoLinkedin({ texto: entrada.textoLinkedin, ...comun }),
    ]
  }

  let escrito = conFuente(
    await escribirGuion({ cliente, guia, idea: paraElEscritor, respaldo: paraEscribir, fuentes, requiereLineasAyuda }),
  )
  gastado.usd += costoClaude(escrito.uso, MODELO_POR_TAREA.escribirGuion.modelo)
  let hallazgos = revisar(escrito, requiereLineasAyuda)
  if (bloquea(hallazgos)) {
    // One correction round only: whatever still blocks after it is left for Coni to see.
    escrito = conFuente(
      await escribirGuion({
        cliente,
        guia,
        idea: paraElEscritor,
        respaldo: paraEscribir,
        fuentes,
        requiereLineasAyuda,
        correcciones: hallazgos,
      }),
    )
    gastado.usd += costoClaude(escrito.uso, MODELO_POR_TAREA.escribirGuion.modelo)
    hallazgos = revisar(escrito, requiereLineasAyuda)
  }

  const juicio = await revisarConClaude({
    cliente,
    guia,
    guion: escrito.guion,
    texto: escrito.texto,
    textoLinkedin: escrito.textoLinkedin,
    alertas: idea.alertas,
  })
  gastado.usd += costoClaude(juicio.uso, MODELO_POR_TAREA.revisarConClaude.modelo)
  if (juicio.hallazgos.some((h) => h.regla === "tema_de_riesgo")) {
    hallazgos = revisar(escrito, true)
  }

  const revision: Hallazgo[] = [...hallazgos, ...etiquetarJuiciosDeClaude(juicio.hallazgos, escrito)]
  return {
    borrador: {
      guion: escrito.guion,
      texto: escrito.texto,
      textoLinkedin: escrito.textoLinkedin,
      revision: revisionAJson(revision),
      respaldo: respaldoAJson(respaldo),
    },
    costoUsd: gastado.usd,
  }
}

function borradorGuardado(fila: FilaDePieza): Borrador {
  if (!fila.guion || !fila.texto) {
    throw new FallaDeConfiguracion(
      `La reserva de Claude de la pieza ${fila.id} ya estaba confirmada, pero la pieza no tiene guion ni texto guardados.`,
    )
  }
  // The frozen snapshot of that draft, never a fresh read of the knowledge base.
  return {
    guion: fila.guion,
    texto: fila.texto,
    textoLinkedin: fila.texto_linkedin,
    revision: fila.revision,
    respaldo: fila.respaldo,
  }
}

/**
 * Her voice of the draft, so gate 1 signs the script and the voice together (design 2026-10-15, decision 2). The take
 * is keyed by the piece's attempt, so a retry of this round finds the one it already paid for. Whatever goes wrong,
 * the script is still delivered: without a voice and with `TEXTO_SIN_VOZ`, and Coni asks for it with "Preparar mi voz".
 */
async function vozDelBorrador(
  deps: DepsProduccion,
  fila: FilaDePieza,
  guion: string,
): Promise<{ audioId: string } | { audioId: null; explicacion: string }> {
  try {
    const config = leerConfigProduccion(await leerProduccion(deps.db))
    const voz = await asegurarVoz(deps, {
      fila,
      guion,
      config: config.elevenlabs,
      llave: () => leerLlaveDeVoz(deps.db, config),
      nueva: false,
    })
    if (voz.tipo === "lista") return { audioId: voz.audioId }
  } catch (error) {
    // A pause opens once and the draft carries its text, so gate 1 shows it instead of «No pude preparar tu voz».
    if (error instanceof PausaDeProveedor) {
      await abrirPausa(deps, error)
      return { audioId: null, explicacion: error.message }
    }
    // A Falla is expected and needs no log: Coni reads TEXTO_SIN_VOZ, and the voice task gives its own text if it
    // happens again. Anything else is for WAV to look at.
    if (!(error instanceof Falla)) console.error(`No pude preparar la voz de la pieza ${fila.id}`, error)
  }
  return { audioId: null, explicacion: TEXTO_SIN_VOZ }
}

/**
 * Writes and reviews the script and the caption of a piece in `guion_en_proceso`, makes her voice of the draft and
 * leaves it in `guion_por_aprobar`. It never approves anything. It is safe to run again: a finished piece is left
 * alone, and a run that stopped half way resumes from what was saved (the draft, the take) instead of paying twice.
 */
export async function producirPieza(deps: DepsProduccion, piezaId: string): Promise<ResultadoProduccion> {
  const { db } = deps
  let fila = await leerPieza(db, piezaId)
  if (!fila) {
    throw new FallaDeConfiguracion(`No existe la pieza ${piezaId}.`)
  }
  if (fila.estado !== "guion_en_proceso") {
    return { resultado: "nada_que_hacer" }
  }
  // A carousel has its own writer: no script, no caption, no voice (design 2026-10-26, C3).
  if (fila.tipo === "carrusel") return producirCarrusel(deps, fila)
  const contexto = await cargarContexto(deps, fila)

  const claveClaude = claveDeGasto(fila, `claude:${fila.id}:${contexto.idea.id}`)
  const reservaClaude = await reservarGasto(db, {
    piezaId: fila.id,
    proveedor: "anthropic",
    paso: "guion",
    estimadoUsd: ESTIMADO_GUION_CLAUDE_USD,
    clave: claveClaude,
    ahora: deps.ahora(),
    // A failure that was not a refusal released it with sin_cobro: the next run asks Claude again. Reopening goes
    // through the limit, so even Trigger's retry after a 5xx can end in `limite` when the month filled up meanwhile.
    reabrir: true,
  })
  if (reservaClaude.limite) {
    await explicar(deps, fila, TEXTO_LIMITE)
    await avisarLimite(deps, deps.ahora())
    return { resultado: "limite" }
  }

  let borrador: Borrador
  switch (reservaClaude.gasto.estado) {
    case "liberado":
      // Only a refusal leaves it released here (any other failure released it with sin_cobro, which the reservation
      // reopens): asking again would only be refused again, and cost money. What the refusal cost is on its own key.
      await explicar(deps, fila, new RechazoDeClaude().message)
      return { resultado: "rechazado" }
    case "confirmado":
      // The script is saved in the same transaction that confirms the spend, so it is on the piece.
      borrador = borradorGuardado(fila)
      break
    default: {
      let redactado: Awaited<ReturnType<typeof redactarBorrador>>
      const gastado: Gastado = { usd: 0 }
      try {
        redactado = await redactarBorrador(deps, contexto, gastado)
      } catch (error) {
        const cobroContado = await confirmarCobroDeFalla(db, {
          piezaId: fila.id,
          paso: "guion",
          clave: claveClaude,
          usd: cobroDeRondaFallida(error, { gastadoUsd: gastado.usd, estimadoUsd: ESTIMADO_GUION_CLAUDE_USD }),
          ahora: deps.ahora(),
        })
        if (!(error instanceof RechazoDeClaude)) {
          // Released, not as a refusal: the limit counts only what was billed (on its own key above) and the next
          // attempt, Trigger's retry or a new run, reopens it and asks Claude again. Left reserved when that bill
          // could not be counted, so the sweep counts it instead.
          if (cobroContado) await soltarParaReintentar(db, claveClaude)
          throw error
        }
        await liberarGasto(db, claveClaude)
        await explicar(deps, fila, error.message)
        return { resultado: "rechazado" }
      }
      borrador = redactado.borrador
      // The draft and the confirmation of its spend are one transaction: a retry that finds the spend confirmed
      // always finds the draft, and one that finds it reserved never has a draft to resume from.
      const guardada = await guardarBorrador(db, {
        piezaId: fila.id,
        versionLeida: fila.version,
        guion: borrador.guion,
        texto: borrador.texto,
        textoLinkedin: borrador.textoLinkedin,
        revision: borrador.revision,
        clave: claveClaude,
        realUsd: aCuatroDecimales(redactado.costoUsd),
        respaldo: borrador.respaldo,
      })
      if (!guardada) throw piezaCambio()
      fila = guardada
    }
  }

  const voz = await vozDelBorrador(deps, fila, borrador.guion)
  const { pieza } = transicionar(piezaDesdeFila(fila), { tipo: "guion_listo", ...voz })
  const lista = await actualizarPieza(db, fila.id, fila.version, {
    ...cambiosDesdePieza(pieza),
    guion: borrador.guion,
    texto: borrador.texto,
    revision: borrador.revision,
  })
  if (!lista) throw piezaCambio()
  return { resultado: "producida" }
}
