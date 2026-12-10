import { describe, expect, it } from "vitest"
import {
  aPartes,
  FALTANTE_MAXIMO,
  faltante,
  fueraDeVentana,
  HUECO_MAXIMO_SEGUNDOS,
  huecos,
  pistasDeHablantes,
  SEGUNDOS_POR_VENTANA,
  type Segmento,
  SOLAPE_SEGUNDOS,
  unirHueco,
  unirVentanas,
  type Ventana,
  ventanasDe,
  ventanasDeHueco,
} from "@/lib/ingesta/gemini-tramos"
import { Parte } from "@/lib/ingesta/partes"

const seg = (inicio: number, fin: number, texto = `t${inicio}`, hablante = "Hablante 1"): Segmento => ({
  inicio,
  fin,
  hablante,
  nombre: null,
  pista: null,
  texto,
})

describe("the window constants", () => {
  it("are 20-minute windows with one minute of overlap, 90 s gaps and 25 % missing at most", () => {
    expect([SEGUNDOS_POR_VENTANA, SOLAPE_SEGUNDOS, HUECO_MAXIMO_SEGUNDOS, FALTANTE_MAXIMO]).toEqual([
      1200, 60, 90, 0.25,
    ])
  })
})

describe("ventanasDe", () => {
  it("makes one window for 5 minutes", () => {
    expect(ventanasDe(300)).toEqual([{ numero: 1, desde: 0, hasta: 300 }])
  })

  it("makes one window for exactly 20 minutes", () => {
    expect(ventanasDe(1200)).toEqual([{ numero: 1, desde: 0, hasta: 1200 }])
  })

  it("overlaps the second window by one minute for 39 minutes", () => {
    expect(ventanasDe(2340)).toEqual([
      { numero: 1, desde: 0, hasta: 1200 },
      { numero: 2, desde: 1140, hasta: 2340 },
    ])
  })

  it("clips the last window to the duration for 61 minutes", () => {
    expect(ventanasDe(3660)).toEqual([
      { numero: 1, desde: 0, hasta: 1200 },
      { numero: 2, desde: 1140, hasta: 2340 },
      { numero: 3, desde: 2280, hasta: 3480 },
      { numero: 4, desde: 3420, hasta: 3660 },
    ])
  })

  it("covers 180 minutes with ten overlapping windows", () => {
    const ventanas = ventanasDe(10_800)
    expect(ventanas).toHaveLength(10)
    expect(ventanas[0]).toEqual({ numero: 1, desde: 0, hasta: 1200 })
    expect(ventanas.at(-1)).toEqual({ numero: 10, desde: 10_260, hasta: 10_800 })
    for (const [i, v] of ventanas.entries()) {
      const siguiente = ventanas[i + 1]
      if (siguiente) expect(v.hasta - siguiente.desde).toBe(60)
    }
  })

  it("refuses a video without duration", () => {
    expect(() => ventanasDe(0)).toThrow()
  })
})

describe("unirVentanas", () => {
  const w1: Ventana = { numero: 1, desde: 0, hasta: 1200 }
  const w2: Ventana = { numero: 2, desde: 1140, hasta: 2340 }

  it("drops the later window's segments that start before the previous window's last end", () => {
    const unidos = unirVentanas([
      {
        ventana: w2,
        segmentos: [seg(1150, 1170, "repetido"), seg(1185, 1210, "repetido tarde"), seg(1199, 1230, "x")],
      },
      { ventana: w1, segmentos: [seg(0, 20), seg(1150, 1170, "repetido"), seg(1170, 1199, "último")] },
    ])
    expect(unidos.map((s) => s.texto)).toEqual(["t0", "repetido", "último", "x"])
  })

  it("keeps the order by start inside a window that came unsorted", () => {
    const unidos = unirVentanas([{ ventana: w1, segmentos: [seg(40, 60), seg(0, 20), seg(20, 40)] }])
    expect(unidos.map((s) => s.inicio)).toEqual([0, 20, 40])
  })

  it("keeps everything when the previous window came back empty", () => {
    const unidos = unirVentanas([
      { ventana: w1, segmentos: [] },
      { ventana: w2, segmentos: [seg(1150, 1170)] },
    ])
    expect(unidos.map((s) => s.inicio)).toEqual([1150])
  })
})

describe("huecos", () => {
  it("finds a gap at the start, in the middle and at the end, only past 90 s", () => {
    const segmentos = [seg(100, 200), seg(250, 400), seg(2490 + 200, 2800), seg(2800, 2900)]
    expect(huecos(segmentos, 3000)).toEqual([
      { desde: 0, hasta: 100 },
      { desde: 400, hasta: 2690 },
      { desde: 2900, hasta: 3000 },
    ])
  })

  it("ignores pauses of 90 s or less", () => {
    expect(huecos([seg(90, 200), seg(290, 400)], 490)).toEqual([])
  })

  it("does not see a gap behind a long segment that covers a shorter one", () => {
    expect(huecos([seg(0, 500), seg(10, 20), seg(550, 600)], 600)).toEqual([])
  })

  it("is the whole video when nothing came back", () => {
    expect(huecos([], 1200)).toEqual([{ desde: 0, hasta: 1200 }])
  })
})

describe("faltante", () => {
  it("is the share of the duration the gaps take", () => {
    expect(
      faltante(
        [
          { desde: 0, hasta: 300 },
          { desde: 900, hasta: 1200 },
        ],
        2400,
      ),
    ).toBe(0.25)
  })
})

describe("ventanasDeHueco", () => {
  it("pads the gap 30 s on each side", () => {
    expect(ventanasDeHueco({ desde: 2490, hasta: 2690 }, 5378, 6)).toEqual([{ numero: 6, desde: 2460, hasta: 2720 }])
  })

  it("clips the padding to the start and the end of the video", () => {
    expect(ventanasDeHueco({ desde: 10, hasta: 200 }, 5378, 6)).toEqual([{ numero: 6, desde: 0, hasta: 230 }])
    expect(ventanasDeHueco({ desde: 5200, hasta: 5378 }, 5378, 7)).toEqual([{ numero: 7, desde: 5170, hasta: 5378 }])
  })

  it("splits a gap longer than 20 minutes into overlapping windows of at most 20 minutes", () => {
    expect(ventanasDeHueco({ desde: 1000, hasta: 3500 }, 10_800, 11)).toEqual([
      { numero: 11, desde: 970, hasta: 2170 },
      { numero: 12, desde: 2110, hasta: 3310 },
      { numero: 13, desde: 3250, hasta: 3530 },
    ])
  })
})

describe("unirHueco", () => {
  it("adds only the segments that start inside the gap, in order", () => {
    const antes = [seg(0, 400), seg(2690, 2800)]
    const nuevos = [seg(2465, 2495, "contexto"), seg(2490, 2600, "a"), seg(2600, 2689, "b"), seg(2690, 2720, "c")]
    const unidos = unirHueco(antes, { desde: 400, hasta: 2690 }, nuevos)
    expect(unidos.map((s) => s.texto)).toEqual(["t0", "contexto", "a", "b", "t2690"])
  })
})

describe("fueraDeVentana", () => {
  const v: Ventana = { numero: 2, desde: 1140, hasta: 2340 }

  it("accepts times up to 5 s outside the window", () => {
    expect(fueraDeVentana([seg(1135, 1200), seg(2300, 2345)], v)).toBe(false)
  })

  it("flags a segment that starts or ends further out", () => {
    expect(fueraDeVentana([seg(1134, 1200)], v)).toBe(true)
    expect(fueraDeVentana([seg(2300, 2346)], v)).toBe(true)
  })

  it("flags times relative to the window instead of the video", () => {
    expect(fueraDeVentana([seg(0, 30), seg(30, 60)], v)).toBe(true)
  })
})

describe("aPartes", () => {
  it("turns segments into voice parts with start, end and speaker (the 5a shape)", () => {
    const partes = aPartes([
      { inicio: 233, fin: 250.5, hablante: "Hablante 2", nombre: "Marlynn Wei", pista: "psiquiatra", texto: " Hola " },
      seg(251, 260, "   "),
    ])
    expect(partes).toEqual([
      { texto: "Hola", ubicacion: { segundo: 233, hasta: 250.5, hablante: "Hablante 2", pista: "voz" } },
    ])
    for (const parte of partes) expect(Parte.parse(parte)).toEqual(parte)
  })
})

describe("pistasDeHablantes", () => {
  it("gives each speaker, in order of appearance, its most repeated name and its first hint", () => {
    const con = (s: Segmento, nombre: string | null, pista: string | null): Segmento => ({ ...s, nombre, pista })
    expect(
      pistasDeHablantes([
        con(seg(0, 10, "a", "Hablante 2"), null, null),
        con(seg(10, 20, "b", "Hablante 1"), "Rebeca Brendel", "Moderadora"),
        con(seg(20, 30, "c", "Hablante 1"), "Rebecca Brendel", "Presenta"),
        con(seg(30, 40, "d", "Hablante 1"), "Rebecca Brendel", null),
        con(seg(40, 50, "e", "Hablante 2"), " ", "Psiquiatra"),
      ]),
    ).toEqual([
      { etiqueta: "Hablante 2", nombre: null, pista: "Psiquiatra" },
      { etiqueta: "Hablante 1", nombre: "Rebecca Brendel", pista: "Moderadora" },
    ])
  })
})
