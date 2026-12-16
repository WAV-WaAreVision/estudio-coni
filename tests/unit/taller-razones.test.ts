import { describe, expect, it } from "vitest"
import {
  LARGO_MAXIMO_DE_RAZON,
  razonDeExploracion,
  razonDeSugerencia,
  textoDelUmbral,
} from "@/lib/dominio/taller/sugerencias"

const RAYAS = /[\u2013\u2014]/

describe("razonDeSugerencia", () => {
  it("handles her habit, the new pair, shared authors and the network when every part is known", () => {
    const texto = razonDeSugerencia({
      habitual: ["Síndrome del impostor", "TDAH en adultas"],
      nuevo: ["Síndrome del impostor", "Liderazgo femenino"],
      autores: 2,
      red: "linkedin",
      rindeFuerte: false,
    })
    expect(texto).toBe(
      "Combinas seguido Síndrome del impostor con TDAH en adultas. ¿Probaste Síndrome del impostor con Liderazgo femenino? Comparten 2 personas citadas y en LinkedIn calzan bien.",
    )
    expect(texto).not.toMatch(RAYAS)
  })

  it("says one person in singular and leaves out what it does not know", () => {
    expect(razonDeSugerencia({ habitual: null, nuevo: ["A", "B"], autores: 1, red: null, rindeFuerte: false })).toBe(
      "¿Probaste A con B? Comparten 1 persona citada.",
    )
  })

  it("says the network performs strongly when change 13 says so", () => {
    expect(
      razonDeSugerencia({ habitual: null, nuevo: ["A", "B"], autores: 0, red: "instagram", rindeFuerte: true }),
    ).toBe("¿Probaste A con B? En Instagram rinde fuerte.")
  })

  it("asks only the question when there is nothing else to say", () => {
    expect(razonDeSugerencia({ habitual: null, nuevo: ["A", "B"], autores: 0, red: null, rindeFuerte: false })).toBe(
      "¿Probaste A con B?",
    )
  })

  it("falls back to the question, cut at 300 characters, when long names make it too long", () => {
    const largo = "a".repeat(160)
    const texto = razonDeSugerencia({
      habitual: [largo, largo],
      nuevo: [largo, largo],
      autores: 2,
      red: "linkedin",
      rindeFuerte: false,
    })
    expect(texto).toHaveLength(LARGO_MAXIMO_DE_RAZON)
    expect(texto.startsWith("¿Probaste ")).toBe(true)
    expect(texto.endsWith("…")).toBe(true)
  })

  it("says both topics interest her a lot only when told so, after the network", () => {
    const base = {
      habitual: null,
      nuevo: ["A", "B"] as const,
      autores: 0,
      red: "linkedin" as const,
      rindeFuerte: false,
    }
    expect(razonDeSugerencia({ ...base, losDosTeInteresan: true })).toBe(
      "¿Probaste A con B? En LinkedIn calzan bien y los dos te interesan mucho.",
    )
    expect(razonDeSugerencia(base)).toBe("¿Probaste A con B? En LinkedIn calzan bien.")
  })

  it("joins three backings with a comma and «y» before the last, and two with «y» alone", () => {
    const base = { habitual: null, nuevo: ["A", "B"] as const, red: "linkedin" as const, rindeFuerte: false }
    expect(razonDeSugerencia({ ...base, autores: 2, losDosTeInteresan: true })).toBe(
      "¿Probaste A con B? Comparten 2 personas citadas, en LinkedIn calzan bien y los dos te interesan mucho.",
    )
    expect(razonDeSugerencia({ ...base, autores: 2 })).toBe(
      "¿Probaste A con B? Comparten 2 personas citadas y en LinkedIn calzan bien.",
    )
  })
})

describe("razonDeExploracion", () => {
  it("names the two topics in alphabetical order", () => {
    expect(razonDeExploracion("Liderazgo femenino", "Autocuidado")).toBe(
      "Algo distinto a lo habitual: Autocuidado con Liderazgo femenino.",
    )
  })
})

describe("textoDelUmbral", () => {
  it("says how many combinations she has when she has fewer than 10", () => {
    expect(textoDelUmbral(3)).toBe("Cuando lleves 10 combinaciones te sugiero pares. Llevas 3.")
    expect(textoDelUmbral(1)).toBe("Cuando lleves 10 combinaciones te sugiero pares. Llevas 1.")
  })
})
