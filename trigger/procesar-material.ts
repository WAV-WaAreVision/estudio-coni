import { idempotencyKeys, schemaTask } from "@trigger.dev/sdk"
import { z } from "zod"
import { claveProcesarMaterial } from "@/lib/acciones/disparos"
import { alFallarMaterial } from "@/lib/ingesta/falla-material"
import { procesarMaterial } from "@/lib/ingesta/procesar"
import { depsFalla, depsProcesar } from "@/lib/produccion/deps-reales"
import { decisionSinRepetirCobro } from "@/lib/produccion/reintentos"

/** A billed failure (refusal, cut, an answer out of schema) is never paid again: Coni retries the material herself. */
export const reintentoDeMaterial = ({ error }: { error: unknown }) => decisionSinRepetirCobro(error)

export const procesarMaterialTask = schemaTask({
  id: "procesar-material",
  schema: z.object({ materialId: z.string().uuid() }),
  // Two materials at a time: each one holds a video or a PDF in memory and calls paid providers.
  queue: { concurrencyLimit: 2 },
  // A video of an hour is transcribed and read frame by frame: longer than the 900 s of the config.
  maxDuration: 1800,
  catchError: reintentoDeMaterial,
  // Once the retries are over: the material says why, in words Coni can read, and WAV is told.
  onFailure: ({ payload, error, ctx }) =>
    alFallarMaterial(depsFalla(), { materialId: payload.materialId, corrida: ctx.run.id, error }),
  run: async ({ materialId }, { ctx }) =>
    procesarMaterial(await depsProcesar(ctx.run.id, (id) => seguirEnOtraCorrida(id, ctx.run.id)), materialId),
})

/**
 * A long material goes on in a new run (change 5c). Global key per run: a retry of this run that asks again starts no
 * second one. A run still queued after an hour expires; the dead-run rescue (two hours after the hand-off) then offers
 * Coni «Reintentar».
 */
async function seguirEnOtraCorrida(materialId: string, corrida: string): Promise<void> {
  const idempotencyKey = await idempotencyKeys.create(claveProcesarMaterial(materialId, `sigue-${corrida}`), {
    scope: "global",
  })
  await procesarMaterialTask.trigger({ materialId }, { idempotencyKey, idempotencyKeyTTL: "1d", ttl: "1h" })
}
