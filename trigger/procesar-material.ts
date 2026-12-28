import { idempotencyKeys, schemaTask } from "@trigger.dev/sdk"
import { z } from "zod"
import { claveProcesarMaterial } from "@/lib/acciones/disparos"
import { alFallarMaterial } from "@/lib/ingesta/falla-material"
import { procesarMaterial } from "@/lib/ingesta/procesar"
import { depsFalla, depsProcesar } from "@/lib/produccion/deps-reales"
import { decisionSinRepetirCobro } from "@/lib/produccion/reintentos"

/** A billed failure (refusal, cut, an answer out of schema) is never paid again: Coni retries the material herself. */
export const reintentoDeMaterial = ({ error }: { error: unknown }) => decisionSinRepetirCobro(error)

/** Shared with `procesar-material-de-lote`: the same work, in another queue. */
export const CONFIGURACION_DE_MATERIAL = {
  schema: z.object({ materialId: z.string().uuid() }),
  // 2 GB of memory for ffmpeg and up to 600 frames; the video itself stays on the machine's 10 GB disk.
  machine: "medium-1x",
  // An hour of audio is transcribed and read chunk by chunk: longer than the 900 s of the config.
  maxDuration: 1800,
  catchError: reintentoDeMaterial,
} as const

/** Once the retries are over: the material says why, in words Coni can read, and WAV is told. */
export const fallarMaterial = ({
  payload,
  error,
  ctx,
}: {
  payload: { materialId: string }
  error: unknown
  ctx: { run: { id: string }; task: { id: string } }
}) => alFallarMaterial(depsFalla(), { materialId: payload.materialId, corrida: ctx.run.id, tarea: ctx.task.id, error })

export async function correrMaterial(
  materialId: string,
  corrida: string,
  seguir: (materialId: string, corrida: string) => Promise<void>,
) {
  return procesarMaterial(await depsProcesar(corrida, (id) => seguir(id, corrida)), materialId)
}

export const procesarMaterialTask = schemaTask({
  ...CONFIGURACION_DE_MATERIAL,
  id: "procesar-material",
  queue: { concurrencyLimit: 2 },
  onFailure: fallarMaterial,
  run: ({ materialId }, { ctx }) => correrMaterial(materialId, ctx.run.id, seguirEnOtraCorrida),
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
