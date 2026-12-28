import { schemaTask } from "@trigger.dev/sdk"
import { z } from "zod"
import { borrarParesDeDebate, probarDebates, TOPE_DE_LA_PRUEBA_USD, TOPE_MAXIMO_USD } from "@/lib/debates/tareas"
import { depsDeBase, depsDebates, depsFalla } from "@/lib/produccion/deps-reales"
import { alFallarDeTarea } from "@/lib/produccion/fallas"
import { COLA_DE_MANTENIMIENTO } from "./mantenimiento"

/**
 * Change 2a. Manual only (the dashboard's «Test» button or the Trigger MCP), never scheduled. On the maintenance queue,
 * so topics never merge during a trial. No retries: a rerun by hand pays only what is missing. An hour: about twenty
 * sequential requests of up to three minutes each.
 */
export const CONFIGURACION_DE_DEBATES = {
  queue: COLA_DE_MANTENIMIENTO,
  retry: { maxAttempts: 1 },
  maxDuration: 3600,
} as const

export const EntradaDeLaPrueba = z
  .object({
    limite: z.number().int().positive().optional(),
    topeUsd: z.number().positive().max(TOPE_MAXIMO_USD).default(TOPE_DE_LA_PRUEBA_USD),
  })
  .prefault({})

export const probarDebatesTask = schemaTask({
  id: "probar-debates",
  schema: EntradaDeLaPrueba,
  ...CONFIGURACION_DE_DEBATES,
  onFailure: alFallarDeTarea("probar-debates", depsFalla),
  run: async (entrada) => probarDebates(await depsDebates(), entrada),
})

export const borrarParesDeDebateTask = schemaTask({
  id: "borrar-pares-de-debate",
  schema: z.object({ desde: z.iso.datetime({ offset: true }) }),
  ...CONFIGURACION_DE_DEBATES,
  onFailure: alFallarDeTarea("borrar-pares-de-debate", depsFalla),
  run: async (entrada) => borrarParesDeDebate(depsDeBase(), entrada),
})
