import { describe, expect, it } from "vitest"
import {
  aPartes,
  FALTANTE_MAXIMO,
  faltante,
  fueraDeVentana,
  HUECO_MAXIMO_SEGUNDOS,
  huecos,
  pistasDeHablantes,
  pistasDelVideo,
  SEGUNDOS_POR_VENTANA,
  type Segmento,
  SOLAPE_SEGUNDOS,
  unirHueco,
  unirVentanas,
  type Ventana,
  ventanasDe,
  ventanasDeHueco,
  vocesConocidasDe,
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

  it("cuts at the middle of the overlap: the earlier window up to 1170, the later one after it", () => {
    const unidos = unirVentanas([
      { ventana: w2, segmentos: [seg(1150, 1170, "repetido"), seg(1185, 1210, "b entero"), seg(1210, 1230, "c")] },
      { ventana: w1, segmentos: [seg(0, 20), seg(1150, 1170, "repetido"), seg(1185, 1200, "b cortado")] },
    ])
    expect(unidos.map((s) => s.texto)).toEqual(["t0", "repetido", "b entero", "c"])
  })

  it("keeps a, the whole b of the later window and c (the review's case)", () => {
    const unidos = unirVentanas([
      { ventana: w1, segmentos: [seg(1170, 1185, "a"), seg(1185, 1200, "b cortado")] },
      { ventana: w2, segmentos: [seg(1185, 1215, "b entero"), seg(1215, 1240, "c")] },
    ])
    expect(unidos.map((s) => s.texto)).toEqual(["a", "b entero", "c"])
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
    const nuevos = [seg(370, 400, "relleno"), seg(400, 500, "a"), seg(2600, 2689, "b"), seg(2690, 2720, "c")]
    const unidos = unirHueco(antes, { desde: 400, hasta: 2690 }, [
      { ventana: { numero: 3, desde: 370, hasta: 2720 }, segmentos: nuevos },
    ])
    expect(unidos.map((s) => s.texto)).toEqual(["t0", "a", "b", "t2690"])
  })

  it("joins a gap asked in several windows by the middle of their overlap, losing nothing at the seam", () => {
    const antes = [seg(0, 400), seg(3530, 3600)]
    const unidos = unirHueco(antes, { desde: 400, hasta: 3530 }, [
      {
        ventana: { numero: 4, desde: 370, hasta: 1570 },
        segmentos: [seg(400, 430, "a"), seg(1540, 1555, "x"), seg(1555, 1570, "y cortado")],
      },
      {
        ventana: { numero: 5, desde: 1510, hasta: 2710 },
        segmentos: [seg(1555, 1580, "y entero"), seg(1580, 1600, "z")],
      },
    ])
    expect(unidos.map((s) => s.texto)).toEqual(["t0", "a", "x", "y entero", "z", "t3530"])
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

describe("vocesConocidasDe", () => {
  it("describes every label from the windows stored so far: name, hint, when it was heard and what it said", () => {
    const con = (s: Segmento, nombre: string | null, pista: string | null): Segmento => ({ ...s, nombre, pista })
    expect(
      vocesConocidasDe([
        con(seg(0, 20, "Welcome everyone to the keynote panel.", "Hablante 1"), null, "Anfitrión del evento"),
        con(seg(20, 60, "Please welcome our moderator. Come on up.", "Hablante 1"), null, null),
        con(seg(60, 90, "Thank you. I am Carolyn.", "Hablante 2"), "Carolyn", "Moderadora"),
        con(seg(3700, 3725, "Más tarde.", "Hablante 2"), null, null),
      ]),
    ).toEqual([
      {
        hablante: "Hablante 1",
        nombre: null,
        pista: "Anfitrión del evento",
        desde: 0,
        hasta: 60,
        muestra: "Welcome everyone to the keynote panel. Please welcome our moderator. Come on up.",
      },
      {
        hablante: "Hablante 2",
        nombre: "Carolyn",
        pista: "Moderadora",
        desde: 60,
        hasta: 3725,
        muestra: "Thank you. I am Carolyn. Más tarde.",
      },
    ])
  })

  it("keeps the sample short, cut at a word", () => {
    const largo = Array.from({ length: 30 }, (_, i) =>
      seg(i * 10, i * 10 + 10, `palabra${i} otra cosa más`, "Hablante 1"),
    )
    const [voz] = vocesConocidasDe(largo)
    expect(voz?.muestra.length).toBeLessThanOrEqual(201)
    expect(voz?.muestra.endsWith("…")).toBe(true)
    expect(voz?.muestra).toMatch(/ (palabra\d+|otra|cosa|más)…$/)
  })
})

describe("pistasDelVideo", () => {
  const con = (s: Segmento, nombre: string | null, pista: string | null): Segmento => ({ ...s, nombre, pista })
  const segmentos = [
    con(seg(0, 60, "Welcome. Come on up.", "Hablante 1"), null, "Anfitrión del evento"),
    con(seg(60, 90, "Thank you.", "Hablante 2"), null, null),
    con(seg(90, 120, "Access matters.", "Hablante 3"), "Ehsan", "Panelista"),
  ]

  it("names a label from the screen when Gemini tied the name to it, and keeps the other names as loose hints", () => {
    expect(
      pistasDelVideo(segmentos, [
        { nombre: "Carolyn Rodriguez", rol: "Moderadora, APA", hablante: "Hablante 2" },
        { nombre: "Vaile Wright", rol: "Senior Director, APA", hablante: null },
        { nombre: "Brandon Smith", rol: null, hablante: "Hablante 9" },
        { nombre: " ", rol: null, hablante: null },
        { nombre: "vaile wright", rol: null, hablante: null },
        { nombre: "Ehsan", rol: "Panelista", hablante: null },
      ]),
    ).toEqual([
      { etiqueta: "Hablante 1", nombre: null, pista: "Anfitrión del evento" },
      { etiqueta: "Hablante 2", nombre: "Carolyn Rodriguez", pista: "Moderadora, APA" },
      { etiqueta: "Hablante 3", nombre: "Ehsan", pista: "Panelista" },
      { etiqueta: null, nombre: "Vaile Wright", pista: "Senior Director, APA" },
      { etiqueta: null, nombre: "Brandon Smith", pista: null },
    ])
  })

  it("keeps a name Gemini heard for a label over one shown on screen", () => {
    expect(
      pistasDelVideo(segmentos, [{ nombre: "E. Khan", rol: "Psicólogo", hablante: "Hablante 3" }]).slice(2),
    ).toEqual([
      { etiqueta: "Hablante 3", nombre: "Ehsan", pista: "Panelista" },
      { etiqueta: null, nombre: "E. Khan", pista: "Psicólogo" },
    ])
  })
})
