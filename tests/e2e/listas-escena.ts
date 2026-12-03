import { expect, type Page } from "@playwright/test"
import { asumir, comoConi, pool } from "../integration/db"
import { borrador, type Cambio, GUARDAR, PUBLICAR, restaurarListas, type Valor } from "../integration/listas-comun"
import { revisarConAxe } from "./ayudas"
import {
  type EscenaDeEtiquetas,
  sembrarAutoresYTemas,
  sembrarEtiquetas,
  sinEtiquetasDudosas,
} from "./biblioteca-escena"

export const FRASE_QUE_NO_CALZA = "Depresión posparto y ansiedad de crianza"
export const POR_QUE_NO_CALZA = "ningún dolor de Instagram cubre la salud mental materna"
export const FRASE_PARA_ASIGNAR = "Pedir un ascenso sin sentir que es demasiado"
export const POR_QUE_PARA_ASIGNAR = "se parece a un techo, pero lo dijo con otras palabras"
export const FRASE_EN_OTRA = "Ternura con cansancio al final del día"
export const POR_QUE_EN_OTRA = "mezcla dos emociones que la lista separa"

export interface EscenaDeListas extends EscenaDeEtiquetas {
  /** An Instagram problem in otro on the new claim, as the extraction leaves it. */
  otro: string
  /** An Instagram solution in otro on the Instagram hook's claim, for «Asignar a…». */
  paraAsignar: string
  /** An emotion in otra on the Instagram hook's claim, for «Otra está bien». */
  otra: string
}

async function marcaEnOtro(
  afirmacion: string,
  marca: string,
  red: string,
  lista: string,
  valor: string,
  frase: string,
  porQue: string,
): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `insert into public.afirmacion_marcas (afirmacion_id, marca, red, valor, frase, certeza, por_que, version_id, origen)
     select $1, $2, $3, $5, $6, 'media', $7, v.id, 'extraccion'
       from public.versiones_de_vocabulario v
      where v.lista = $4 and v.red = case when $4 = 'emocion' then 'todas' else $3 end and v.estado = 'vigente'
     returning id`,
    [afirmacion, marca, red, lista, valor, frase, porQue],
  )
  const id = rows[0]?.id
  if (!id) throw new Error(`No se creó la marca en ${valor}: ${frase}`)
  return id
}

/**
 * The starting lists, the Biblioteca of sembrarEtiquetas and three marks for «Lo que no calzó»: two in Dolor en
 * Instagram (one per claim) and one in Emoción.
 */
export async function sembrarListas(): Promise<EscenaDeListas> {
  await restaurarListas()
  await sembrarAutoresYTemas()
  const escena = await sembrarEtiquetas()
  await sinEtiquetasDudosas({ salvo: escena.nueva })
  const otro = await marcaEnOtro(
    escena.nueva,
    "problema",
    "instagram",
    "dolor",
    "otro",
    FRASE_QUE_NO_CALZA,
    POR_QUE_NO_CALZA,
  )
  const paraAsignar = await marcaEnOtro(
    escena.instagram,
    "solucion",
    "instagram",
    "dolor",
    "otro",
    FRASE_PARA_ASIGNAR,
    POR_QUE_PARA_ASIGNAR,
  )
  const otra = await marcaEnOtro(
    escena.instagram,
    "emocion",
    "instagram",
    "emocion",
    "otra",
    FRASE_EN_OTRA,
    POR_QUE_EN_OTRA,
  )
  return { ...escena, otro, paraAsignar, otra }
}

/**
 * Saves a draft and, unless `soloBorrador`, publishes it, as Coni does: her JWT claims inside one committed
 * transaction (the screens read it from another connection). The change is built on the draft as it is.
 */
export async function cambiarComoConi(
  lista: string,
  red: string,
  cambiar: (valores: Valor[]) => { valores: Valor[]; cambios: Cambio[] },
  opciones: { motivo?: string; soloBorrador?: boolean } = {},
): Promise<void> {
  const cliente = await pool.connect()
  try {
    await cliente.query("begin")
    await asumir(cliente, comoConi)
    const { rows } = await cliente.query<{ valores: Valor[] }>(
      "select valores from public.versiones_de_vocabulario where lista = $1 and red = $2 and estado = 'vigente'",
      [lista, red],
    )
    const vigente = rows[0]
    if (!vigente) throw new Error(`No hay una lista vigente de ${lista} para ${red}`)
    const revision = (await borrador(cliente, lista, red))?.revision ?? 0
    const { valores, cambios } = cambiar(vigente.valores)
    const motivo = opciones.motivo ?? "Escena de 6d"
    await cliente.query(GUARDAR, [lista, red, JSON.stringify(valores), JSON.stringify(cambios), motivo, revision])
    if (!opciones.soloBorrador) await cliente.query(PUBLICAR, [lista, red, motivo])
    await cliente.query("commit")
  } catch (error) {
    await cliente.query("rollback")
    throw error
  } finally {
    cliente.release()
  }
}

/** The lists back to 6a's, and no batch or doubtful tag left for a later spec's Inicio. */
export async function limpiarListas(): Promise<void> {
  await restaurarListas()
  await sinEtiquetasDudosas()
}

/**
 * axe where the app's bar covers nothing, as biblioteca-enlaces.spec.ts: the bar is `sticky`, at the bottom on a phone
 * and at the top from 768 px, and over the rows it covers at another scroll position axe's target-size hit is an
 * artefact of that position. A phone is checked at the end of the page, a computer at its top.
 */
export async function revisarSinBarraEncima(page: Page, estado: string): Promise<string[]> {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const enCelular = window.innerWidth < 768
        window.scrollTo(0, enCelular ? document.documentElement.scrollHeight : 0)
        return enCelular
          ? Math.ceil(window.scrollY + window.innerHeight) >= document.documentElement.scrollHeight
          : window.scrollY === 0
      }),
    )
    .toBe(true)
  return revisarConAxe(page, estado)
}
