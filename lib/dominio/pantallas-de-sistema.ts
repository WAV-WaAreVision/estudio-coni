import { NOMBRE_DE_LA_APP } from "@/lib/diseno/marca"

/**
 * The words of the system pages (change 28a): a page that is not there, a screen that could not load and the app
 * that could not load. The pages and ErrorDePantalla read them from here, never inline.
 */
export const TEXTOS_DE_SISTEMA = {
  noEncontrada: "No encontré esta página.",
  quizasDescartada: "Puede que la pieza se haya descartado.",
  pantallaFallida: "No pude cargar esta pantalla.",
  nadaPerdido: "No se perdió nada de lo que ya firmaste.",
  appFallida: `No pude cargar ${NOMBRE_DE_LA_APP}.`,
  puedeSerLaConexion: "Puede ser la conexión.",
  intentarDeNuevo: "Intentar de nuevo",
  irAInicio: "Ir a Inicio",
} as const
