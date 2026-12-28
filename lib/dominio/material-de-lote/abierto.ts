/** Set to true in its own commit once `procesar-material-de-lote` is deployed in production (8a-1 rollout, step 4). */
const ABIERTA_PARA_TODOS: boolean = false

/** Staging and the E2E open it before production does. */
export const carpetaAbierta = (): boolean => ABIERTA_PARA_TODOS || process.env.SUBIR_CARPETA_ABIERTA === "1"
