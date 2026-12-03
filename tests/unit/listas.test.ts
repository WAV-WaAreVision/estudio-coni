import { describe, expect, it } from "vitest"
import { Falla } from "@/lib/dominio/falla"
import {
  aplicarOperacion,
  CLAVES_DE_LISTA,
  claveNueva,
  LISTAS_EDITABLES,
  type ListaEnEdicion,
  listaDeClave,
  nombreDeLista,
  type Operacion,
  RECHAZOS_DE_LISTA,
  RUTA_DE_LISTAS,
  rutaDeHistorial,
  rutaDeLista,
  TEXTOS_DE_LISTAS,
} from "@/lib/dominio/listas"
import type { Lista, ValorGuardado } from "@/lib/dominio/vocabulario"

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
  { valor: "otra", etiqueta: "Otra", grupo: "respaldo" },
]

const sinCambios = (valores: ValorGuardado[]): ListaEnEdicion => ({ valores, cambios: [] })

function aplicar(
  lista: Lista,
  vigente: ValorGuardado[],
  operacion: Operacion,
  actual: ListaEnEdicion = sinCambios(vigente),
  ocupadas: string[] = vigente.map((v) => v.valor),
): ListaEnEdicion {
  return aplicarOperacion({ lista, vigente, actual, ocupadas: new Set(ocupadas) }, operacion)
}

function rechazo(fn: () => unknown): string {
  try {
    fn()
  } catch (error) {
    if (error instanceof Falla) return error.message
    throw error
  }
  throw new Error("Se esperaba un rechazo")
}

describe("the eight lists", () => {
  it("are listed once each, in Ajustes' order, with their network", () => {
    expect(LISTAS_EDITABLES.map((l) => l.clave)).toEqual([...CLAVES_DE_LISTA])
    expect(listaDeClave("dolor-instagram")).toEqual({ clave: "dolor-instagram", lista: "dolor", red: "instagram" })
    expect(listaDeClave("emocion")).toEqual({ clave: "emocion", lista: "emocion", red: "todas" })
    expect(listaDeClave("dolor")).toBeNull()
  })

  it("are named as the claim page names its fields, with the network when there is one", () => {
    const nombres = LISTAS_EDITABLES.map((l) => nombreDeLista(l))
    expect(nombres).toEqual([
      "Qué tipo de idea es",
      "Qué la respalda",
      "Público en LinkedIn",
      "Público en Instagram",
      "Dolor en LinkedIn",
      "Dolor en Instagram",
      "Emoción",
      "Tipo de gancho",
    ])
  })

  it("have their own address and history", () => {
    expect(RUTA_DE_LISTAS).toBe("/ajustes/listas")
    expect(rutaDeLista("publico-linkedin")).toBe("/ajustes/listas/publico-linkedin")
    expect(rutaDeHistorial("gancho")).toBe("/ajustes/listas/gancho/historial")
  })
})

describe("claveNueva", () => {
  it("makes a key from the label without accents or signs", () => {
    expect(claveNueva("Salud mental materna", new Set())).toBe("salud_mental_materna")
    expect(claveNueva("  Ñoño / Ácido!  ", new Set())).toBe("nono_acido")
    expect(claveNueva("!!!", new Set())).toBe("valor")
  })

  it("never takes a key the list ever had or a fallback", () => {
    expect(claveNueva("Escena", new Set(["escena", "escena_2"]))).toBe("escena_3")
    expect(claveNueva("Otra", new Set())).toBe("otra_2")
    expect(claveNueva("Ninguno", new Set())).toBe("ninguno_2")
  })
})

describe("aplicarOperacion", () => {
  it("adds a value with a new key and its operation, carrying the marks from Lo que no calzó", () => {
    const resultado = aplicar(
      "gancho",
      GANCHO,
      { accion: "agrega", etiqueta: " Rima ", descripcion: "", marcas: ["m1"] },
      sinCambios(GANCHO),
      ["escena", "mito", "confesion", "rima"],
    )
    expect(resultado.valores.at(-1)).toEqual({ valor: "rima_2", etiqueta: "Rima" })
    expect(resultado.cambios).toEqual([{ accion: "agrega", valor: "rima_2", destino: null, marcas: ["m1"] }])
  })

  it("refuses a new value where the list is closed, without a name, with a repeated name or an emotion without group", () => {
    expect(rechazo(() => aplicar("tipo", GANCHO, { accion: "agrega", etiqueta: "Pregunta", descripcion: "" }))).toBe(
      TEXTOS_DE_LISTAS.listaCerrada,
    )
    expect(rechazo(() => aplicar("gancho", GANCHO, { accion: "agrega", etiqueta: "  ", descripcion: "" }))).toBe(
      TEXTOS_DE_LISTAS.faltaEtiqueta,
    )
    expect(rechazo(() => aplicar("gancho", GANCHO, { accion: "agrega", etiqueta: "escena", descripcion: "" }))).toBe(
      TEXTOS_DE_LISTAS.etiquetaRepetida,
    )
    expect(rechazo(() => aplicar("emocion", EMOCION, { accion: "agrega", etiqueta: "Ternura", descripcion: "" }))).toBe(
      TEXTOS_DE_LISTAS.faltaGrupo,
    )
  })

  it("adds an emotion with its group and activation", () => {
    const resultado = aplicar("emocion", EMOCION, {
      accion: "agrega",
      etiqueta: "Ternura",
      descripcion: "Cuidado suave.",
      grupo: "solucion",
      activacion: "baja",
    })
    expect(resultado.valores.at(-1)).toEqual({
      valor: "ternura",
      etiqueta: "Ternura",
      descripcion: "Cuidado suave.",
      grupo: "solucion",
      activacion: "baja",
    })
  })

  it("edits a vigente value with one edita however many times, and drops an emptied description", () => {
    const una = aplicar("gancho", GANCHO, {
      accion: "edita",
      valor: "confesion",
      etiqueta: "Confesión",
      descripcion: "",
    })
    expect(una.valores.find((v) => v.valor === "confesion")).toEqual({ valor: "confesion", etiqueta: "Confesión" })
    const dos = aplicar(
      "gancho",
      GANCHO,
      { accion: "edita", valor: "confesion", etiqueta: "Lo confieso", descripcion: "" },
      una,
    )
    expect(dos.cambios).toEqual([{ accion: "edita", valor: "confesion", destino: null }])
    expect(dos.valores.find((v) => v.valor === "confesion")?.etiqueta).toBe("Lo confieso")
  })

  it("edits a value added in the same draft without an edita", () => {
    const agregado = aplicar("gancho", GANCHO, { accion: "agrega", etiqueta: "Pregunta", descripcion: "" })
    const editado = aplicar(
      "gancho",
      GANCHO,
      { accion: "edita", valor: "pregunta", etiqueta: "Pregunta abierta", descripcion: "" },
      agregado,
    )
    expect(editado.cambios).toEqual([{ accion: "agrega", valor: "pregunta", destino: null }])
  })

  it("returns the draft as it is when an edit leaves the value unchanged, so nothing is recorded", () => {
    const actual = sinCambios(GANCHO)
    const igual: Operacion = {
      accion: "edita",
      valor: "confesion",
      etiqueta: " Confesión ",
      descripcion: "Algo propio.",
    }
    expect(aplicar("gancho", GANCHO, igual, actual)).toBe(actual)
    const emociones = sinCambios(EMOCION)
    const agobio: Operacion = {
      accion: "edita",
      valor: "agobio",
      etiqueta: "Agobio",
      descripcion: "",
      grupo: "problema",
      activacion: "alta",
    }
    expect(aplicar("emocion", EMOCION, agobio, emociones)).toBe(emociones)
    // Against the draft's value, not the vigente one: the same edit twice records it once and then nothing.
    const renombrar: Operacion = { accion: "edita", valor: "mito", etiqueta: "Mito urbano", descripcion: "" }
    const editada = aplicar("gancho", GANCHO, renombrar)
    expect(aplicar("gancho", GANCHO, renombrar, editada)).toBe(editada)
    // A changed activation is an edit.
    expect(aplicar("emocion", EMOCION, { ...agobio, activacion: "media" }, emociones).cambios).toHaveLength(1)
  })

  it("retires a vigente value and drops a value added in the same draft", () => {
    const retirado = aplicar("gancho", GANCHO, { accion: "retira", valor: "mito" })
    expect(retirado.valores.find((v) => v.valor === "mito")).toEqual({
      valor: "mito",
      etiqueta: "Mito",
      retirado: true,
    })
    expect(retirado.cambios).toEqual([{ accion: "retira", valor: "mito", destino: null }])
    const agregado = aplicar("gancho", GANCHO, { accion: "agrega", etiqueta: "Pregunta", descripcion: "" })
    const sinAgregado = aplicar("gancho", GANCHO, { accion: "retira", valor: "pregunta" }, agregado)
    expect(sinAgregado).toEqual(sinCambios(GANCHO))
  })

  it("refuses to retire a protected value or the target of a fusion", () => {
    expect(rechazo(() => aplicar("emocion", EMOCION, { accion: "retira", valor: "informativa" }))).toBe(
      TEXTOS_DE_LISTAS.protegido,
    )
    const fusion = aplicar("gancho", GANCHO, { accion: "fusiona", valor: "mito", destino: "escena" })
    expect(rechazo(() => aplicar("gancho", GANCHO, { accion: "retira", valor: "escena" }, fusion))).toBe(
      TEXTOS_DE_LISTAS.esDestino,
    )
  })

  it("fuses a vigente value into an active one, retiring it", () => {
    const resultado = aplicar("gancho", GANCHO, { accion: "fusiona", valor: "mito", destino: "escena" })
    expect(resultado.valores.find((v) => v.valor === "mito")?.retirado).toBe(true)
    expect(resultado.cambios).toEqual([{ accion: "fusiona", valor: "mito", destino: "escena" }])
  })

  it("refuses a chain, a retired or fallback target, the value itself and a protected source", () => {
    const fusion = aplicar("gancho", GANCHO, { accion: "fusiona", valor: "mito", destino: "escena" })
    expect(
      rechazo(() => aplicar("gancho", GANCHO, { accion: "fusiona", valor: "escena", destino: "confesion" }, fusion)),
    ).toBe(TEXTOS_DE_LISTAS.cadena)
    expect(rechazo(() => aplicar("gancho", GANCHO, { accion: "fusiona", valor: "escena", destino: "rima" }))).toBe(
      TEXTOS_DE_LISTAS.destinoInvalido,
    )
    expect(rechazo(() => aplicar("emocion", EMOCION, { accion: "fusiona", valor: "agobio", destino: "otra" }))).toBe(
      TEXTOS_DE_LISTAS.destinoInvalido,
    )
    expect(rechazo(() => aplicar("gancho", GANCHO, { accion: "fusiona", valor: "mito", destino: "mito" }))).toBe(
      TEXTOS_DE_LISTAS.destinoInvalido,
    )
    expect(rechazo(() => aplicar("emocion", EMOCION, { accion: "fusiona", valor: "otra", destino: "agobio" }))).toBe(
      TEXTOS_DE_LISTAS.protegido,
    )
  })
})

describe("RECHAZOS_DE_LISTA", () => {
  it("asks her to reload when the draft or the vigente list changed under her edit", () => {
    const recarga = RECHAZOS_DE_LISTA.valores_invalidos
    expect([RECHAZOS_DE_LISTA.borrador_cambiado, RECHAZOS_DE_LISTA.sin_lista_vigente]).toEqual([recarga, recarga])
  })
})
