"use server"

import type { SupabaseClient } from "@supabase/supabase-js"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import type { Resultado } from "@/lib/acciones/resultado"
import { conSesionDeConi, disparosDeBibliotecaDeLaApp } from "@/lib/acciones/servidor"
import {
  combinar,
  type DepsTaller,
  descartarSugerencia,
  deshacer,
  pedirMas,
  reaccionar,
  reintentar,
} from "@/lib/acciones/taller"
import { ENTRADAS_DEL_TALLER, MOTIVOS_DE_DESCARTE, RUTA_DEL_TALLER } from "@/lib/dominio/taller/seleccion"
import type { Database } from "@/lib/supabase/database.types"

function deps(db: SupabaseClient<Database>): DepsTaller {
  return { db, disparar: disparosDeBibliotecaDeLaApp(), ahora: () => new Date() }
}

const Id = z.uuid()

const Combinacion = z.object({
  temas: z.array(Id).min(1).max(4),
  entrada: z.enum(ENTRADAS_DEL_TALLER),
  ideaOrigen: Id.nullable(),
  sugerenciaId: Id.nullable().optional(),
})

const Reaccion = z.object({
  opcionId: Id,
  reaccion: z.enum(["guardada", "descartada"]),
  motivo: z.enum(MOTIVOS_DE_DESCARTE).nullable(),
  gancho: z.string().max(400).nullable(),
})

function refrescarTaller<T extends object>(resultado: Resultado<T>): Resultado<T> {
  if (resultado.ok) revalidatePath(RUTA_DEL_TALLER, "layout")
  return resultado
}

/** A saved option lands in the bank: the Biblioteca's ideas and the home's. */
function refrescarConBanco<T extends object>(resultado: Resultado<T>): Resultado<T> {
  if (resultado.ok) {
    revalidatePath("/biblioteca", "layout")
    revalidatePath("/ideas")
  }
  return resultado
}

/** The client navigates to the new combination with the id it gets back; never `redirect()`. */
export async function combinarAccion(entrada: unknown): Promise<Resultado<{ combinacionId: string }>> {
  return conSesionDeConi("combinar", Combinacion, entrada, (db, datos) => combinar(deps(db), datos))
}

export async function pedirMasAccion(entrada: unknown): Promise<Resultado> {
  return refrescarTaller(
    await conSesionDeConi("pedirMas", z.object({ combinacionId: Id }), entrada, (db, datos) =>
      pedirMas(deps(db), datos),
    ),
  )
}

export async function reintentarAccion(entrada: unknown): Promise<Resultado> {
  return refrescarTaller(
    await conSesionDeConi("reintentar", z.object({ rondaId: Id }), entrada, (db, datos) => reintentar(deps(db), datos)),
  )
}

export async function reaccionarAccion(entrada: unknown): Promise<Resultado<{ ideaId: string | null }>> {
  return refrescarConBanco(
    await conSesionDeConi("reaccionar", Reaccion, entrada, (db, datos) => reaccionar(deps(db), datos)),
  )
}

export async function deshacerAccion(entrada: unknown): Promise<Resultado> {
  return refrescarConBanco(
    await conSesionDeConi("deshacer", z.object({ opcionId: Id }), entrada, (db, datos) => deshacer(deps(db), datos)),
  )
}

/** Free: the suggestion leaves the Taller's entry, which the refresh redraws without it. */
export async function descartarSugerenciaAccion(entrada: unknown): Promise<Resultado> {
  return refrescarTaller(
    await conSesionDeConi("descartarSugerencia", z.object({ sugerenciaId: Id }), entrada, (db, datos) =>
      descartarSugerencia({ db }, datos),
    ),
  )
}
