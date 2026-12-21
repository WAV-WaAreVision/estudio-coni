"use server"

import { z } from "zod"
import { aResultado, type Resultado } from "@/lib/acciones/resultado"
import { clienteDeServicio, conSesionDeConi } from "@/lib/acciones/servidor"
import { anotarApertura, type Busqueda, buscarIdeas } from "@/lib/buscador/buscar"
import { EntradaDeBusqueda, TEXTOS_DEL_BUSCADOR } from "@/lib/dominio/buscador"
import { Falla } from "@/lib/dominio/falla"
import { avisosReales } from "@/lib/proveedores/avisos"

/** Biblioteca › Buscar (change 1-A). Any failure reads the screen's own sentence; WAV gets the cause in the logs. */
export async function buscarAccion(entrada: unknown): Promise<Resultado<{ busqueda: Busqueda }>> {
  return conSesionDeConi("buscarAccion", EntradaDeBusqueda, entrada, (db, datos) =>
    aResultado("buscarAccion", async () => {
      try {
        const busqueda = await buscarIdeas(
          {
            db,
            servicio: clienteDeServicio,
            llaveVoyage: process.env.VOYAGE_API_KEY || undefined,
            avisos: () => avisosReales(),
            ahora: () => new Date().toISOString(),
          },
          datos,
        )
        return { busqueda }
      } catch (error) {
        console.error("La búsqueda falló", error)
        throw new Falla(TEXTOS_DEL_BUSCADOR.error)
      }
    }),
  )
}

const Apertura = z.object({ busquedaId: z.uuid(), afirmacionId: z.uuid() })

/** Fire and forget from the screen: a failure is logged and never stops her from opening the claim. */
export async function abrirResultadoAccion(entrada: unknown): Promise<Resultado> {
  return conSesionDeConi("abrirResultadoAccion", Apertura, entrada, (db, datos) =>
    aResultado("abrirResultadoAccion", async () => {
      await anotarApertura(db, datos)
      return {}
    }),
  )
}
