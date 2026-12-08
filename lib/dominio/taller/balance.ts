import { NOMBRE_DE_RED, REDES_DEL_TALLER, type RedDelTaller } from "./seleccion"

export const DIAS_DEL_BALANCE = 30
export const MAXIMO_DE_AVISOS_DE_BALANCE = 2
const MS_POR_DIA = 86_400_000

/** An active pillar with a network, never a layer (`pilaresParaElegir`). */
export interface PilarActivo {
  slug: string
  nombreCorto: string
  red: RedDelTaller
}

export interface PilarTocado {
  slug: string
  red: RedDelTaller
}

export function delUltimoMes<T extends { creadaEn: string }>(combinaciones: readonly T[], ahora: number): T[] {
  const desde = ahora - DIAS_DEL_BALANCE * MS_POR_DIA
  return combinaciones.filter((c) => Date.parse(c.creadaEn) >= desde)
}

/** A combination touches every pillar with a network of its topics (layers are already out). */
export function pilaresDeCombinacion(
  temas: readonly string[],
  pilaresDeTema: ReadonlyMap<string, { pilares: readonly { slug: string; red: RedDelTaller | null }[] }>,
): PilarTocado[] {
  return temas.flatMap((id) =>
    (pilaresDeTema.get(id)?.pilares ?? []).flatMap((p) => (p.red === null ? [] : [{ slug: p.slug, red: p.red }])),
  )
}

/** Networks, then active pillars, with no combination this month. Only informs, never blocks. */
export function avisosDeBalance(
  delMes: readonly { pilares: readonly PilarTocado[] }[],
  activos: readonly PilarActivo[],
): string[] {
  const tocados = new Set(delMes.flatMap((c) => c.pilares.map((p) => `${p.red}:${p.slug}`)))
  const redes = new Set(delMes.flatMap((c) => c.pilares.map((p) => p.red)))
  return [
    ...REDES_DEL_TALLER.filter((red) => !redes.has(red) && activos.some((p) => p.red === red)).map(
      (red) => `Este mes no combinaste nada para ${NOMBRE_DE_RED[red]}.`,
    ),
    ...activos
      .filter((p) => redes.has(p.red) && !tocados.has(`${p.red}:${p.slug}`))
      .map((p) => `Este mes no combinaste nada del pilar ${p.nombreCorto} en ${NOMBRE_DE_RED[p.red]}.`),
  ].slice(0, MAXIMO_DE_AVISOS_DE_BALANCE)
}
