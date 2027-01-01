import { ERROR_GENERICO, type Resultado } from "@/lib/acciones/resultado"

/** A rejected action (the network, the server) must not leave the button spinning or break the screen. */
export async function pedir<T extends object>(accion: () => Promise<Resultado<T>>): Promise<Resultado<T>> {
  try {
    return await accion()
  } catch (fallo) {
    console.error("Una acción de Subir no respondió", fallo)
    return { ok: false, error: ERROR_GENERICO }
  }
}
