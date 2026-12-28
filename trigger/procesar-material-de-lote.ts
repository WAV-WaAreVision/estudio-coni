import { idempotencyKeys, queue, schemaTask } from "@trigger.dev/sdk"
import { claveProcesarMaterial } from "@/lib/acciones/disparos"
import { CONFIGURACION_DE_MATERIAL, correrMaterial, fallarMaterial } from "./procesar-material"

/** A folder's own queue: what Coni uploads alone never waits behind it. */
export const COLA_DE_LOTES = queue({ name: "material-de-lote", concurrencyLimit: 2 })

/** Seconds a chained run is moved up in the queue. */
const ADELANTO_DE_LO_EMPEZADO = 7 * 24 * 60 * 60

export const procesarMaterialDeLoteTask = schemaTask({
  ...CONFIGURACION_DE_MATERIAL,
  id: "procesar-material-de-lote",
  queue: COLA_DE_LOTES,
  onFailure: fallarMaterial,
  run: ({ materialId }, { ctx }) => correrMaterial(materialId, ctx.run.id, seguirEnOtraCorrida),
})

/**
 * As in `procesar-material`: a long material goes on in a new run, which stays in this queue. Behind the
 * rest of the folder it would expire (`ttl`) or be rescued as dead, so it goes before any material not started yet.
 */
async function seguirEnOtraCorrida(materialId: string, corrida: string): Promise<void> {
  const idempotencyKey = await idempotencyKeys.create(claveProcesarMaterial(materialId, `sigue-${corrida}`), {
    scope: "global",
  })
  await procesarMaterialDeLoteTask.trigger(
    { materialId },
    { idempotencyKey, idempotencyKeyTTL: "1d", ttl: "1h", priority: ADELANTO_DE_LO_EMPEZADO },
  )
}
