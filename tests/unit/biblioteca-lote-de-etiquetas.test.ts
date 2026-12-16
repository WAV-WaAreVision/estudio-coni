import { describe, expect, it } from "vitest"
import { CONFIRMADA_POR_TI, CORREGIDA_POR_TI, NOMBRE_DE_CAMPO } from "@/lib/dominio/biblioteca/etiquetas-de-afirmacion"
import {
  type ItemDeLote,
  lineaDeCosasPorRevisar,
  MOTIVOS_DE_DUDA,
  pendientesDeLote,
  porQueEstaAqui,
  progresoDeLote,
  TEXTOS_DE_REVISION,
  tarjetaDeItem,
  type VozDeLaSemana,
  vozDeLaSemana,
} from "@/lib/dominio/biblioteca/lote-de-etiquetas"
import type { VozDelMaterial } from "@/lib/dominio/biblioteca/voces"
import {
  afirmacionDePrueba,
  CATALOGO_DE_PRUEBA,
  ID_DE_AFIRMACION,
  MARCA_EMOCION_LINKEDIN,
  marcaDePrueba,
} from "../fixtures/afirmaciones"

const item = (extra: Partial<ItemDeLote> = {}): ItemDeLote => ({
  posicion: 1,
  afirmacionId: ID_DE_AFIRMACION,
  campo: "emocion",
  red: "linkedin",
  marcaId: MARCA_EMOCION_LINKEDIN,
  motivo: "certeza_baja",
  hecha: false,
  ...extra,
})

describe("porQueEstaAqui", () => {
  it("says why each motivo brought the tag, with the reason of an Otro", () => {
    expect(porQueEstaAqui("certeza_baja", null)).toBe("Claude no estaba segura")
    expect(porQueEstaAqui("otro", "Soledad en el trabajo")).toBe("Quedó en Otro: Soledad en el trabajo")
    expect(porQueEstaAqui("otro", null)).toBe("Quedó en Otro")
    expect(porQueEstaAqui("gancho", null)).toBe("Tipo de gancho sugerido")
    expect(porQueEstaAqui("sin_clasificar", null)).toBe("Quedó sin clasificar")
  })

  it("says a retired value left the list", () => {
    expect(porQueEstaAqui("retirado", null)).toBe("Su valor se retiró de la lista")
  })

  it("keeps the batch's motive order of the database", () => {
    expect(MOTIVOS_DE_DUDA).toEqual(["sin_clasificar", "otro", "retirado", "gancho", "certeza_baja"])
  })
})

describe("progresoDeLote and pendientesDeLote", () => {
  it("count the pending cards for Inicio, so a pending item without a card is not counted", () => {
    const visible = afirmacionDePrueba()
    const tarjetas = [
      tarjetaDeItem(item(), visible, CATALOGO_DE_PRUEBA),
      tarjetaDeItem(item({ posicion: 2, hecha: true }), visible, CATALOGO_DE_PRUEBA),
      tarjetaDeItem(item({ posicion: 3 }), null, CATALOGO_DE_PRUEBA),
    ].flatMap((t) => (t ? [t] : []))
    expect(pendientesDeLote(tarjetas)).toBe(1)
    expect(pendientesDeLote([])).toBe(0)
  })

  it("counts the done cards over the cards drawn, so it matches the page", () => {
    const tarjetas = [item(), item({ posicion: 2, hecha: true })].flatMap((i) => {
      const t = tarjetaDeItem(i, afirmacionDePrueba(), CATALOGO_DE_PRUEBA)
      return t ? [t] : []
    })
    expect(tarjetas.map((t) => t.estado)).toEqual(["pendiente", "hecha"])
    expect(progresoDeLote(tarjetas)).toBe("1 de 2")
    expect(progresoDeLote([])).toBe("0 de 0")
  })
})

describe("lineaDeCosasPorRevisar", () => {
  it("counts voices and tags as things, singular and plural", () => {
    expect(lineaDeCosasPorRevisar(1)).toBe("Tienes 1 cosa para revisar")
    expect(lineaDeCosasPorRevisar(5)).toBe("Tienes 5 cosas para revisar")
  })
})

describe("TEXTOS_DE_REVISION", () => {
  it("has the page's sentences", () => {
    expect(TEXTOS_DE_REVISION).toMatchObject({
      titulo: "Para revisar esta semana",
      quienHabla: "Quién habla",
      listo: "Listo por esta semana. El próximo lote llega el lunes.",
      vacio: "No hay etiquetas dudosas esta semana.",
      error: "No pude cargar lo que hay para revisar. Vuelve a intentarlo en un rato.",
      verAfirmacion: "Ver la afirmación",
    })
  })
})

describe("tarjetaDeItem", () => {
  it("builds a pending mark's card: claim, author, tag and phrase, why, the network in the title, and the way to the claim", () => {
    expect(tarjetaDeItem(item(), afirmacionDePrueba(), CATALOGO_DE_PRUEBA)).toMatchObject({
      estado: "pendiente",
      posicion: 1,
      afirmacionId: ID_DE_AFIRMACION,
      campo: "emocion",
      red: "linkedin",
      marcaId: MARCA_EMOCION_LINKEDIN,
      texto: "El aislamiento pesa más que las horas extra.",
      autor: "Daniela Ruiz",
      titulo: "Emoción en LinkedIn",
      valor: "escepticismo",
      etiqueta: "Escepticismo",
      frase: "No me lo creo",
      motivo: "Claude no estaba segura",
      conFrase: true,
      confirmable: true,
      href: `/biblioteca/afirmaciones/${ID_DE_AFIRMACION}?desde=%2Fbiblioteca%2Fetiquetas%2Frevisar`,
    })
  })

  it("quotes the reason of a mark left in Otro", () => {
    const otro = marcaDePrueba({
      id: "aaaaaaaa-0000-4000-8000-000000000009",
      marca: "problema",
      valor: "otro",
      porQue: "Soledad",
      certeza: "media",
    })
    const tarjeta = tarjetaDeItem(
      item({ campo: "problema", marcaId: otro.id, motivo: "otro" }),
      afirmacionDePrueba({ marcas: [otro] }),
      CATALOGO_DE_PRUEBA,
    )
    expect(tarjeta).toMatchObject({
      estado: "pendiente",
      etiqueta: "Otro",
      porQue: "Soledad",
      motivo: "Quedó en Otro: Soledad",
      confirmable: true,
    })
  })

  it("offers no «Está bien» on a tipo still sin_clasificar", () => {
    const tarjeta = tarjetaDeItem(
      item({ campo: "tipo", red: "todas", marcaId: null, motivo: "sin_clasificar" }),
      afirmacionDePrueba({ tipo: "sin_clasificar" }),
      CATALOGO_DE_PRUEBA,
    )
    expect(tarjeta).toMatchObject({
      estado: "pendiente",
      titulo: NOMBRE_DE_CAMPO.tipo,
      etiqueta: "Sin clasificar",
      motivo: "Quedó sin clasificar",
      conFrase: false,
      confirmable: false,
    })
  })

  it("shows the hook type with the hook's phrase", () => {
    const tarjeta = tarjetaDeItem(
      item({ campo: "tipo_de_gancho", red: "todas", marcaId: null, motivo: "gancho" }),
      afirmacionDePrueba(),
      CATALOGO_DE_PRUEBA,
    )
    expect(tarjeta).toMatchObject({
      estado: "pendiente",
      titulo: "Tipo de gancho",
      valor: "verdad_incomoda",
      etiqueta: "Verdad incómoda",
      frase: "El aislamiento pesa más que las horas extra.",
      motivo: "Tipo de gancho sugerido",
      conFrase: false,
      confirmable: true,
    })
  })

  it("says how a done item ended: confirmed, corrected, its mark removed, or no longer pending", () => {
    const deConi = afirmacionDePrueba({
      marcas: [marcaDePrueba({ origen: "coni", certeza: "alta" })],
      correcciones: [
        {
          campo: "emocion",
          red: "linkedin",
          accion: "confirma",
          marcaId: MARCA_EMOCION_LINKEDIN,
          creadaEn: "2026-11-26T10:00:00+00:00",
        },
        { campo: "tipo", red: "todas", accion: "corrige", marcaId: null, creadaEn: "2026-11-26T10:01:00+00:00" },
      ],
    })
    expect(tarjetaDeItem(item({ hecha: true }), deConi, CATALOGO_DE_PRUEBA)).toMatchObject({
      estado: "hecha",
      etiqueta: "Escepticismo",
      revision: CONFIRMADA_POR_TI,
    })
    const tipo = item({ campo: "tipo", red: "todas", marcaId: null, motivo: "sin_clasificar", hecha: true })
    expect(tarjetaDeItem(tipo, deConi, CATALOGO_DE_PRUEBA)).toMatchObject({
      estado: "hecha",
      revision: CORREGIDA_POR_TI,
    })
    expect(tarjetaDeItem(item({ marcaId: null, hecha: true }), deConi, CATALOGO_DE_PRUEBA)).toMatchObject({
      estado: "hecha",
      etiqueta: null,
      revision: "Ya no está",
    })
    const evidencia = item({ campo: "evidencia", red: "todas", marcaId: null, motivo: "sin_clasificar", hecha: true })
    expect(tarjetaDeItem(evidencia, deConi, CATALOGO_DE_PRUEBA)).toMatchObject({
      estado: "hecha",
      revision: "Ya no está pendiente",
    })
  })

  it("has no card for a claim it cannot read, nor for a pending mark that is gone", () => {
    expect(tarjetaDeItem(item(), null, CATALOGO_DE_PRUEBA)).toBeNull()
    const otraFila = item({ marcaId: "aaaaaaaa-0000-4000-8000-00000000000f" })
    expect(tarjetaDeItem(otraFila, afirmacionDePrueba(), CATALOGO_DE_PRUEBA)).toBeNull()
  })
})

describe("a fusion on a batch card", () => {
  it("never credits Coni: a done card whose only log row is a fusion is no longer pending", () => {
    const fusionada = afirmacionDePrueba({
      correcciones: [
        {
          campo: "emocion",
          red: "linkedin",
          accion: "fusiona",
          marcaId: MARCA_EMOCION_LINKEDIN,
          creadaEn: "2026-12-03T12:00:00Z",
        },
      ],
    })
    expect(tarjetaDeItem(item({ hecha: true }), fusionada, CATALOGO_DE_PRUEBA)).toMatchObject({
      estado: "hecha",
      revision: TEXTOS_DE_REVISION.yaNoEstaPendiente,
    })
  })
})

const VOZ: VozDelMaterial = {
  id: "bbbbbbbb-0000-4000-8000-000000000001",
  etiqueta: "speaker_1",
  rol: "moderador",
  nombre: "Kilian M. Pohl",
  autorId: null,
  frase: "Le damos la palabra a Kilian.",
  segundo: 75,
  estado: "propuesta",
  afirmaciones: 4,
  nombreDeClaude: true,
  ideasDescartadas: false,
  origenDelNombre: "dicho",
  primerSegundo: 70,
  nombrePropuesto: "Kilian M. Pohl",
}
const MATERIAL = {
  id: "cccccccc-0000-4000-8000-000000000001",
  titulo: "Panel 1 - AI4MH Symposium 2026",
  tipo: "link",
  origen_url: "https://youtu.be/z2TSHNK8fY8",
  archivo_clave: null,
  borrar_desde: null,
}

describe("vozDeLaSemana", () => {
  it("carries the material's title and «Escuchar» at the phrase where the voice was introduced", () => {
    expect(vozDeLaSemana({ posicion: 1, hecha: false }, { voz: VOZ, material: MATERIAL })).toEqual({
      posicion: 1,
      hecha: false,
      voz: VOZ,
      material: "Panel 1 - AI4MH Symposium 2026",
      momento: {
        autor: "Kilian M. Pohl",
        desde: 75,
        hasta: null,
        origen: { tipo: "youtube", enlace: "https://youtu.be/z2TSHNK8fY8" },
      },
    })
  })

  it("has nothing to hear without the phrase's second or without something to play", () => {
    expect(
      vozDeLaSemana(
        { posicion: 1, hecha: false },
        { voz: { ...VOZ, segundo: null, primerSegundo: null }, material: MATERIAL },
      ).momento,
    ).toBeNull()
    expect(
      vozDeLaSemana({ posicion: 1, hecha: false }, { voz: VOZ, material: { ...MATERIAL, origen_url: null } }).momento,
    ).toBeNull()
    expect(vozDeLaSemana({ posicion: 1, hecha: false }, { voz: VOZ, material: null })).toMatchObject({
      material: null,
      momento: null,
    })
  })

  it("lets her hear a name read on screen at its first second, as the material's page links it", () => {
    const pantalla = { ...VOZ, frase: null, segundo: null, origenDelNombre: "pantalla" as const, primerSegundo: 70 }
    expect(vozDeLaSemana({ posicion: 1, hecha: false }, { voz: pantalla, material: MATERIAL }).momento).toEqual({
      autor: "Kilian M. Pohl",
      desde: 70,
      hasta: null,
      origen: { tipo: "youtube", enlace: "https://youtu.be/z2TSHNK8fY8" },
    })
    expect(
      vozDeLaSemana({ posicion: 1, hecha: false }, { voz: { ...pantalla, primerSegundo: null }, material: MATERIAL })
        .momento,
    ).toBeNull()
  })

  it("has nothing to hear once the material is marked for deletion", () => {
    expect(
      vozDeLaSemana(
        { posicion: 1, hecha: false },
        { voz: VOZ, material: { ...MATERIAL, borrar_desde: "2026-12-16T00:00:00Z" } },
      ).momento,
    ).toBeNull()
  })
})

describe("counts and progress with voices", () => {
  const voces: VozDeLaSemana[] = [
    vozDeLaSemana({ posicion: 1, hecha: true }, { voz: VOZ, material: MATERIAL }),
    vozDeLaSemana({ posicion: 2, hecha: false }, { voz: { ...VOZ, id: "otra" }, material: MATERIAL }),
  ]

  it("counts pending voices and pending tags together", () => {
    const tarjeta = tarjetaDeItem(item({ posicion: 3 }), afirmacionDePrueba(), CATALOGO_DE_PRUEBA)
    if (!tarjeta) throw new Error("La prueba esperaba una tarjeta")
    expect(pendientesDeLote([tarjeta], voces)).toBe(2)
    expect(progresoDeLote([tarjeta], voces)).toBe("1 de 3")
  })

  it("keeps counting tags alone when there are no voices", () => {
    expect(pendientesDeLote([])).toBe(0)
    expect(progresoDeLote([])).toBe("0 de 0")
  })
})
