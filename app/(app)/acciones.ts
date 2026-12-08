"use server"

import { redirect } from "next/navigation"
import { leerIndicadorDeGasto } from "@/lib/datos/indicador-de-gasto"
import type { Indicador } from "@/lib/presupuesto/indicador"
import { RUTA_DE_INGRESO } from "@/lib/sesion/rutas"
import { createActionClient } from "@/lib/supabase/action"

export async function cerrarSesionAccion(): Promise<void> {
  const db = await createActionClient()
  // This device only: her phone and the computer where WAV helps her are separate sessions.
  await db.auth.signOut({ scope: "local" })
  redirect(RUTA_DE_INGRESO)
}

/** The month's line again after a client navigation (spec 28c): the layout does not render again. Never throws. */
export async function leerIndicadorAccion(): Promise<Indicador | null> {
  return leerIndicadorDeGasto()
}
