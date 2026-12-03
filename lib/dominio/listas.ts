import { GRUPOS_DE_EMOCION, NOMBRE_DE_CAMPO } from "@/lib/dominio/biblioteca/etiquetas-de-afirmacion"
import { Falla } from "@/lib/dominio/falla"
import { NOMBRE_DE_RED } from "@/lib/dominio/pilares"
import type { Lista, RedDeLista, ValorDeLista, ValorGuardado } from "@/lib/dominio/vocabulario"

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
    "Lo retirado sigue en las etiquetas que ya lo tienen y llega a tu revisión semanal.",
  ],
  listas: "Listas",
  valores: "Valores",
  ayudaDolor: "Se usa en Problema y en Solución.",
  agregar: "Agregar valor",
  editar: "Editar",
  retirar: "Retirar",
  fusionar: "Fusionar con…",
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

/** The refusals of 20261203000100's functions she can cause, in her words. Session refusals are ERROR_SOLO_CONI. */
export const RECHAZOS_DE_LISTA: Readonly<Record<string, string>> = {
  valores_invalidos: RECARGA,
  cambios_invalidos: RECARGA,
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
