import { queue, schemaTask } from "@trigger.dev/sdk"
import { depsFalla, depsTaller, servicioDelTaller } from "@/lib/produccion/deps-reales"
import { decisionDeReintento } from "@/lib/produccion/reintentos"
import { alFallarElTaller, ENTRADA_DEL_TALLER, ejecutarTaller } from "@/lib/taller/tarea"

/** Its own queue: a round never waits behind the Sunday engine, and two rounds never pay at once. */
export const COLA_DEL_TALLER = queue({ name: "taller", concurrencyLimit: 1 })

// One Claude call of at most 180 s (CLAUDE_ESPERA_MOTOR_MS) plus the reads and the write.
export const CONFIGURACION_TALLER = { id: "taller-combinar", queue: COLA_DEL_TALLER, maxDuration: 300 } as const

export const tallerCombinarTask = schemaTask({
  ...CONFIGURACION_TALLER,
  schema: ENTRADA_DEL_TALLER,
  catchError: ({ error }) => decisionDeReintento(error),
  onFailure: alFallarElTaller(depsFalla),
  run: async (entrada) => ejecutarTaller(entrada, depsTaller, servicioDelTaller),
})
