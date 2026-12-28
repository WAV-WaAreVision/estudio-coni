import { VEREDICTOS_DE_DEBATE, type VeredictoDeDebate } from "./debates"

/** Closest first: the order the report lists them and the samples are taken. */
export const BANDAS_DE_SIMILITUD = ["0,80 o más", "0,75 a 0,80", "0,70 a 0,75", "menos de 0,70"] as const
export type BandaDeSimilitud = (typeof BANDAS_DE_SIMILITUD)[number]

/** How many `coinciden` and how many `no_comparables` the report shows. */
export const MUESTRA_POR_VEREDICTO = 10

export function bandaDe(similitud: number): BandaDeSimilitud {
  if (similitud >= 0.8) return "0,80 o más"
  if (similitud >= 0.75) return "0,75 a 0,80"
  return similitud >= 0.7 ? "0,70 a 0,75" : "menos de 0,70"
}

export interface IdeaDelInforme {
  id: string
  texto: string
  postura: string | null
  autor: string | null
  material: string | null
}

export interface ParRevisado {
  a: IdeaDelInforme
  b: IdeaDelInforme
  veredicto: VeredictoDeDebate
  razon: string
  dependeDe: string[]
  seguro: boolean
  similitud: number
  mismoTema: boolean
}

export type Conteo = Record<VeredictoDeDebate, number>

export interface InformeDeDebates {
  pares: number
  porVeredicto: Conteo
  porBanda: Record<BandaDeSimilitud, Conteo>
  porTema: { mismoTema: Conteo; otroTema: Conteo }
  /** Every `contradicen` and then every `matizan`; within each, the sure ones first and then the closest. */
  debates: ParRevisado[]
  /** To check what was thrown away: some of each, spread over the bands. */
  muestra: { coinciden: ParRevisado[]; noComparables: ParRevisado[] }
}

function contar(pares: readonly ParRevisado[]): Conteo {
  const conteo: Conteo = { contradicen: 0, matizan: 0, coinciden: 0, no_comparables: 0 }
  for (const par of pares) conteo[par.veredicto] += 1
  return conteo
}

const porCercania = (x: ParRevisado, y: ParRevisado) =>
  y.similitud - x.similitud || (x.a.id + x.b.id < y.a.id + y.b.id ? -1 : 1)

/** One pair of each band in turn, closest first, until there are `maximo` or none left. */
function repartidos(pares: readonly ParRevisado[], maximo: number): ParRevisado[] {
  const colas = BANDAS_DE_SIMILITUD.map((banda) =>
    pares.filter((p) => bandaDe(p.similitud) === banda).sort(porCercania),
  )
  const vueltas = Math.max(0, ...colas.map((cola) => cola.length))
  return Array.from({ length: vueltas }, (_, i) => colas.flatMap((cola) => cola.slice(i, i + 1)))
    .flat()
    .slice(0, maximo)
}

export function armarInforme(pares: readonly ParRevisado[]): InformeDeDebates {
  const de = (veredicto: VeredictoDeDebate) => pares.filter((p) => p.veredicto === veredicto)
  const enBanda = (banda: BandaDeSimilitud) => contar(pares.filter((p) => bandaDe(p.similitud) === banda))
  const orden = (p: ParRevisado) => VEREDICTOS_DE_DEBATE.indexOf(p.veredicto)
  return {
    pares: pares.length,
    porVeredicto: contar(pares),
    porBanda: {
      "0,80 o más": enBanda("0,80 o más"),
      "0,75 a 0,80": enBanda("0,75 a 0,80"),
      "0,70 a 0,75": enBanda("0,70 a 0,75"),
      "menos de 0,70": enBanda("menos de 0,70"),
    },
    porTema: {
      mismoTema: contar(pares.filter((p) => p.mismoTema)),
      otroTema: contar(pares.filter((p) => !p.mismoTema)),
    },
    debates: [...de("contradicen"), ...de("matizan")].sort(
      (x, y) => orden(x) - orden(y) || Number(y.seguro) - Number(x.seguro) || porCercania(x, y),
    ),
    muestra: {
      coinciden: repartidos(de("coinciden"), MUESTRA_POR_VEREDICTO),
      noComparables: repartidos(de("no_comparables"), MUESTRA_POR_VEREDICTO),
    },
  }
}
