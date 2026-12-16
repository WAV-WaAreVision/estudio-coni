// @vitest-environment node
import { describe, expect, it } from "vitest"
import {
  etiquetaDelMomento,
  finDelFragmento,
  momentosDe,
  origenDe,
  SEGUNDOS_SIN_FIN,
  TITULO_DE_ESCUCHAR,
} from "@/lib/dominio/escuchar"

const VIDEO = "https://youtu.be/z2TSHNK8fY8"
const youtube = { id: "m1", tipo: "link", origen_url: VIDEO, archivo_clave: null, borrar_desde: null }
const audio = {
  id: "m2",
  tipo: "audio",
  origen_url: null,
  archivo_clave: "materiales/m2/original.mp3",
  borrar_desde: null,
}
const video = {
  id: "m3",
  tipo: "video",
  origen_url: null,
  archivo_clave: "materiales/m3/original.mp4",
  borrar_desde: null,
}
const pdf = {
  id: "m4",
  tipo: "documento",
  origen_url: null,
  archivo_clave: "materiales/m4/original.pdf",
  borrar_desde: null,
}
const pagina = {
  id: "m5",
  tipo: "link",
  origen_url: "https://example.com/nota",
  archivo_clave: null,
  borrar_desde: null,
}

describe("origenDe", () => {
  it("opens a YouTube video at its second, and plays an uploaded audio or video in the app", () => {
    expect(origenDe(youtube)).toEqual({ tipo: "youtube", enlace: VIDEO })
    expect(origenDe(audio)).toEqual({ tipo: "archivo", materialId: "m2" })
    expect(origenDe(video)).toEqual({ tipo: "archivo", materialId: "m3" })
  })

  it("has nothing to play for a document, a web page or an audio without its file", () => {
    expect(origenDe(pdf)).toBeNull()
    expect(origenDe(pagina)).toBeNull()
    expect(origenDe({ ...audio, archivo_clave: null })).toBeNull()
  })

  it("has nothing to play for a material marked for deletion", () => {
    const marcado = "2026-12-01T00:00:00Z"
    expect(origenDe({ ...youtube, borrar_desde: marcado })).toBeNull()
    expect(origenDe({ ...audio, borrar_desde: marcado })).toBeNull()
    expect(
      momentosDe(
        [{ id: "a1", autor: "X" }],
        [{ id: "a1", ubicacion: { segundo: 5 }, material: { ...audio, borrar_desde: marcado } }],
      ),
    ).toEqual([])
  })
})

describe("momentosDe", () => {
  it("gives one moment per claim with a second, in the backing's order, with the author the backing froze", () => {
    const respaldo = [
      { id: "a3", autor: "Jane P. Kim" },
      { id: "a1", autor: "Kilian M. Pohl" },
      { id: "a2", autor: "OMS" },
      { id: "a4", autor: "Nadie" },
      { id: "a5", autor: "Ana" },
      { id: "a6", autor: "Luis" },
    ]
    const filas = [
      { id: "a1", ubicacion: { segundo: 621, hablante: "speaker_0", pista: "voz" }, material: youtube },
      { id: "a2", ubicacion: { pagina: 3 }, material: pdf },
      { id: "a3", ubicacion: { segundo: 30, hasta: 44.5, pista: "voz" }, material: audio },
      { id: "a5", ubicacion: { imagen: 2 }, material: audio },
      { id: "a6", ubicacion: { segundo: 12, pista: "voz" }, material: null },
    ]
    expect(momentosDe(respaldo, filas)).toEqual([
      {
        afirmacionId: "a3",
        autor: "Jane P. Kim",
        desde: 30,
        hasta: 44.5,
        origen: { tipo: "archivo", materialId: "m2" },
      },
      {
        afirmacionId: "a1",
        autor: "Kilian M. Pohl",
        desde: 621,
        hasta: null,
        origen: { tipo: "youtube", enlace: VIDEO },
      },
    ])
  })

  it("has no moment for a document's claim even with a second, nor for a location that does not read", () => {
    const una = [{ id: "a1", autor: "X" }]
    expect(momentosDe(una, [{ id: "a1", ubicacion: { segundo: 5, pista: "voz" }, material: pdf }])).toEqual([])
    expect(momentosDe(una, [{ id: "a1", ubicacion: { segundo: "5" }, material: audio }])).toEqual([])
    expect(momentosDe(una, [{ id: "a1", ubicacion: null, material: audio }])).toEqual([])
  })
})

describe("finDelFragmento", () => {
  it("ends at the claim's end, or 30 seconds after its start when it has none", () => {
    expect(SEGUNDOS_SIN_FIN).toBe(30)
    expect(finDelFragmento({ desde: 30, hasta: 44.5 })).toBe(44.5)
    expect(finDelFragmento({ desde: 30, hasta: null })).toBe(60)
  })

  it("falls back to 30 seconds when the stored end is not after the start", () => {
    expect(finDelFragmento({ desde: 30, hasta: 30 })).toBe(60)
    expect(finDelFragmento({ desde: 30, hasta: 12 })).toBe(60)
  })
})

describe("etiquetaDelMomento", () => {
  it("names the speaker and the minute, with hours past an hour", () => {
    expect(etiquetaDelMomento({ autor: "Kilian M. Pohl", desde: 621 })).toBe("▶ Kilian M. Pohl · 10:21")
    expect(etiquetaDelMomento({ autor: "Jane P. Kim", desde: 3725 })).toBe("▶ Jane P. Kim · 1:02:05")
    expect(etiquetaDelMomento({ autor: "Ana", desde: 5 })).toBe("▶ Ana · 0:05")
  })

  it("titles the block as the spec says", () => {
    expect(TITULO_DE_ESCUCHAR).toBe("Escuchar antes de firmar")
  })
})
