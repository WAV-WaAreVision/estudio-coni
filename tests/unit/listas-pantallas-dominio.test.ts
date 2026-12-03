import { describe, expect, it } from "vitest"
import { etiquetaDeFecha } from "@/lib/dominio/fechas"
import {
  agruparNoCalzo,
  ayudaDeLista,
  cuantas,
  cuantasElegidas,
  detalleDeFila,
  etiquetaDeFusion,
  etiquetaSugerida,
  type FilaNoCalzo,
  lineaDeNoCalzo,
  lineaDeUsos,
  lineaDeVersion,
  lineasAlVolver,
  lineasDelBorrador,
  listaDeClave,
  opcionesDeLista,
  preguntaDeAsignar,
  preguntaDeFusion,
  preguntaDeOtro,
  preguntaDeRetiro,
  resumenDeListas,
  revisionDeBorrador,
  TEXTOS_DE_LISTAS,
  textoOtroEstaBien,
  tituloDeHistorial,
  type VersionDeLista,
  vistaDeLista,
} from "@/lib/dominio/listas"
import type { ValorGuardado } from "@/lib/dominio/vocabulario"
import { CATALOGO_DE_PRUEBA } from "../fixtures/afirmaciones"

const GANCHO: ValorGuardado[] = [
  { valor: "escena", etiqueta: "Escena" },
  { valor: "mito", etiqueta: "Mito" },
  { valor: "confesion", etiqueta: "Confesión", descripcion: "Algo propio." },
  { valor: "rima", etiqueta: "Rima", retirado: true },
]

const EMOCION: ValorGuardado[] = [
  { valor: "agobio", etiqueta: "Agobio", grupo: "problema", activacion: "alta" },
  { valor: "curiosidad", etiqueta: "Curiosidad", grupo: "puente", activacion: "alta" },
  { valor: "informativa", etiqueta: "Informativa", grupo: "respaldo" },
]

const BORRADOR = {
  valores: [
    { valor: "escena", etiqueta: "Escena viva" },
    { valor: "mito", etiqueta: "Mito", retirado: true },
    { valor: "confesion", etiqueta: "Confesión", descripcion: "Algo propio.", retirado: true },
    { valor: "rima", etiqueta: "Rima", retirado: true },
    { valor: "pregunta", etiqueta: "Pregunta" },
  ],
  cambios: [
    { accion: "edita" as const, valor: "escena", destino: null },
    { accion: "fusiona" as const, valor: "mito", destino: "escena" },
    { accion: "retira" as const, valor: "confesion", destino: null },
    { accion: "agrega" as const, valor: "pregunta", destino: null, marcas: ["m1", "m2"] },
  ],
}

describe("vistaDeLista", () => {
  it("shows the draft's values with their uses and badges, the retired ones last", () => {
    const vista = vistaDeLista("gancho", GANCHO, BORRADOR, { mito: 3, confesion: 1, escena: 7 })
    expect(vista.grupos).toEqual([
      {
        titulo: null,
        valores: [
          expect.objectContaining({
            valor: "escena",
            etiqueta: "Escena viva",
            usos: 7,
            insignia: TEXTOS_DE_LISTAS.editado,
          }),
          expect.objectContaining({ valor: "pregunta", usos: 0, insignia: TEXTOS_DE_LISTAS.nuevo }),
        ],
      },
    ])
    expect(vista.retirados.map((v) => [v.valor, v.insignia])).toEqual([
      ["mito", "Pasa a «Escena viva» al publicar"],
      ["confesion", TEXTOS_DE_LISTAS.seRetira],
      ["rima", TEXTOS_DE_LISTAS.retirado],
    ])
    expect(vista.destinos).toEqual([
      { valor: "escena", etiqueta: "Escena viva" },
      { valor: "pregunta", etiqueta: "Pregunta" },
    ])
  })

  it("groups emotions by Coni's groups and marks the protected values", () => {
    const vista = vistaDeLista("emocion", EMOCION, null, {})
    expect(vista.grupos.map((g) => [g.titulo, g.valores.map((v) => v.valor)])).toEqual([
      ["Problema", ["agobio"]],
      ["Puente", ["curiosidad"]],
      ["Respaldo", ["informativa"]],
    ])
    expect(vista.grupos[2]?.valores[0]?.protegido).toBe(true)
  })
})

describe("the lines of a draft", () => {
  it("say what each operation does and how many tags it moves or keeps", () => {
    expect(lineasDelBorrador("gancho", GANCHO, BORRADOR, { mito: 1, confesion: 3 })).toEqual([
      "Cambia «Escena» a «Escena viva».",
      "Fusiona «Mito» con «Escena viva». 1 etiqueta pasa a «Escena viva».",
      "Retira «Confesión». 3 etiquetas lo conservan y no van a tu revisión semanal.",
      "Agrega «Pregunta». 2 etiquetas de Lo que no calzó pasan a este valor.",
    ])
  })

  it("say when nothing moves, and leave out an edit that changed nothing", () => {
    const borrador = {
      valores: [...GANCHO.map((v) => (v.valor === "mito" ? { ...v, retirado: true } : v))],
      cambios: [
        { accion: "edita" as const, valor: "escena", destino: null },
        { accion: "retira" as const, valor: "mito", destino: null },
      ],
    }
    expect(lineasDelBorrador("gancho", GANCHO, borrador, {})).toEqual(["Retira «Mito». Ninguna etiqueta lo usa."])
  })

  it("promise the weekly review only for the lists whose retired marks reach it, and give no number for it", () => {
    const borrador = {
      valores: EMOCION.map((v) => (v.valor === "agobio" ? { ...v, retirado: true } : v)),
      cambios: [{ accion: "retira" as const, valor: "agobio", destino: null }],
    }
    expect(lineasDelBorrador("emocion", EMOCION, borrador, { agobio: 4 })).toEqual([
      "Retira «Agobio». 4 etiquetas lo conservan marcado «retirado». Las que no has revisado van a tu revisión semanal.",
    ])
  })
})

describe("questions and counts", () => {
  it("count tags in her words", () => {
    expect([cuantas(1), cuantas(4)]).toEqual(["1 etiqueta", "4 etiquetas"])
    expect(lineaDeUsos({ usos: 0, activacion: null })).toBe("Ninguna etiqueta")
    expect(lineaDeUsos({ usos: 2, activacion: "alta" })).toBe("2 etiquetas · Activación alta")
    expect([lineaDeNoCalzo(0), lineaDeNoCalzo(1), lineaDeNoCalzo(88)]).toEqual([
      TEXTOS_DE_LISTAS.nadaPendiente,
      "1 etiqueta",
      "88 etiquetas",
    ])
  })

  it("ask before retiring, fusing, assigning or keeping Otro", () => {
    expect(preguntaDeRetiro("gancho", "Mito", 1)).toBe(
      "¿Retiro «Mito»? 1 etiqueta lo conserva y no va a tu revisión semanal. Se aplica al publicar.",
    )
    expect(preguntaDeRetiro("tipo", "Límite", 2)).toBe(
      "¿Retiro «Límite»? 2 etiquetas lo conservan y no van a tu revisión semanal. Se aplica al publicar.",
    )
    expect(preguntaDeRetiro("dolor", "RRHH tarde", 1)).toBe(
      "¿Retiro «RRHH tarde»? 1 etiqueta lo conserva marcado «retirado». Si no la has revisado, va a tu revisión semanal. Se aplica al publicar.",
    )
    expect(preguntaDeRetiro("publico", "Se reinventa", 0)).toBe(
      "¿Retiro «Se reinventa»? Ninguna etiqueta lo usa. Se aplica al publicar.",
    )
    expect(preguntaDeFusion("Mito", "Escena", 0)).toBe(
      "¿Fusiono «Mito» con «Escena»? Al publicar: ninguna etiqueta cambia.",
    )
    expect(preguntaDeFusion("Mito", "Escena", 2)).toBe(
      "¿Fusiono «Mito» con «Escena»? Al publicar: 2 etiquetas pasan a «Escena».",
    )
    expect(preguntaDeAsignar(1, "Techo profesional")).toBe(
      "¿Paso 1 etiqueta a «Techo profesional»? Queda anotado como corrección tuya.",
    )
    expect(textoOtroEstaBien("emocion")).toBe("Otra está bien")
    expect(textoOtroEstaBien("dolor")).toBe("Otro está bien")
    expect(preguntaDeOtro(3, "publico")).toBe("¿Dejas 3 etiquetas en Otro? Salen de esta lista.")
  })

  it("title the fusion picker, the history page and the chosen marks", () => {
    expect(etiquetaDeFusion("Mito")).toBe("Fusionar «Mito» con")
    expect(tituloDeHistorial("Dolor en LinkedIn")).toBe("Historial de Dolor en LinkedIn")
    expect([cuantasElegidas(1), cuantasElegidas(3)]).toEqual(["1 etiqueta elegida", "3 etiquetas elegidas"])
  })

  it("explain the dolor list", () => {
    expect(ayudaDeLista("dolor")).toBe(TEXTOS_DE_LISTAS.ayudaDolor)
    expect(ayudaDeLista("gancho")).toBeNull()
  })
})

describe("going back", () => {
  it("names the values that come back, leave or change name, and the fused tags staying", () => {
    const objetivo: ValorGuardado[] = [
      { valor: "escena", etiqueta: "Escena" },
      { valor: "mito", etiqueta: "Mito" },
      { valor: "rima", etiqueta: "Rima" },
    ]
    const actual: ValorGuardado[] = [
      { valor: "escena", etiqueta: "Escena viva" },
      { valor: "mito", etiqueta: "Mito", retirado: true },
      { valor: "rima", etiqueta: "Rima" },
      { valor: "pregunta", etiqueta: "Pregunta" },
    ]
    expect(lineasAlVolver(actual, objetivo)).toEqual([
      "Vuelve «Mito».",
      "Sale «Pregunta».",
      "«Escena viva» vuelve a llamarse «Escena».",
      TEXTOS_DE_LISTAS.fusionesQuedan,
    ])
  })

  it("says when a version was published and by whom", () => {
    const version: VersionDeLista = {
      id: 9,
      nombre: "Lista de partida",
      motivo: "Cambio 6",
      valores: [],
      cambios: [],
      estado: "anterior",
      revision: 0,
      creadaEn: "2026-11-14T12:00:00Z",
      aprobadaEn: "2026-12-03T22:00:00Z",
      aprobadaPor: null,
    }
    const cuando = etiquetaDeFecha("2026-12-03T22:00:00Z", "America/Santiago", "larga")
    expect(lineaDeVersion(version, "America/Santiago")).toBe(`${cuando} · Lista de partida`)
    expect(lineaDeVersion({ ...version, aprobadaPor: "c0" }, "America/Santiago")).toBe(
      `${cuando} · ${TEXTOS_DE_LISTAS.publicadaPorTi}`,
    )
  })
})

const fila = (extra: Partial<FilaNoCalzo>): FilaNoCalzo => ({
  marcaId: "m1",
  afirmacionId: "a1",
  lista: "dolor",
  red: "instagram",
  marca: "problema",
  redDeMarca: "instagram",
  frase: "depresión posparto y ansiedad de crianza",
  porQue: "ningún dolor de Instagram cubre la salud mental materna",
  texto: "Una idea",
  ...extra,
})

describe("Lo que no calzó", () => {
  it("builds the navigation and each group's revision from one read of the drafts", () => {
    const revisiones = { gancho: 7 }
    const resumen = resumenDeListas(revisiones, 3)
    expect(resumen.noCalzo).toBe(3)
    expect(resumen.listas.filter((l) => l.conBorrador).map((l) => l.lista.clave)).toEqual(["gancho"])
    expect([revisionDeBorrador(revisiones, "gancho"), revisionDeBorrador(revisiones, "emocion")]).toEqual([7, 0])
  })

  it("groups by list and network in Ajustes' order", () => {
    const grupos = agruparNoCalzo([
      fila({ marcaId: "m1" }),
      fila({ marcaId: "m2", lista: "emocion", red: "todas", marca: "emocion", redDeMarca: "linkedin" }),
      fila({ marcaId: "m3", lista: "publico", red: "linkedin", marca: "publico", redDeMarca: "linkedin" }),
    ])
    expect(grupos.map((g) => [g.lista.clave, g.titulo, g.filas.map((f) => f.marcaId)])).toEqual([
      ["publico-linkedin", "Público en LinkedIn", ["m3"]],
      ["dolor-instagram", "Dolor en Instagram", ["m1"]],
      ["emocion", "Emoción", ["m2"]],
    ])
  })

  it("suggests a label from the first phrase and describes each row", () => {
    expect(etiquetaSugerida([fila({ frase: null }), fila({})])).toBe("Depresión posparto y ansiedad de crianza")
    expect(
      etiquetaSugerida([fila({ frase: "una frase muy larga que sigue y sigue mucho más allá de lo que cabe bien" })]),
    ).toBe("Una frase muy larga que sigue y sigue mucho más allá de lo")
    expect(detalleDeFila(fila({}))).toBe(
      "Problema en Instagram · Por qué: ningún dolor de Instagram cubre la salud mental materna",
    )
  })

  it("offers the active values of the group's list, without the fallbacks", () => {
    const lista = listaDeClave("dolor-instagram")
    if (!lista) throw new Error("Falta la lista")
    expect(opcionesDeLista(CATALOGO_DE_PRUEBA, lista).map((o) => o.valor)).toEqual([
      "no_merecer_logros",
      "techo_profesional",
      "reinventarse_sin_estructura",
      "desconfianza_ia",
      "energia_limites",
      "propio_tdah",
    ])
    const emocion = listaDeClave("emocion")
    if (!emocion) throw new Error("Falta la lista")
    expect(opcionesDeLista(CATALOGO_DE_PRUEBA, emocion).some((o) => o.valor === "otra")).toBe(false)
  })
})
