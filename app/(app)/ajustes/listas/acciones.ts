"use server"

import { revalidatePath } from "next/cache"
import type { z } from "zod"
import {
  AsignacionDeOtros,
  asignarOtros,
  CambioDeLista,
  ConfirmacionDeOtros,
  cambiarLista,
  confirmarOtros,
  DescarteDeLista,
  descartarBorrador,
  PublicacionDeLista,
  publicarLista,
  VueltaDeLista,
  volverAVersion,
} from "@/lib/acciones/listas"
import type { Resultado } from "@/lib/acciones/resultado"
import { conSesionDeConi } from "@/lib/acciones/servidor"

/**
 * A list change shows in Ajustes' lists and, once published or assigned, in every label of the Biblioteca, in «Mis
 * tipos» (a hook fusion) and in the weekly batch Inicio counts: the whole app redraws, as ideas and piezas do.
 */
async function refrescar<T extends object>(resultado: Resultado<T>): Promise<Resultado<T>> {
  if (resultado.ok) revalidatePath("/", "layout")
  return resultado
}

export async function cambiarListaAccion(cambio: z.input<typeof CambioDeLista>) {
  return refrescar(await conSesionDeConi("cambiarLista", CambioDeLista, cambio, (db, d) => cambiarLista({ db }, d)))
}

export async function descartarBorradorAccion(descarte: z.input<typeof DescarteDeLista>) {
  return refrescar(
    await conSesionDeConi("descartarBorrador", DescarteDeLista, descarte, (db, d) => descartarBorrador({ db }, d)),
  )
}

export async function publicarListaAccion(publicacion: z.input<typeof PublicacionDeLista>) {
  return refrescar(
    await conSesionDeConi("publicarLista", PublicacionDeLista, publicacion, (db, d) => publicarLista({ db }, d)),
  )
}

export async function volverAVersionAccion(vuelta: z.input<typeof VueltaDeLista>) {
  return refrescar(await conSesionDeConi("volverAVersion", VueltaDeLista, vuelta, (db, d) => volverAVersion({ db }, d)))
}

export async function asignarOtrosAccion(asignacion: z.input<typeof AsignacionDeOtros>) {
  return refrescar(
    await conSesionDeConi("asignarOtros", AsignacionDeOtros, asignacion, (db, d) => asignarOtros({ db }, d)),
  )
}

export async function confirmarOtrosAccion(confirmacion: z.input<typeof ConfirmacionDeOtros>) {
  return refrescar(
    await conSesionDeConi("confirmarOtros", ConfirmacionDeOtros, confirmacion, (db, d) => confirmarOtros({ db }, d)),
  )
}
