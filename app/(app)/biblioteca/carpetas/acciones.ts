"use server"

import { randomUUID } from "node:crypto"
import { revalidatePath } from "next/cache"
import type { z } from "zod"
import {
  CierreDeSubida,
  cancelarLote,
  cerrarSubida,
  type DepsLotes,
  deshacerCancelacion,
  pausarLote,
  reintentarLote,
  SobreLote,
  seguirLote,
} from "@/lib/acciones/lotes"
import type { Resultado } from "@/lib/acciones/resultado"
import { conSesionDeConi, disparosDeBibliotecaDeLaApp } from "@/lib/acciones/servidor"

const deps = (db: DepsLotes["db"]): DepsLotes => ({ db, disparar: disparosDeBibliotecaDeLaApp(), nuevoId: randomUUID })

/** A folder changes its materials, so the whole Biblioteca is drawn again. A refusal too: her screen was behind. */
function refrescar<T extends object>(resultado: Resultado<T>): Resultado<T> {
  revalidatePath("/biblioteca", "layout")
  return resultado
}

export async function pausarLoteAccion(loteId: string) {
  return refrescar(await conSesionDeConi("pausarLote", SobreLote, { loteId }, (db, d) => pausarLote({ db }, d.loteId)))
}

export async function seguirLoteAccion(loteId: string) {
  return refrescar(
    await conSesionDeConi("seguirLote", SobreLote, { loteId }, (db, d) => seguirLote(deps(db), d.loteId)),
  )
}

export async function reintentarLoteAccion(loteId: string) {
  return refrescar(
    await conSesionDeConi("reintentarLote", SobreLote, { loteId }, (db, d) => reintentarLote(deps(db), d.loteId)),
  )
}

export async function cancelarLoteAccion(loteId: string): Promise<Resultado<{ borrados: number }>> {
  return refrescar(
    await conSesionDeConi("cancelarLote", SobreLote, { loteId }, (db, d) => cancelarLote({ db }, d.loteId)),
  )
}

export async function deshacerCancelacionAccion(loteId: string) {
  return refrescar(
    await conSesionDeConi("deshacerCancelacion", SobreLote, { loteId }, (db, d) =>
      deshacerCancelacion({ db }, d.loteId),
    ),
  )
}

export async function cerrarSubidaAccion(cierre: z.input<typeof CierreDeSubida>) {
  return refrescar(await conSesionDeConi("cerrarSubida", CierreDeSubida, cierre, (db, d) => cerrarSubida({ db }, d)))
}
