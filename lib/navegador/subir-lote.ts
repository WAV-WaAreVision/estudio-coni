import { ERROR_SESION_VENCIDA, type Resultado } from "@/lib/acciones/resultado"
import { GUARDADO_SIN_INICIAR, YA_LO_SUBISTE } from "@/lib/dominio/biblioteca/subir"
import { TEXTO_PAUSA_DE_BIBLIOTECA } from "@/lib/dominio/pausas"

/** How one material of the folder is going. `sin_iniciar`: saved, but only «Reintentar» on its page processes it. */
export type MarcaDeSubida =
  | { estado: "espera" | "subiendo" | "listo" | "repetido" }
  | { estado: "sin_iniciar"; materialId: string }
  | { estado: "fallo"; razon: string }
export type EstadoDeSubida = MarcaDeSubida["estado"]

/** Whether pressing Subir (or the retry) sends it; what is already saved never goes twice. */
export const faltaSubir = (marca: MarcaDeSubida | undefined): boolean =>
  marca === undefined || marca.estado === "espera" || marca.estado === "fallo"

export interface PorSubir {
  id: string
  /** Creates the row; `null` when it was already there. */
  crear: () => Promise<Resultado<{ materialId: string | null; enviar: () => Promise<void> }>>
}

export interface PasosDeLote {
  confirmar: (materialId: string) => Promise<Resultado>
  descartar: (materialId: string) => Promise<Resultado>
  alCambiar: (id: string, marca: MarcaDeSubida) => void
}

const A_LA_VEZ = 2
export const NO_PUDE_SUBIRLO = "No pude subirlo. Revisa tu conexión."

/** Refusals about the session or a pause, not about the material. */
const DE_TODOS: readonly string[] = [ERROR_SESION_VENCIDA, TEXTO_PAUSA_DE_BIBLIOTECA]

/** Reasons that would repeat for every file left: the loop stops instead of failing them one by one. */
export type Detenido = { detenido: string } | { detenido: null }

/**
 * Uploads two materials at a time. Each is created right before its files go, so its links never expire waiting, and
 * is confirmed at once, so it starts without waiting for the rest. One failure does not stop the others.
 * `esDeTodos` says whether a refusal is about the session or a pause.
 */
export async function subirLote(
  materiales: readonly PorSubir[],
  pasos: PasosDeLote,
  esDeTodos: (error: string) => boolean = (error) => DE_TODOS.includes(error),
): Promise<Detenido> {
  const cola = [...materiales]
  let detenido: string | null = null

  async function uno(material: PorSubir): Promise<void> {
    const marcar = (marca: MarcaDeSubida) => pasos.alCambiar(material.id, marca)
    marcar({ estado: "subiendo" })
    const fallar = (error: string) => {
      if (esDeTodos(error)) {
        detenido = error
        marcar({ estado: "espera" })
      } else marcar({ estado: "fallo", razon: error })
    }
    const creado = await material.crear()
    if (!creado.ok) return fallar(creado.error)
    const { materialId } = creado
    if (materialId === null) return marcar({ estado: "repetido" })
    try {
      await creado.enviar()
    } catch (error) {
      console.error("No pude enviar los archivos de un material", error)
      const descartado = await pasos.descartar(materialId)
      if (!descartado.ok) console.error(`No pude descartar el material ${materialId}`, descartado.error)
      return fallar(error instanceof Error ? error.message : NO_PUDE_SUBIRLO)
    }
    const confirmado = await pasos.confirmar(materialId)
    if (confirmado.ok) return marcar({ estado: "listo" })
    if (confirmado.error === YA_LO_SUBISTE) return marcar({ estado: "repetido" })
    if (confirmado.error === GUARDADO_SIN_INICIAR) return marcar({ estado: "sin_iniciar", materialId })
    fallar(confirmado.error)
  }

  async function trabajar(): Promise<void> {
    while (detenido === null) {
      const material = cola.shift()
      if (!material) return
      try {
        await uno(material)
      } catch (error) {
        console.error("Una acción del lote no respondió", error)
        pasos.alCambiar(material.id, { estado: "fallo", razon: NO_PUDE_SUBIRLO })
      }
    }
  }

  await Promise.all(Array.from({ length: A_LA_VEZ }, trabajar))
  return { detenido }
}
