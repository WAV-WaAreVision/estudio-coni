import { NOMBRE_DE_RED, type RedDelTaller } from "./seleccion"

/** Coni's own combinations before the Taller suggests pairs (spec, «después de unas 10 combinaciones mías»). */
export const COMBINACIONES_PARA_SUGERIR = 10
/** Mirrors the check on `taller_sugerencias.razon` (migration 20261208000600). */
export const LARGO_MAXIMO_DE_RAZON = 300

export function textoDelUmbral(llevas: number): string {
  return `Cuando lleves ${COMBINACIONES_PARA_SUGERIR} combinaciones te sugiero pares. Llevas ${llevas}.`
}

const conMayuscula = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1)

function recortar(texto: string): string {
  return texto.length <= LARGO_MAXIMO_DE_RAZON ? texto : `${texto.slice(0, LARGO_MAXIMO_DE_RAZON - 1)}…`
}

/**
 * Plain Spanish: her habit, the pair to try, what backs it. «Personas citadas», not «autoras»: the author's gender is
 * not stored (spec amendment 7). The network comes from the topics' pillars per network, never invented.
 */
export function razonDeSugerencia(e: {
  habitual: readonly [string, string] | null
  nuevo: readonly [string, string]
  autores: number
  red: RedDelTaller | null
  /** Change 13: the pair's network performs above her average. False until it exists. */
  rindeFuerte: boolean
}): string {
  const pregunta = `¿Probaste ${e.nuevo[0]} con ${e.nuevo[1]}?`
  const extra: string[] = []
  if (e.autores > 0) extra.push(`comparten ${e.autores} ${e.autores === 1 ? "persona citada" : "personas citadas"}`)
  if (e.red) extra.push(`en ${NOMBRE_DE_RED[e.red]} ${e.rindeFuerte ? "rinde fuerte" : "calzan bien"}`)
  const completa = [
    ...(e.habitual ? [`Combinas seguido ${e.habitual[0]} con ${e.habitual[1]}.`] : []),
    pregunta,
    ...(extra.length > 0 ? [`${conMayuscula(extra.join(" y "))}.`] : []),
  ].join(" ")
  return completa.length <= LARGO_MAXIMO_DE_RAZON ? completa : recortar(pregunta)
}

export function razonDeExploracion(a: string, b: string): string {
  const [x, y] = [a, b].toSorted((p, q) => p.localeCompare(q, "es"))
  return recortar(`Algo distinto a lo habitual: ${x} con ${y}.`)
}
