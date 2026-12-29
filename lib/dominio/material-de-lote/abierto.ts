/** Open everywhere since the staging trial of 29-12-2026; `SUBIR_CARPETA_ABIERTA=0` closes it without a code change. */
export const carpetaAbierta = (): boolean => process.env.SUBIR_CARPETA_ABIERTA !== "0"
