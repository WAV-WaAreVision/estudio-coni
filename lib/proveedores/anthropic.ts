// The public API of the Claude provider. Each task family lives in its own module under ./anthropic/ (issue #16), so
// a task's prompt can change without touching the others; importers keep this one path.
export {
  type AfirmacionExtraida,
  EVIDENCIAS_DE_AFIRMACION,
  extraerAfirmaciones,
  type GanchoExtraido,
  ganchoNormalizado,
  guiaDeAfirmaciones,
  guiaDeMarcas,
  lineasDeTiposDeGancho,
  MAXIMO_AFIRMACIONES_POR_TRAMO,
  MAXIMO_CARACTERES_DE_AFIRMACION,
  TIPOS_DE_AFIRMACION,
  versionDeExtraccion,
} from "./anthropic/afirmaciones"
export {
  acortarLaminas,
  type CambioDeCarrusel,
  escribirCarrusel,
  revisarCarruselConClaude,
  SalidaAcortado,
  SalidaCarrusel,
} from "./anthropic/carrusel"
export {
  type LoteParaRevisar,
  pedidoDeDebates,
  revisarParesDeDebate,
  VERSION_DE_DEBATES,
} from "./anthropic/debates"
export { escribirFicha, type FichaEscrita, MAXIMO_CARACTERES_PARA_FICHA } from "./anthropic/ficha"
export { escribirGuion, revisarConClaude } from "./anthropic/guion"
export {
  clasificarEnPilares,
  clasificarIdea,
  guiaDeReclasificacion,
  type PropuestaDeIdea,
  pedidoDeReclasificacion,
} from "./anthropic/ideas"
export { leerTextoEnImagenes, type TextoLeido } from "./anthropic/lectura"
export {
  cobroDeFalla,
  costoClaude,
  costoDeFallaDeClaude,
  MODELO_POR_TAREA,
  type ModeloClaude,
  marcarCobro,
  modeloQueCobra,
  quizaCobrada,
  RechazoDeClaude,
  RespuestaCortada,
  sinRaya,
  traducirErrorDeClaude,
  type UsoClaude,
} from "./anthropic/nucleo"
export {
  guiaDePilaresPorRed,
  type IdeaPorClasificar,
  type PropuestaDeIdeaPorRed,
  type PropuestaDeTema,
  pedidoDePilaresPorRed,
  proponerPilaresPorRed,
  type TemaPorClasificar,
} from "./anthropic/pilares"
export type { IdeaParaGuion, RespaldoParaGuion } from "./anthropic/secciones"
export {
  escribirOpcionesTaller,
  GUIA_DEL_TALLER,
  type PedidoDelTaller,
  salidaDelTaller,
} from "./anthropic/taller"
export {
  confirmarFusiones,
  type GrupoPorNombrar,
  MAXIMO_PARES_POR_FUSION,
  nombrarTemas,
  type ParParaFusionar,
  type TemaNombrado,
  type TemaParaFusionar,
  VERSION_DE_FUSIONES,
  type Veredicto,
} from "./anthropic/temas"
export {
  type ContextoDeTeorias,
  type CruceParaTeoria,
  escribirTeorias,
  MAXIMO_IDEAS_POR_TEORIA,
  type ResultadoDeValidacion,
  type SalidaDeTeoria,
  type TeoriaDelMotor,
  validarTeoria,
} from "./anthropic/teorias"
export {
  type AfirmacionParaTraducir,
  guiaDeTraduccion,
  type RespuestaDeTraduccion,
  traducirEtiquetas,
} from "./anthropic/traduccion"
export {
  type CambioDeTurno,
  contarMarcas,
  GUIA_DE_TURNOS,
  type MarcasDeTurnos,
  PRIMER_HABLANTE,
  pedidoDeTurnos,
  separarTurnos,
} from "./anthropic/turnos"
export { MAXIMO_AUTORES_PARA_VOCES, proponerVoces } from "./anthropic/voces"
