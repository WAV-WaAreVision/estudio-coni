import type { DepsSubir } from "@/lib/acciones/biblioteca"

const noEsperado = async () => {
  throw new Error("Esta prueba no esperaba mirar un enlace de audio.")
}
export const SIN_ENLACES: DepsSubir["enlaces"] = { episodio: noEsperado, audio: noEsperado }
