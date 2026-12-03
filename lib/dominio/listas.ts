import {
  type CatalogoDeEtiquetas,
  GRUPOS_DE_EMOCION,
  NOMBRE_DE_CAMPO,
  tituloDeEtiqueta,
  type ValorDeCatalogo,
} from "@/lib/dominio/biblioteca/etiquetas-de-afirmacion"
import { Falla } from "@/lib/dominio/falla"
import { etiquetaDeFecha } from "@/lib/dominio/fechas"
import { NOMBRE_DE_RED } from "@/lib/dominio/pilares"
import type { Lista, Red, RedDeLista, ValorDeLista, ValorGuardado } from "@/lib/dominio/vocabulario"

/** Change 6d: the eight closed lists Coni edits from Ajustes, in the order she sees them. */
export const CLAVES_DE_LISTA = [
  "tipo",
  "evidencia",
  "publico-linkedin",
  "publico-instagram",
  "dolor-linkedin",
  "dolor-instagram",
  "emocion",
  "gancho",
] as const
export type ClaveDeLista = (typeof CLAVES_DE_LISTA)[number]

export interface ListaEditable {
  clave: ClaveDeLista
  lista: Lista
  red: RedDeLista
}

export const LISTAS_EDITABLES: readonly ListaEditable[] = [
  { clave: "tipo", lista: "tipo", red: "todas" },
  { clave: "evidencia", lista: "evidencia", red: "todas" },
  { clave: "publico-linkedin", lista: "publico", red: "linkedin" },
  { clave: "publico-instagram", lista: "publico", red: "instagram" },
  { clave: "dolor-linkedin", lista: "dolor", red: "linkedin" },
  { clave: "dolor-instagram", lista: "dolor", red: "instagram" },
  { clave: "emocion", lista: "emocion", red: "todas" },
  { clave: "gancho", lista: "gancho", red: "todas" },
]

export const listaDeClave = (clave: string): ListaEditable | null =>
  LISTAS_EDITABLES.find((l) => l.clave === clave) ?? null

// The claim page's names (6c-1); dolor feeds two fields there, so it keeps its own name.
const NOMBRE_DE_LISTA: Record<Lista, string> = {
  tipo: NOMBRE_DE_CAMPO.tipo,
  evidencia: NOMBRE_DE_CAMPO.evidencia,
  publico: NOMBRE_DE_CAMPO.publico,
  dolor: "Dolor",
  emocion: NOMBRE_DE_CAMPO.emocion,
  gancho: NOMBRE_DE_CAMPO.tipo_de_gancho,
}

export function nombreDeLista(l: Pick<ListaEditable, "lista" | "red">): string {
  return l.red === "todas" ? NOMBRE_DE_LISTA[l.lista] : `${NOMBRE_DE_LISTA[l.lista]} en ${NOMBRE_DE_RED[l.red]}`
}

export const RUTA_DE_LISTAS = "/ajustes/listas"
export const RUTA_DE_NO_CALZO = "/ajustes/listas/no-calzo"
export const rutaDeLista = (clave: ClaveDeLista): string => `${RUTA_DE_LISTAS}/${clave}`
export const rutaDeHistorial = (clave: ClaveDeLista): string => `${rutaDeLista(clave)}/historial`

export const TEXTOS_DE_LISTAS = {
  titulo: "Listas de etiquetas",
  intro: "Los valores con que Claude etiqueta cada idea. Lo que cambias queda sin publicar hasta que lo publicas.",
  comoFuncionaTitulo: "Cómo funciona",
  comoFunciona: [
    "Editar, retirar o fusionar un valor queda en Cambios sin publicar.",
    "Al publicar, las fusiones mueven las etiquetas y Claude usa la lista nueva.",
    "Lo retirado sigue en las etiquetas que ya lo tienen. En Público, Dolor y Emoción, las que no has revisado llegan a tu revisión semanal.",
  ],
  listas: "Listas",
  valores: "Valores",
  ayudaDolor: "Se usa en Problema y en Solución.",
  agregar: "Agregar valor",
  editar: "Editar",
  retirar: "Retirar",
  fusionar: "Fusionar con…",
  confirmarFusion: "Fusionar",
  retirados: "Retirados",
  guardarEnCambios: "Guardar en los cambios",
  agregarACambios: "Agregar a los cambios",
  cerrar: "Cerrar",
  volver: "Volver",
  cancelar: "Cancelar",
  nombre: "Nombre",
  descripcion: "Descripción",
  grupo: "Grupo",
  activacion: "Activación",
  sinActivacion: "Sin activación",
  eligeGrupo: "Elige un grupo",
  eligeValor: "Elige un valor",
  retirado: "retirado",
  nuevo: "Nuevo",
  editado: "Editado",
  seRetira: "Se retira al publicar",
  sinPublicar: "Cambios sin publicar",
  motivo: "Motivo",
  publicar: "Publicar",
  descartar: "Descartar",
  preguntaPublicar:
    "¿Publico estos cambios? Las fusiones mueven las etiquetas ahora y Claude usa la lista nueva desde la próxima idea que saque.",
  preguntaDescartar: "¿Descarto todos los cambios sin publicar de esta lista?",
  historial: "Historial",
  vigente: "Vigente",
  publicadaPorTi: "Publicada por ti",
  volverAEsta: "Volver a esta versión",
  preguntaVolver: "¿Vuelves a esta versión? Claude la usa desde la próxima idea que saque.",
  fusionesQuedan: "Las etiquetas que una fusión movió quedan donde están.",
  hayBorrador: "Publica o descarta los cambios sin publicar antes de volver a otra versión.",
  noCalzo: "Lo que no calzó",
  introNoCalzo:
    "Las etiquetas que Claude dejó en Otro, con su frase y su por qué. Crea un valor con ellas, asígnalas a uno que ya existe o déjalas en Otro.",
  noCalzoVacio: "No hay etiquetas en Otro por revisar.",
  nadaPendiente: "Nada pendiente",
  crearValor: "Crear valor",
  asignarA: "Asignar a…",
  asignar: "Asignar",
  verLaIdea: "Ver la idea",
  sinFrase: "Sin frase",
  faltaEtiqueta: "Escribe el nombre del valor.",
  faltaGrupo: "Elige el grupo de la emoción.",
  etiquetaRepetida: "Ya hay un valor con ese nombre en esta lista.",
  listaCerrada: "Esta lista no admite valores nuevos por ahora.",
  protegido: "Ese valor no se puede retirar ni fusionar.",
  esDestino: "Ese valor recibe una fusión de estos cambios: no se puede retirar.",
  cadena: "Ese valor ya es parte de otra fusión de estos cambios.",
  destinoInvalido: "Elige otro valor para fusionar.",
  valorDesconocido: "Ese valor ya no está en la lista. Recarga la página.",
  faltaMotivo: "Escribe el motivo del cambio.",
  versionNoDisponible: "Esa versión ya no se puede recuperar. Recarga la página.",
} as const

const RECARGA = "La lista cambió mientras la editabas. Recarga la página."

/**
 * The refusals of 20261203000100's and 20261203000200's functions she can cause, in her words. Session refusals are
 * ERROR_SOLO_CONI.
 */
export const RECHAZOS_DE_LISTA: Readonly<Record<string, string>> = {
  valores_invalidos: RECARGA,
  cambios_invalidos: RECARGA,
  // Another save changed the draft, or a publication or a return replaced the vigente version, while she edited.
  borrador_cambiado: RECARGA,
  sin_lista_vigente: RECARGA,
  lista_cerrada: TEXTOS_DE_LISTAS.listaCerrada,
  valor_repetido: TEXTOS_DE_LISTAS.etiquetaRepetida,
  valor_desconocido: TEXTOS_DE_LISTAS.valorDesconocido,
  valor_protegido: TEXTOS_DE_LISTAS.protegido,
  destino_invalido: TEXTOS_DE_LISTAS.destinoInvalido,
  fusion_en_cadena: TEXTOS_DE_LISTAS.cadena,
  sin_borrador: "No hay cambios sin publicar en esta lista. Recarga la página.",
  falta_motivo: TEXTOS_DE_LISTAS.faltaMotivo,
  version_no_disponible: TEXTOS_DE_LISTAS.versionNoDisponible,
  hay_borrador: TEXTOS_DE_LISTAS.hayBorrador,
  no_es_otro: "Esa etiqueta ya no está en Otro. Recarga la página.",
}

export type Grupo = NonNullable<ValorDeLista["grupo"]>
export type Activacion = NonNullable<ValorDeLista["activacion"]>
export const ACTIVACIONES = ["alta", "media", "baja"] as const satisfies readonly Activacion[]
export { GRUPOS_DE_EMOCION }

export const ACCIONES_DE_CAMBIO = ["agrega", "edita", "retira", "fusiona"] as const
export type AccionDeCambio = (typeof ACCIONES_DE_CAMBIO)[number]

/** One operation of a draft, as `versiones_de_vocabulario.cambios` stores it. */
export interface Cambio {
  accion: AccionDeCambio
  valor: string
  destino: string | null
  /** Only on an agrega made from «Lo que no calzó»: the marks that move to it on publication. */
  marcas?: string[]
}

export interface ListaEnEdicion {
  valores: ValorGuardado[]
  cambios: Cambio[]
}

export interface CamposDeValor {
  etiqueta: string
  descripcion: string
  grupo?: Grupo
  activacion?: Activacion
}

/** What one of her actions asks, before it becomes a value of the draft. */
export type Operacion =
  | ({ accion: "agrega"; marcas?: string[] } & CamposDeValor)
  | ({ accion: "edita"; valor: string } & CamposDeValor)
  | { accion: "retira"; valor: string }
  | { accion: "fusiona"; valor: string; destino: string }

// Never retired nor fused (spec 6d); the fallbacks are never a fusion's target either.
const PROTEGIDOS: readonly string[] = ["otro", "otra", "sin_clasificar", "informativa"]
const FUERA_DE_LISTA: readonly string[] = ["otro", "otra", "sin_clasificar"]
const RESERVADAS: readonly string[] = [...PROTEGIDOS, "ninguno"]

export const esProtegido = (valor: string): boolean => PROTEGIDOS.includes(valor)
export const esFueraDeLista = (valor: string): boolean => FUERA_DE_LISTA.includes(valor)

/** tipo and evidencia are fixed by afirmaciones' checks and the extraction's enums (Ajustes a la spec, 2). */
export const admiteValoresNuevos = (lista: Lista): boolean => lista !== "tipo" && lista !== "evidencia"

const sinAcentos = (texto: string) =>
  texto
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")

/** A new value's key: from its label, never one the list ever had nor a fallback (20261203000100, valor_repetido). */
export function claveNueva(etiqueta: string, ocupadas: ReadonlySet<string>): string {
  const base =
    sinAcentos(etiqueta)
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "") || "valor"
  const libre = (clave: string) => !ocupadas.has(clave) && !RESERVADAS.includes(clave)
  if (libre(base)) return base
  let n = 2
  while (!libre(`${base}_${n}`)) n++
  return `${base}_${n}`
}

const activo = (v: ValorGuardado): boolean => v.retirado !== true

function mismosCampos(a: ValorGuardado, b: ValorGuardado): boolean {
  return (
    (a.descripcion ?? null) === (b.descripcion ?? null) &&
    (a.grupo ?? null) === (b.grupo ?? null) &&
    (a.activacion ?? null) === (b.activacion ?? null)
  )
}

const mismoValor = (a: ValorGuardado, b: ValorGuardado): boolean => a.etiqueta === b.etiqueta && mismosCampos(a, b)

function conCampos(valor: string, campos: CamposDeValor, lista: Lista): ValorGuardado {
  const etiqueta = campos.etiqueta.trim()
  if (etiqueta === "") throw new Falla(TEXTOS_DE_LISTAS.faltaEtiqueta)
  if (lista === "emocion" && !campos.grupo) throw new Falla(TEXTOS_DE_LISTAS.faltaGrupo)
  const descripcion = campos.descripcion.trim()
  return {
    valor,
    etiqueta,
    ...(descripcion !== "" && { descripcion }),
    ...(lista === "emocion" && campos.grupo && { grupo: campos.grupo }),
    ...(lista === "emocion" && campos.activacion && { activacion: campos.activacion }),
  }
}

export interface EntradaDeOperacion {
  lista: Lista
  /** The vigente version's values: what the draft is measured against. */
  vigente: readonly ValorGuardado[]
  /** The draft so far, or the vigente values with no operation. */
  actual: ListaEnEdicion
  /** Every key any published or older version of this list had. */
  ocupadas: ReadonlySet<string>
}

/**
 * One of her actions applied to the draft, with the same rules 20261203000100's lista_validar checks, so she reads the
 * refusal before anything is written. A value added in this draft is edited in place and dropped when retired.
 */
export function aplicarOperacion(entrada: EntradaDeOperacion, op: Operacion): ListaEnEdicion {
  const { lista, vigente } = entrada
  const { valores, cambios } = entrada.actual
  const esNuevo = (valor: string) => !vigente.some((v) => v.valor === valor)
  const activoEnBorrador = (valor: string) => valores.some((v) => v.valor === valor && activo(v))
  const nombreRepetido = (etiqueta: string, salvo: string | null) =>
    valores.some((v) => v.valor !== salvo && activo(v) && sinAcentos(v.etiqueta) === sinAcentos(etiqueta))
  const retirarEn = (valor: string) => valores.map((v) => (v.valor === valor ? { ...v, retirado: true } : v))

  switch (op.accion) {
    case "agrega": {
      if (!admiteValoresNuevos(lista)) throw new Falla(TEXTOS_DE_LISTAS.listaCerrada)
      if (nombreRepetido(op.etiqueta, null)) throw new Falla(TEXTOS_DE_LISTAS.etiquetaRepetida)
      const valor = claveNueva(op.etiqueta, new Set([...entrada.ocupadas, ...valores.map((v) => v.valor)]))
      const nuevo = conCampos(valor, op, lista)
      const marcas = op.marcas && op.marcas.length > 0 ? { marcas: [...op.marcas] } : {}
      return {
        valores: [...valores, nuevo],
        cambios: [...cambios, { accion: "agrega", valor, destino: null, ...marcas }],
      }
    }
    case "edita": {
      if (!activoEnBorrador(op.valor)) throw new Falla(TEXTOS_DE_LISTAS.valorDesconocido)
      if (nombreRepetido(op.etiqueta, op.valor)) throw new Falla(TEXTOS_DE_LISTAS.etiquetaRepetida)
      const editado = conCampos(op.valor, op, lista)
      // Nothing to record: the caller reads the same draft back and does not save it.
      if (valores.some((v) => v.valor === op.valor && mismoValor(v, editado))) return entrada.actual
      const yaAnotado = esNuevo(op.valor) || cambios.some((c) => c.accion === "edita" && c.valor === op.valor)
      return {
        valores: valores.map((v) => (v.valor === op.valor ? editado : v)),
        cambios: yaAnotado ? cambios : [...cambios, { accion: "edita", valor: op.valor, destino: null }],
      }
    }
    case "retira": {
      if (esProtegido(op.valor)) throw new Falla(TEXTOS_DE_LISTAS.protegido)
      if (cambios.some((c) => c.accion === "fusiona" && c.destino === op.valor))
        throw new Falla(TEXTOS_DE_LISTAS.esDestino)
      if (!activoEnBorrador(op.valor)) throw new Falla(TEXTOS_DE_LISTAS.valorDesconocido)
      if (esNuevo(op.valor))
        return {
          valores: valores.filter((v) => v.valor !== op.valor),
          cambios: cambios.filter((c) => c.valor !== op.valor),
        }
      return {
        valores: retirarEn(op.valor),
        cambios: [...cambios, { accion: "retira", valor: op.valor, destino: null }],
      }
    }
    case "fusiona": {
      if (esProtegido(op.valor)) throw new Falla(TEXTOS_DE_LISTAS.protegido)
      if (op.destino === op.valor) throw new Falla(TEXTOS_DE_LISTAS.destinoInvalido)
      if (cambios.some((c) => c.accion === "fusiona" && (c.valor === op.destino || c.destino === op.valor)))
        throw new Falla(TEXTOS_DE_LISTAS.cadena)
      if (esFueraDeLista(op.destino) || !activoEnBorrador(op.destino)) throw new Falla(TEXTOS_DE_LISTAS.destinoInvalido)
      if (esNuevo(op.valor) || !activoEnBorrador(op.valor)) throw new Falla(TEXTOS_DE_LISTAS.valorDesconocido)
      return {
        valores: retirarEn(op.valor),
        cambios: [...cambios, { accion: "fusiona", valor: op.valor, destino: op.destino }],
      }
    }
  }
}

export const cuantas = (n: number): string => (n === 1 ? "1 etiqueta" : `${n} etiquetas`)

export const ayudaDeLista = (lista: Lista): string | null => (lista === "dolor" ? TEXTOS_DE_LISTAS.ayudaDolor : null)

// Only marks reach the weekly batch as `retirado` (etiquetas_dudosas), and only the undecided ones on visible claims,
// so the count says what keeps the value, never how many reach the batch.
const LISTAS_DE_MARCAS: readonly Lista[] = ["publico", "dolor", "emocion"]

function quedanParaRevisar(lista: Lista, n: number): string {
  if (n === 0) return "Ninguna etiqueta lo usa."
  if (LISTAS_DE_MARCAS.includes(lista))
    return n === 1
      ? "1 etiqueta lo conserva marcado «retirado». Si no la has revisado, va a tu revisión semanal."
      : `${n} etiquetas lo conservan marcado «retirado». Las que no has revisado van a tu revisión semanal.`
  return n === 1
    ? "1 etiqueta lo conserva y no va a tu revisión semanal."
    : `${n} etiquetas lo conservan y no van a tu revisión semanal.`
}

function pasanA(n: number, destino: string): string {
  if (n === 0) return "ninguna etiqueta cambia."
  return n === 1 ? `1 etiqueta pasa a «${destino}».` : `${n} etiquetas pasan a «${destino}».`
}

const mayuscula = (texto: string) => texto.charAt(0).toLocaleUpperCase("es-CL") + texto.slice(1)

export const preguntaDeRetiro = (lista: Lista, etiqueta: string, usos: number): string =>
  `¿Retiro «${etiqueta}»? ${quedanParaRevisar(lista, usos)} Se aplica al publicar.`

export const preguntaDeFusion = (origen: string, destino: string, usos: number): string =>
  `¿Fusiono «${origen}» con «${destino}»? Al publicar: ${pasanA(usos, destino)}`

export const etiquetaDeFusion = (origen: string): string => `Fusionar «${origen}» con`

export const tituloDeHistorial = (nombre: string): string => `${TEXTOS_DE_LISTAS.historial} de ${nombre}`

export const cuantasElegidas = (n: number): string => `${cuantas(n)} ${n === 1 ? "elegida" : "elegidas"}`

export const preguntaDeAsignar = (n: number, etiqueta: string): string =>
  `¿Paso ${cuantas(n)} a «${etiqueta}»? Queda anotado como corrección tuya.`

/** The lists whose marks can fall to otro or otra (dolor and público) or otra (emoción). */
export type ListaConOtro = "publico" | "dolor" | "emocion"
// The fallbacks are not list values (6c-1 keeps their labels in code too): emotions fall to «Otra».
const etiquetaDeOtro = (lista: Lista) => (lista === "emocion" ? "Otra" : "Otro")
export const textoOtroEstaBien = (lista: Lista): string => `${etiquetaDeOtro(lista)} está bien`
export const preguntaDeOtro = (n: number, lista: Lista): string =>
  `¿Dejas ${cuantas(n)} en ${etiquetaDeOtro(lista)}? Salen de esta lista.`

export const lineaDeNoCalzo = (n: number): string => (n === 0 ? TEXTOS_DE_LISTAS.nadaPendiente : cuantas(n))

export function lineaDeUsos(v: { usos: number; activacion: Activacion | null }): string {
  const usos = v.usos === 0 ? "Ninguna etiqueta" : cuantas(v.usos)
  return v.activacion ? `${usos} · Activación ${v.activacion}` : usos
}

export interface ValorEnPantalla {
  valor: string
  etiqueta: string
  descripcion: string | null
  grupo: Grupo | null
  activacion: Activacion | null
  usos: number
  activo: boolean
  protegido: boolean
  /** What the draft does to it, or «retirado». */
  insignia: string | null
}

export interface GrupoEnPantalla {
  /** Null when the list is one group. */
  titulo: string | null
  valores: ValorEnPantalla[]
}

export interface VistaDeLista {
  grupos: GrupoEnPantalla[]
  /** Retired values, last and muted (spec 6d). */
  retirados: ValorEnPantalla[]
  /** What a value can fuse into: the active values, without the fallbacks. */
  destinos: { valor: string; etiqueta: string }[]
}

/** The list as its page shows it: the draft when there is one, else the vigente version. */
export function vistaDeLista(
  lista: Lista,
  vigente: readonly ValorGuardado[],
  borrador: ListaEnEdicion | null,
  usos: Readonly<Record<string, number>>,
): VistaDeLista {
  const valores = borrador?.valores ?? vigente
  const cambios = borrador?.cambios ?? []
  const etiquetaDe = (valor: string) => valores.find((v) => v.valor === valor)?.etiqueta ?? valor
  const insigniaDe = (v: ValorGuardado): string | null => {
    const propio = cambios.filter((c) => c.valor === v.valor)
    const cambio = propio.find((c) => c.accion !== "edita") ?? propio[0]
    if (!cambio) return activo(v) ? null : TEXTOS_DE_LISTAS.retirado
    switch (cambio.accion) {
      case "agrega":
        return TEXTOS_DE_LISTAS.nuevo
      case "edita":
        return TEXTOS_DE_LISTAS.editado
      case "retira":
        return TEXTOS_DE_LISTAS.seRetira
      case "fusiona":
        return `Pasa a «${etiquetaDe(cambio.destino ?? "")}» al publicar`
    }
  }
  const todos = valores.map(
    (v): ValorEnPantalla => ({
      valor: v.valor,
      etiqueta: v.etiqueta,
      descripcion: v.descripcion ?? null,
      grupo: v.grupo ?? null,
      activacion: v.activacion ?? null,
      usos: usos[v.valor] ?? 0,
      activo: activo(v),
      protegido: esProtegido(v.valor),
      insignia: insigniaDe(v),
    }),
  )
  const activos = todos.filter((v) => v.activo)
  const grupos: GrupoEnPantalla[] =
    lista === "emocion"
      ? GRUPOS_DE_EMOCION.flatMap(([grupo, titulo]) => {
          const delGrupo = activos.filter((v) => v.grupo === grupo)
          return delGrupo.length > 0 ? [{ titulo, valores: delGrupo }] : []
        })
      : [{ titulo: null, valores: activos }]
  return {
    grupos,
    retirados: todos.filter((v) => !v.activo),
    destinos: activos.filter((v) => !esFueraDeLista(v.valor)).map((v) => ({ valor: v.valor, etiqueta: v.etiqueta })),
  }
}

/** The banner's lines: one per operation, with the tags it moves or keeps. */
export function lineasDelBorrador(
  lista: Lista,
  vigente: readonly ValorGuardado[],
  borrador: ListaEnEdicion,
  usos: Readonly<Record<string, number>>,
): string[] {
  const antes = (valor: string) => vigente.find((v) => v.valor === valor)
  const ahora = (valor: string) => borrador.valores.find((v) => v.valor === valor)
  const etiqueta = (valor: string) => ahora(valor)?.etiqueta ?? antes(valor)?.etiqueta ?? valor
  const lineasDe = (c: Cambio): string[] => {
    switch (c.accion) {
      case "agrega": {
        const n = c.marcas?.length ?? 0
        const marcas =
          n === 0
            ? ""
            : n === 1
              ? " 1 etiqueta de Lo que no calzó pasa a este valor."
              : ` ${n} etiquetas de Lo que no calzó pasan a este valor.`
        return [`Agrega «${etiqueta(c.valor)}».${marcas}`]
      }
      case "edita": {
        const a = antes(c.valor)
        const d = ahora(c.valor)
        if (!a || !d) return []
        if (a.etiqueta !== d.etiqueta) return [`Cambia «${a.etiqueta}» a «${d.etiqueta}».`]
        return mismosCampos(a, d) ? [] : [`Edita «${d.etiqueta}».`]
      }
      case "retira":
        return [`Retira «${etiqueta(c.valor)}». ${quedanParaRevisar(lista, usos[c.valor] ?? 0)}`]
      case "fusiona": {
        const destino = etiqueta(c.destino ?? "")
        return [`Fusiona «${etiqueta(c.valor)}» con «${destino}». ${mayuscula(pasanA(usos[c.valor] ?? 0, destino))}`]
      }
    }
  }
  return borrador.cambios.flatMap(lineasDe)
}

/** What going back to `objetivo` changes against the vigente list, always closing with the fused tags staying. */
export function lineasAlVolver(vigente: readonly ValorGuardado[], objetivo: readonly ValorGuardado[]): string[] {
  const enObjetivo = new Map(objetivo.filter(activo).map((v) => [v.valor, v]))
  const enVigente = new Map(vigente.filter(activo).map((v) => [v.valor, v]))
  const vuelven = [...enObjetivo.values()].filter((v) => !enVigente.has(v.valor)).map((v) => `Vuelve «${v.etiqueta}».`)
  const salen = [...enVigente.values()].filter((v) => !enObjetivo.has(v.valor)).map((v) => `Sale «${v.etiqueta}».`)
  const renombrados = [...enObjetivo.values()].flatMap((v) => {
    const actual = enVigente.get(v.valor)
    return actual && actual.etiqueta !== v.etiqueta ? [`«${actual.etiqueta}» vuelve a llamarse «${v.etiqueta}».`] : []
  })
  return [...vuelven, ...salen, ...renombrados, TEXTOS_DE_LISTAS.fusionesQuedan]
}

export interface VersionDeLista {
  id: number
  nombre: string
  motivo: string
  valores: ValorGuardado[]
  cambios: Cambio[]
  estado: "propuesta" | "vigente" | "anterior" | "rechazada"
  /** A draft's revision: new on every save, never repeated. The actions send the one the screen showed. */
  revision: number
  creadaEn: string
  aprobadaEn: string | null
  /** Null for the 6a starting lists. */
  aprobadaPor: string | null
}

export function lineaDeVersion(v: VersionDeLista, zona: string): string {
  const cuando = etiquetaDeFecha(v.aprobadaEn ?? v.creadaEn, zona, "larga")
  return `${cuando} · ${v.aprobadaPor ? TEXTOS_DE_LISTAS.publicadaPorTi : v.nombre}`
}

export interface ListaLeida {
  lista: ListaEditable
  vigente: VersionDeLista
  borrador: VersionDeLista | null
  /** Newest approval first. */
  anteriores: VersionDeLista[]
  usos: Readonly<Record<string, number>>
  /** Every key a published or older version had: a new value never takes one. */
  ocupadas: string[]
}

export interface ResumenDeListas {
  listas: { lista: ListaEditable; conBorrador: boolean }[]
  noCalzo: number
}

/** The revision of each list's draft, by key. A list with no draft has none. */
export type RevisionesDeBorradores = Readonly<Partial<Record<ClaveDeLista, number>>>

/** What a screen sends with its action: the draft's revision, or 0 when the list has no draft. */
export const revisionDeBorrador = (revisiones: RevisionesDeBorradores, clave: ClaveDeLista): number =>
  revisiones[clave] ?? 0

/** The navigation: which lists have a draft, and how many marks wait in «Lo que no calzó». */
export function resumenDeListas(revisiones: RevisionesDeBorradores, noCalzo: number): ResumenDeListas {
  return {
    listas: LISTAS_EDITABLES.map((lista) => ({ lista, conBorrador: revisiones[lista.clave] !== undefined })),
    noCalzo,
  }
}

/** One row of `lo_que_no_calzo()`. */
export interface FilaNoCalzo {
  marcaId: string
  afirmacionId: string
  lista: ListaConOtro
  red: RedDeLista
  marca: "problema" | "solucion" | "emocion" | "publico"
  redDeMarca: Red
  frase: string | null
  porQue: string | null
  texto: string
}

export interface GrupoDeNoCalzo {
  lista: ListaEditable
  titulo: string
  filas: FilaNoCalzo[]
}

export function agruparNoCalzo(filas: readonly FilaNoCalzo[]): GrupoDeNoCalzo[] {
  return LISTAS_EDITABLES.flatMap((lista) => {
    const delGrupo = filas.filter((f) => f.lista === lista.lista && f.red === lista.red)
    return delGrupo.length > 0 ? [{ lista, titulo: nombreDeLista(lista), filas: delGrupo }] : []
  })
}

const LARGO_DE_ETIQUETA = 60

/** «Crear valor» starts from the first phrase, capitalized and cut at a word within 60 characters. */
export function etiquetaSugerida(filas: readonly FilaNoCalzo[]): string {
  const frase = filas.map((f) => f.frase?.trim() ?? "").find((f) => f !== "") ?? ""
  const corta = frase.length <= LARGO_DE_ETIQUETA ? frase : frase.slice(0, LARGO_DE_ETIQUETA).replace(/\s+\S*$/, "")
  return mayuscula(corta)
}

export function detalleDeFila(f: FilaNoCalzo): string {
  const titulo = tituloDeEtiqueta(f.marca, f.redDeMarca)
  return f.porQue ? `${titulo} · Por qué: ${f.porQue}` : titulo
}

/** «Asignar a…»: the active values of the group's list, without the fallbacks. */
export function opcionesDeLista(
  catalogo: CatalogoDeEtiquetas,
  l: ListaEditable,
): { valor: string; etiqueta: string }[] {
  const deRed = (porRed: Record<Red, ValorDeCatalogo[]>) => (l.red === "instagram" ? porRed.instagram : porRed.linkedin)
  const valores =
    l.lista === "publico" ? deRed(catalogo.publico) : l.lista === "dolor" ? deRed(catalogo.dolor) : catalogo[l.lista]
  return valores
    .filter((v) => v.activo && !esFueraDeLista(v.valor))
    .map((v) => ({ valor: v.valor, etiqueta: v.etiqueta }))
}
