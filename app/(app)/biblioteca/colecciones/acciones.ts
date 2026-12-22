"use server"

import { revalidatePath } from "next/cache"
import type { z } from "zod"
import {
  AgregarAColeccion,
  agregarAColeccion,
  BorrarColeccion,
  borrarColeccion,
  QuitarDeColeccion,
  quitarDeColeccion,
  RenombrarColeccion,
  renombrarColeccion,
} from "@/lib/acciones/colecciones"
import type { Resultado } from "@/lib/acciones/resultado"
import { conSesionDeConi } from "@/lib/acciones/servidor"
import { RUTA_DE_BUSCAR } from "@/lib/dominio/buscador"
import { type ColeccionBreve, RUTA_DE_COLECCIONES } from "@/lib/dominio/colecciones"

/** The list and every collection (layout), and Buscar, whose page passes the collections to the picker. */
function refrescar<T extends object>(resultado: Resultado<T>): Resultado<T> {
  if (resultado.ok) {
    revalidatePath(RUTA_DE_COLECCIONES, "layout")
    revalidatePath(RUTA_DE_BUSCAR)
  }
  return resultado
}

export async function agregarAColeccionAccion(
  entrada: z.input<typeof AgregarAColeccion>,
): Promise<Resultado<{ coleccion: ColeccionBreve; yaEstaba: boolean }>> {
  return refrescar(
    await conSesionDeConi("agregarAColeccion", AgregarAColeccion, entrada, (db, datos) =>
      agregarAColeccion({ db }, datos),
    ),
  )
}

export async function quitarDeColeccionAccion(entrada: z.input<typeof QuitarDeColeccion>): Promise<Resultado> {
  return refrescar(
    await conSesionDeConi("quitarDeColeccion", QuitarDeColeccion, entrada, (db, datos) =>
      quitarDeColeccion({ db }, datos),
    ),
  )
}

export async function renombrarColeccionAccion(entrada: z.input<typeof RenombrarColeccion>): Promise<Resultado> {
  return refrescar(
    await conSesionDeConi("renombrarColeccion", RenombrarColeccion, entrada, (db, datos) =>
      renombrarColeccion({ db }, datos),
    ),
  )
}

export async function borrarColeccionAccion(entrada: z.input<typeof BorrarColeccion>): Promise<Resultado> {
  return refrescar(
    await conSesionDeConi("borrarColeccion", BorrarColeccion, entrada, (db, datos) => borrarColeccion({ db }, datos)),
  )
}
