import { pool } from "../integration/db"
import { limpiarTaller, sembrarCuatroTemas, sembrarHistorial, sembrarPar, uno } from "../integration/taller-siembra"
import { limpiarDisparos, limpiarPresupuesto } from "./ayudas"

// The Taller's scene (change 21a): the integration tests' pair, so the e2e and `pnpm test:db` share one seed.

export async function limpiarEscenaDelTaller(): Promise<void> {
  await limpiarTaller()
  limpiarDisparos()
}

/** Impostor (Instagram strong, LinkedIn medium) and TDAH (Instagram strong plus the TDAH layer), two authors each. */
export async function sembrarEscenaDelTaller(): Promise<{ impostor: string; tdah: string; afirmaciones: string[] }> {
  await limpiarEscenaDelTaller()
  // A month with room for a round: an earlier spec's spend must not block «Combinar».
  await limpiarPresupuesto()
  return sembrarPar()
}

const ENFOQUES = ["contraste", "mito_y_evidencia", "escena", "pregunta_espejo", "caso"] as const

/**
 * Plays `taller-combinar` for the newest round, as the engine's e2e plays its run: takes it and stores five visible
 * options in five approaches with `guardar_opciones_taller`, at the attempt the app dispatched.
 */
export async function escribirOpcionesComoLaTarea(afirmaciones: readonly string[]): Promise<void> {
  const ronda = await uno(
    "update public.rondas_taller set estado = 'generando', tomada_en = now() where id = (select id from public.rondas_taller order by pedida_en desc limit 1) returning id",
  )
  const opciones = ENFOQUES.map((enfoque, i) => ({
    orden: i + 1,
    enfoque,
    red: "instagram",
    formato: "reel",
    pilar: "game-over-impostora",
    nivelEvidencia: "medio",
    advertencias: [],
    gancho: `Opción ${i + 1}: cuando la impostora tiene TDAH`,
    desarrollo: "Desarrollo de prueba.",
    visible: true,
    motivoRechazo: null,
    respaldo: [
      { afirmacionId: afirmaciones[0], aporte: "dato" },
      { afirmacionId: afirmaciones[1], aporte: "contexto" },
    ],
  }))
  const { rows } = await pool.query<{ ok: boolean }>(
    "select public.guardar_opciones_taller($1, (select intento from public.rondas_taller where id = $1), $2::jsonb, 0.2) as ok",
    [ronda, JSON.stringify(opciones)],
  )
  if (rows[0]?.ok !== true) throw new Error("La escena no pudo guardar las opciones de la ronda")
}

/**
 * 21b's scene: the four topics and `combinaciones` of Coni's own combinations of impostor with TDAH (each with a saved
 * «Contraste» and a weak «Escena»), with room in the month for a round.
 */
export async function sembrarEscenaDeSugerencias(combinaciones = 10): Promise<{
  impostor: string
  tdah: string
  liderazgo: string
  autocuidado: string
}> {
  await limpiarEscenaDelTaller()
  await limpiarPresupuesto()
  const temas = await sembrarCuatroTemas()
  await sembrarHistorial([temas.impostor, temas.tdah], combinaciones)
  return temas
}
