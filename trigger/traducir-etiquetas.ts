import { schemaTask } from "@trigger.dev/sdk"
import { z } from "zod"
import { depsDeBase, depsFalla, depsTraduccion } from "@/lib/produccion/deps-reales"
import { alFallarDeTarea } from "@/lib/produccion/fallas"
import { aplicarTraduccion, probarTraduccion, revertirTraduccion } from "@/lib/traduccion/tareas"
import { COLA_DE_MANTENIMIENTO } from "./mantenimiento"

/**
 * Change 7a. Manual only (the dashboard's «Test» button or the Trigger MCP), never scheduled. On the maintenance queue,
 * like the model tasks. No retries: a retry would pay again, and a rerun by hand pays only what is missing. An hour:
 * about twenty sequential requests of up to three minutes each.
 */
export const CONFIGURACION_DE_TRADUCCION = {
  queue: COLA_DE_MANTENIMIENTO,
  retry: { maxAttempts: 1 },
  maxDuration: 3600,
} as const

const SinEntrada = z.object({}).default({})

export const probarTraduccionTask = schemaTask({
  id: "probar-traduccion",
  schema: SinEntrada,
  ...CONFIGURACION_DE_TRADUCCION,
  onFailure: alFallarDeTarea("probar-traduccion", depsFalla),
  run: async () => probarTraduccion(await depsTraduccion()),
})

export const aplicarTraduccionTask = schemaTask({
  id: "aplicar-traduccion",
  schema: SinEntrada,
  ...CONFIGURACION_DE_TRADUCCION,
  onFailure: alFallarDeTarea("aplicar-traduccion", depsFalla),
  run: async () => aplicarTraduccion(await depsTraduccion()),
})

export const revertirTraduccionTask = schemaTask({
  id: "revertir-traduccion",
  schema: z.object({ desde: z.iso.datetime({ offset: true }) }),
  ...CONFIGURACION_DE_TRADUCCION,
  onFailure: alFallarDeTarea("revertir-traduccion", depsFalla),
  run: async ({ desde }) => revertirTraduccion(depsDeBase(), { desde }),
})
