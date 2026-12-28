// @vitest-environment node
import { describe, expect, it } from "vitest"
import { enLotes, leerVeredictos, type VeredictoDePar } from "@/lib/dominio/debates"

const v = (a: string, b: string, extra: Partial<VeredictoDePar> = {}): VeredictoDePar => ({
  a,
  b,
  veredicto: "coinciden",
  razon: "Dicen lo mismo.",
  dependeDe: [],
  seguro: true,
  ...extra,
})

describe("leerVeredictos", () => {
  it("keeps only pairs that were sent, once each, in the order and with the sides they were sent", () => {
    const pares = [
      { a: "1", b: "2" },
      { a: "1", b: "3" },
    ]
    const leidos = leerVeredictos(pares, [
      v("3", "1", { razon: "Al revés." }),
      v("8", "9"),
      v("1", "2", { razon: "La primera." }),
      v("2", "1", { razon: "Repetida." }),
    ])
    expect(leidos.map(({ a, b, razon }) => [a, b, razon])).toEqual([
      ["1", "2", "La primera."],
      ["1", "3", "Al revés."],
    ])
  })

  it("leaves out a pair without an answer or without a reason, so it stays pending", () => {
    const pares = [
      { a: "1", b: "2" },
      { a: "1", b: "3" },
    ]
    expect(leerVeredictos(pares, [v("1", "2", { razon: "  " })])).toEqual([])
  })

  it("does not let an answer without a reason hide a later one for the same pair", () => {
    const pares = [{ a: "1", b: "2" }]
    expect(leerVeredictos(pares, [v("1", "2", { razon: " " }), v("1", "2", { razon: "La buena." })])).toEqual([
      v("1", "2", { razon: "La buena." }),
    ])
  })

  it("drops dependeDe unless the verdict is matizan, and there keeps up to four different ones", () => {
    const pares = [
      { a: "1", b: "2" },
      { a: "1", b: "3" },
    ]
    const [contradicen, matizan] = leerVeredictos(pares, [
      v("1", "2", { veredicto: "contradicen", dependeDe: ["la edad"] }),
      v("1", "3", {
        veredicto: "matizan",
        dependeDe: ["la edad", " ", "la edad", "el país", "la época", "el uso", "otra"],
      }),
    ])
    expect(contradicen).toMatchObject({ dependeDe: [], seguro: true })
    expect(matizan).toMatchObject({ dependeDe: ["la edad", "el país", "la época", "el uso"], seguro: true })
  })

  it("keeps a nuance that names nothing it depends on, as doubtful", () => {
    expect(leerVeredictos([{ a: "1", b: "2" }], [v("1", "2", { veredicto: "matizan" })])).toEqual([
      v("1", "2", { veredicto: "matizan", seguro: false }),
    ])
  })

  it("removes long dashes and cuts a reason past 400 characters without splitting an emoji", () => {
    const [con, largo] = leerVeredictos(
      [
        { a: "1", b: "2" },
        { a: "1", b: "3" },
      ],
      [
        v("1", "2", { veredicto: "matizan", razon: "Una cosa \u2014 y otra.", dependeDe: ["edad \u2013 adultos"] }),
        v("1", "3", { razon: "🙂".repeat(401) }),
      ],
    )
    expect(con).toMatchObject({ razon: "Una cosa, y otra.", dependeDe: ["edad, adultos"] })
    expect(largo?.razon).toBe("🙂".repeat(400))
  })
  it("turns a dash between two digits into a hyphen, so a range keeps its meaning", () => {
    const [leido] = leerVeredictos(
      [{ a: "1", b: "2" }],
      [
        v("1", "2", {
          veredicto: "matizan",
          razon: "Entre 15\u201324 a\u00f1os y 30 \u2014 40 a\u00f1os \u2013 no antes.",
          dependeDe: ["edad 15 \u2013 24", "de 3\u20145 horas"],
        }),
      ],
    )
    expect(leido).toMatchObject({
      razon: "Entre 15-24 a\u00f1os y 30-40 a\u00f1os, no antes.",
      dependeDe: ["edad 15-24", "de 3-5 horas"],
    })
  })

  it("leaves nothing Postgres would reject: a NUL, other control characters or half an emoji", () => {
    const [leido] = leerVeredictos(
      [{ a: "1", b: "2" }],
      [
        v("1", "2", {
          veredicto: "matizan",
          razon: "Una\u0000cosa\ny otra \ud83d",
          dependeDe: ["la\u0007edad", "\u0000"],
        }),
      ],
    )
    expect(leido).toMatchObject({ razon: "Una cosa y otra \ufffd", dependeDe: ["la edad"] })
  })
})

describe("enLotes", () => {
  it("puts pairs that share ideas in the same batch and loses none", () => {
    const pares = [
      { a: "1", b: "2" },
      { a: "7", b: "8" },
      { a: "1", b: "3" },
      { a: "7", b: "9" },
      { a: "2", b: "3" },
    ]
    expect(enLotes(pares, 3)).toEqual([
      [pares[0], pares[2], pares[4]],
      [pares[1], pares[3]],
    ])
  })

  it("makes batches of 25 and none for no pairs", () => {
    const pares = Array.from({ length: 60 }, (_, i) => ({ a: `a${i}`, b: `b${i}` }))
    expect(enLotes(pares).map((lote) => lote.length)).toEqual([25, 25, 10])
    expect(enLotes([])).toEqual([])
  })
})
