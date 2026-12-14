import { schemaTask } from "@trigger.dev/sdk"
import { z } from "zod"
import {
  aplicarAtribucion,
  MATERIALES_DEL_SIMPOSIO,
  probarAtribucion,
  revertirAtribucion,
} from "@/lib/atribucion/tareas"
import { depsAtribucion, depsDeAtribucionGratis, depsFalla } from "@/lib/produccion/deps-reales"
import { alFallarDeTarea } from "@/lib/produccion/fallas"
import { COLA_DE_MANTENIMIENTO } from "./mantenimiento"

/**
 * Change 5e. Manual only (the dashboard's «Test» button or the Trigger MCP). `probar-atribucion` reads the captions
 * committed under `lib/atribucion/subtitulos/` (Trigger never fetches YouTube) and pays only Claude, for the speakers'
 * turns and the voices. No retries: a retry would pay again, and a rerun by hand pays only what is missing (both paid
 * steps keep their files). An hour: if six videos do not fit, rerun `probar-atribucion` and it goes on where it stopped.
 */
export const CONFIGURACION_DE_ATRIBUCION = {
  queue: COLA_DE_MANTENIMIENTO,
  retry: { maxAttempts: 1 },
  maxDuration: 3600,
} as const

const Materiales = z
  .array(z.uuid())
  .min(1)
  .default([...MATERIALES_DEL_SIMPOSIO])

export const probarAtribucionTask = schemaTask({
  id: "probar-atribucion",
  schema: z.object({ materiales: Materiales, topeUsd: z.number().positive().default(5) }).prefault({}),
  ...CONFIGURACION_DE_ATRIBUCION,
  onFailure: alFallarDeTarea("probar-atribucion", depsFalla),
  run: async (entrada, { ctx }) => probarAtribucion(await depsAtribucion(ctx.run.id), entrada),
})

/** `confirmar`: names Federico approves after reading probar's report, one per voice (see docs/TRASPASO.md, 5e). */
export const EntradaDeAplicar = z
  .object({
    materiales: Materiales,
    confirmar: z
      .array(z.object({ materialId: z.uuid(), etiqueta: z.string().min(1), nombre: z.string().min(1) }))
      .default([]),
  })
  .prefault({})

export const aplicarAtribucionTask = schemaTask({
  id: "aplicar-atribucion",
  schema: EntradaDeAplicar,
  ...CONFIGURACION_DE_ATRIBUCION,
  onFailure: alFallarDeTarea("aplicar-atribucion", depsFalla),
  run: async (entrada) => aplicarAtribucion(depsDeAtribucionGratis(), entrada),
})

export const revertirAtribucionTask = schemaTask({
  id: "revertir-atribucion",
  schema: z.object({ materiales: Materiales }).prefault({}),
  ...CONFIGURACION_DE_ATRIBUCION,
  onFailure: alFallarDeTarea("revertir-atribucion", depsFalla),
  run: async (entrada) => revertirAtribucion(depsDeAtribucionGratis(), entrada),
})
