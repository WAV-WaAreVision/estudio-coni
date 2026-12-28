import { ERROR_SESION_VENCIDA, type Resultado } from "@/lib/acciones/resultado"
import { YA_LO_SUBISTE } from "@/lib/dominio/biblioteca/subir"

export type EstadoDeSubida = "espera" | "subiendo" | "listo" | "repetido" | "fallo"

export interface PorSubir {
  id: string
  /** Creates the row; `null` when it was already there. */
  crear: () => Promise<Resultado<{ materialId: string | null; enviar: () => Promise<void> }>>
}

export interface PasosDeLote {
  confirmar: (materialId: string) => Promise<Resultado>
  descartar: (materialId: string) => Promise<Resultado>
  alCambiar: (id: string, estado: EstadoDeSubida, razon?: string) => void
}

const A_LA_VEZ = 2
export const NO_PUDE_SUBIRLO = "No pude subirlo. Revisa tu conexión."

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
  esDeTodos: (error: string) => boolean = (error) => error === ERROR_SESION_VENCIDA,
): Promise<Detenido> {
  const cola = [...materiales]
  let detenido: string | null = null

  async function uno(material: PorSubir): Promise<void> {
    pasos.alCambiar(material.id, "subiendo")
    const fallar = (error: string) => {
      if (esDeTodos(error)) {
        detenido = error
        pasos.alCambiar(material.id, "espera")
      } else pasos.alCambiar(material.id, "fallo", error)
    }
    const creado = await material.crear()
    if (!creado.ok) return fallar(creado.error)
    const { materialId } = creado
    if (materialId === null) return pasos.alCambiar(material.id, "repetido")
    try {
      await creado.enviar()
    } catch (error) {
      console.error("No pude enviar los archivos de un material", error)
      const descartado = await pasos.descartar(materialId)
      if (!descartado.ok) console.error(`No pude descartar el material ${materialId}`, descartado.error)
      return fallar(error instanceof Error ? error.message : NO_PUDE_SUBIRLO)
    }
    const confirmado = await pasos.confirmar(materialId)
    if (confirmado.ok) return pasos.alCambiar(material.id, "listo")
    if (confirmado.error === YA_LO_SUBISTE) return pasos.alCambiar(material.id, "repetido")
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
        pasos.alCambiar(material.id, "fallo", NO_PUDE_SUBIRLO)
      }
    }
  }

  await Promise.all(Array.from({ length: A_LA_VEZ }, trabajar))
  return { detenido }
}
