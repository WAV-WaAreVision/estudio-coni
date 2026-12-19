// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest"

const { esConi, datos } = vi.hoisted(() => ({
  esConi: { valor: false },
  datos: {
    listarTemas: vi.fn(async (..._: unknown[]): Promise<unknown[]> => []),
    listarPilaresDeTemas: vi.fn(async (): Promise<unknown[]> => []),
    leerUltimaRed: vi.fn(async (): Promise<unknown> => null),
    leerTema: vi.fn(async (): Promise<unknown> => null),
    destinoDeTema: vi.fn(async (): Promise<string | null> => null),
    leerPilaresDeTema: vi.fn(
      async (): Promise<unknown> => ({
        linkedin: { principal: null, secundarios: [], capa: null },
        instagram: { principal: null, secundarios: [], capa: null },
      }),
    ),
  },
}))
const borradores = vi.hoisted(() => ({ contarBorradores: vi.fn(async (): Promise<number> => 0) }))
vi.mock("@/lib/datos/borradores", () => borradores)
const fusiones = vi.hoisted(() => ({
  contarPropuestasDeFusion: vi.fn(async (): Promise<number> => 0),
  leerOrigenDeTema: vi.fn(async (): Promise<unknown> => ({ alias: [], subtemaDe: null })),
}))
vi.mock("@/lib/datos/fusiones", () => fusiones)
const angulos = vi.hoisted(() => ({ leerFaltasDeAngulo: vi.fn(async (): Promise<unknown[]> => []) }))
vi.mock("@/lib/datos/angulos", () => angulos)
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u-1", email: "alguien@ejemplo.cl" } } }) },
    rpc: async () => ({ data: esConi.valor, error: null }),
  }),
}))
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND")
  },
  redirect: (ruta: string) => {
    throw new Error(`NEXT_REDIRECT ${ruta}`)
  },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}))
vi.mock("@/lib/datos/biblioteca", () => datos)
const afirmaciones = vi.hoisted(() => ({
  leerInsigniasDeIdeas: vi.fn(async (..._: unknown[]): Promise<Map<string, unknown>> => new Map()),
  leerIdeasDelMaterial: vi.fn(async (..._: unknown[]): Promise<unknown[]> => []),
}))
vi.mock("@/lib/datos/afirmaciones", () => afirmaciones)
const interesDatos = vi.hoisted(() => ({
  leerInteres: vi.fn(async (..._: unknown[]): Promise<Map<string, unknown>> => new Map()),
}))
vi.mock("@/lib/datos/interes", () => interesDatos)
const adivinadas = vi.hoisted(() => ({
  leerAdivinanzas: vi.fn(async (..._: unknown[]): Promise<Map<string, unknown>> => new Map()),
  leerAciertos: vi.fn(
    async (..._: unknown[]): Promise<{ aciertos: number; total: number }> => ({
      aciertos: 0,
      total: 0,
    }),
  ),
  leerCalificadosParaAdivinar: vi.fn(async (..._: unknown[]): Promise<number> => 0),
}))
vi.mock("@/lib/datos/interes-adivinado", () => adivinadas)
const pesosDatos = vi.hoisted(() => ({
  leerPesos: vi.fn(async (..._: unknown[]): Promise<Map<string, unknown>> => new Map()),
}))
vi.mock("@/lib/datos/interes-con-peso", () => pesosDatos)
vi.mock("@/app/(app)/biblioteca/acciones", () => ({
  unirAutoresAccion: vi.fn(),
  ocultarIdeaAccion: vi.fn(),
  cambiarPilaresAccion: vi.fn(),
  calificarTemaAccion: vi.fn(),
  anclarTemaAccion: vi.fn(),
  soltarTemaAccion: vi.fn(),
}))

import type { ReactElement, ReactNode } from "react"
import { AvisoDeIdeas } from "@/app/(app)/biblioteca/aviso-de-ideas"
import { BotonOcultar } from "@/app/(app)/biblioteca/boton-ocultar"
import { ListaDeIdeas } from "@/app/(app)/biblioteca/lista-de-ideas"
import { InteresDelTema } from "@/app/(app)/biblioteca/temas/[id]/interes-del-tema"
import DetalleDeTema from "@/app/(app)/biblioteca/temas/[id]/page"
import { PilaresDelTema } from "@/app/(app)/biblioteca/temas/[id]/pilares-del-tema"
import { AvisosDeInteres } from "@/app/(app)/biblioteca/temas/avisos-de-interes"
import { EnlaceABorradores } from "@/app/(app)/biblioteca/temas/enlace-a-borradores"
import { EnlaceAFusiones } from "@/app/(app)/biblioteca/temas/enlace-a-fusiones"
import { FilaDeTemas } from "@/app/(app)/biblioteca/temas/fila-de-temas"
import { MasFiltrosDeTemas } from "@/app/(app)/biblioteca/temas/mas-filtros-de-temas"
import Temas from "@/app/(app)/biblioteca/temas/page"
import { PanelDeTema } from "@/app/(app)/biblioteca/temas/panel-de-tema"
import { RecordarRed } from "@/app/(app)/biblioteca/temas/recordar-red"
import { TablaDeTemas } from "@/app/(app)/biblioteca/temas/tabla-de-temas"
import { TarjetaDeTema } from "@/app/(app)/biblioteca/temas/tarjeta-de-tema"
import { TrasElAviso } from "@/app/(app)/biblioteca/tras-el-aviso"
import { hrefDeAutor } from "@/lib/dominio/biblioteca/autores"
import { AVISOS } from "@/lib/dominio/biblioteca/borradores"
import { AVISO_TRAS_OCULTAR, AVISO_TRAS_OCULTAR_LA_ULTIMA } from "@/lib/dominio/biblioteca/filtros-de-temas"
import type { IdeaLeida } from "@/lib/dominio/biblioteca/ideas"
import type { Adivinanza } from "@/lib/dominio/interes-adivinado"

type Elemento = ReactElement<Record<string, unknown> & { children?: ReactNode }>

/** The elements of the page's tree, without rendering it (its children are server and client components). */
function elementos(nodo: ReactNode): Elemento[] {
  if (Array.isArray(nodo)) return nodo.flatMap(elementos)
  if (nodo === null || typeof nodo !== "object" || !("props" in nodo)) return []
  const elemento = nodo as Elemento
  return [elemento, ...elementos(elemento.props.children)]
}

const PILAR = "11111111-2222-4333-8444-555555555555"
const OTRO = "99999999-2222-4333-8444-555555555555"
const CARGA = "22222222-2222-4333-8444-555555555555"
const PAUSAS = "33333333-2222-4333-8444-555555555555"
const IDEA = "44444444-2222-4333-8444-555555555555"
const PILARES = [
  { id: PILAR, slug: "bienestar-e-impacto", nombreCorto: "Bienestar e impacto", red: "linkedin", esCapa: false },
  { id: OTRO, slug: "mi-nueva-partida", nombreCorto: "Mi nueva partida", red: "instagram", esCapa: false },
]
const carga = {
  id: CARGA,
  nombre: "Carga mental",
  descripcion: null,
  pilarId: PILAR,
  ideas: 3,
  autores: 2,
  tratado: true,
}
const pausas = {
  id: PAUSAS,
  nombre: "Pausas",
  descripcion: null,
  pilarId: null,
  ideas: 1,
  autores: 1,
  tratado: false,
}
const conParams = (params: Record<string, string>) => ({ searchParams: Promise.resolve(params) })
const textos = (arbol: Elemento[]) =>
  arbol.map((elemento) => elemento.props.children).filter((c) => typeof c === "string")
const ids = (arbol: Elemento[]) =>
  arbol
    .filter((elemento) => elemento.type === TarjetaDeTema)
    .map((tarjeta) => (tarjeta.props.tema as { id: string }).id)

beforeEach(() => vi.clearAllMocks())

describe("the Temas page", () => {
  beforeEach(() => {
    datos.listarPilaresDeTemas.mockResolvedValue(PILARES)
    datos.leerUltimaRed.mockResolvedValue(null)
  })

  it("reads the chosen network's interest, filters by it and counts each level", async () => {
    esConi.valor = true
    // `Once` twice: `vi.clearAllMocks` keeps a persistent value, which would leak into the next tests.
    const alto = { nivel: "alto", creadaEn: "2026-12-16T15:00:00Z" }
    for (const _ of [1, 2]) {
      datos.listarTemas.mockResolvedValueOnce([carga, pausas])
      interesDatos.leerInteres.mockResolvedValueOnce(new Map([[CARGA, { linkedin: alto }]]))
    }

    let arbol = elementos(await Temas(conParams({ red: "linkedin", interes: "sin" })))
    expect(interesDatos.leerInteres).toHaveBeenLastCalledWith(expect.anything(), { red: "linkedin" })
    expect(ids(arbol)).toEqual([PAUSAS])
    expect(arbol.find((e) => e.type === MasFiltrosDeTemas)?.props.conteosDeInteres).toEqual({
      alto: 1,
      medio: 0,
      bajo: 0,
      sin: 1,
      nuevo: 0,
    })

    arbol = elementos(await Temas(conParams({ red: "linkedin", interes: "alto" })))
    // One host for the list's toast: a row the filter drops keeps its «Deshacer».
    expect(arbol[0]?.type).toBe(AvisosDeInteres)
    expect(arbol.filter((e) => e.type === AvisosDeInteres)).toHaveLength(1)
    expect(arbol.find((e) => e.type === TarjetaDeTema)?.props).toMatchObject({
      tema: { id: CARGA },
      red: "linkedin",
      calificacion: alto,
    })
  })

  it("reads the chosen network's guesses once and hands each piece its topic's guess (3b)", async () => {
    esConi.valor = true
    const guess: Adivinanza = {
      nivel: "alto",
      territorioNuevo: false,
      seguridad: 0.8,
      vecinos: ["Duelo"],
      motivo: "adivinado",
    }
    const mapa = new Map([[PAUSAS, { linkedin: guess }]])
    datos.listarTemas.mockResolvedValueOnce([carga, pausas])
    adivinadas.leerAdivinanzas.mockResolvedValueOnce(mapa)
    const arbol = elementos(await Temas(conParams({ red: "linkedin", t: PAUSAS })))
    expect(adivinadas.leerAdivinanzas).toHaveBeenCalledTimes(1)
    expect(adivinadas.leerAdivinanzas).toHaveBeenCalledWith(expect.anything(), { red: "linkedin" })
    expect(adivinadas.leerAciertos).toHaveBeenCalledWith(expect.anything(), "linkedin", expect.any(Number))
    const tarjetas = arbol.filter((e) => e.type === TarjetaDeTema)
    expect(tarjetas.map((t) => t.props.adivinanza)).toEqual([null, guess])
    expect(arbol.find((e) => e.type === TablaDeTemas)?.props.adivinanzas).toEqual(new Map([[PAUSAS, guess]]))
    expect(arbol.find((e) => e.type === PanelDeTema)?.props.adivinanza).toEqual(guess)
  })

  it("hands the chosen network's weights and anchor count to the cards, the table and the panel (3c)", async () => {
    esConi.valor = true
    const anclado = {
      nivel: "alto",
      peso: 1,
      valor: 1,
      anclado: true,
      renovadoEn: "2026-08-01T00:00:00Z",
      seApaga: false,
    }
    datos.listarTemas.mockResolvedValueOnce([carga, pausas])
    pesosDatos.leerPesos.mockResolvedValueOnce(new Map([[CARGA, { linkedin: anclado }]]))
    const arbol = elementos(await Temas(conParams({ red: "linkedin", t: CARGA })))
    expect(pesosDatos.leerPesos).toHaveBeenCalledWith(expect.anything(), { red: "linkedin" })
    expect(arbol.filter((e) => e.type === TarjetaDeTema).map((t) => t.props.peso)).toEqual([anclado, null])
    expect(arbol.find((e) => e.type === TablaDeTemas)?.props.pesos).toEqual(new Map([[CARGA, anclado]]))
    expect(arbol.find((e) => e.type === PanelDeTema)?.props).toMatchObject({ peso: anclado, anclasEnRed: 1 })
  })

  it("filters and counts «Territorio nuevo» from the chosen network's guesses (3b)", async () => {
    esConi.valor = true
    const nuevo: Adivinanza = {
      nivel: null,
      territorioNuevo: true,
      seguridad: null,
      vecinos: [],
      motivo: "territorio_nuevo",
    }
    // `Once` twice: one per render below.
    for (const _ of [1, 2]) {
      datos.listarTemas.mockResolvedValueOnce([carga, pausas])
      adivinadas.leerAdivinanzas.mockResolvedValueOnce(new Map([[PAUSAS, { linkedin: nuevo }]]))
    }
    let arbol = elementos(await Temas(conParams({ red: "linkedin", interes: "nuevo" })))
    expect(ids(arbol)).toEqual([PAUSAS])
    expect(arbol.find((e) => e.type === MasFiltrosDeTemas)?.props.conteosDeInteres).toMatchObject({ nuevo: 1, sin: 2 })
    arbol = elementos(await Temas(conParams({ red: "linkedin" })))
    expect(ids(arbol)).toEqual([CARGA, PAUSAS])
  })

  it("says how many topics the guess learns from while under 10, and the month's hits from 5 (3b)", async () => {
    esConi.valor = true
    adivinadas.leerAciertos.mockResolvedValueOnce({ aciertos: 4, total: 5 })
    // Twelve current ratings, of which the database's base (her own, live, not inherited) has seven.
    const doce = new Map(
      Array.from({ length: 12 }, (_, i) => [
        `t-${i}`,
        { linkedin: { nivel: "medio", creadaEn: "2026-12-16T15:00:00Z" } },
      ]),
    )
    interesDatos.leerInteres.mockResolvedValueOnce(doce)
    adivinadas.leerCalificadosParaAdivinar.mockResolvedValueOnce(7)
    let arbol = elementos(await Temas(conParams({ red: "linkedin" })))
    expect(adivinadas.leerCalificadosParaAdivinar).toHaveBeenCalledWith(expect.anything(), "linkedin")
    expect(textos(arbol)).toContain("Califica unos 10 temas de LinkedIn y empiezo a adivinar (llevas 7).")
    expect(textos(arbol)).toContain("Este mes acerté 4 de 5 en LinkedIn")

    adivinadas.leerAciertos.mockResolvedValueOnce({ aciertos: 3, total: 4 })
    adivinadas.leerCalificadosParaAdivinar.mockResolvedValueOnce(10)
    arbol = elementos(await Temas(conParams({ red: "linkedin" })))
    expect(textos(arbol).some((t) => t.startsWith("Califica unos 10"))).toBe(false)
    expect(textos(arbol).some((t) => t.startsWith("Este mes acerté"))).toBe(false)
  })

  it("shows the list without guesses or hits when they cannot be read, logging why (3b)", async () => {
    esConi.valor = true
    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined)
    datos.listarTemas.mockResolvedValueOnce([carga, pausas])
    adivinadas.leerAdivinanzas.mockRejectedValueOnce(new Error("caída"))
    adivinadas.leerAciertos.mockRejectedValueOnce(new Error("caída"))
    adivinadas.leerCalificadosParaAdivinar.mockRejectedValueOnce(new Error("caída"))
    pesosDatos.leerPesos.mockRejectedValueOnce(new Error("caída"))
    const arbol = elementos(await Temas(conParams({ red: "linkedin" })))
    expect(ids(arbol)).toEqual([CARGA, PAUSAS])
    expect(arbol.filter((e) => e.type === TarjetaDeTema).map((t) => t.props.adivinanza)).toEqual([null, null])
    expect(arbol.filter((e) => e.type === TarjetaDeTema).map((t) => t.props.peso)).toEqual([null, null])
    expect(textos(arbol).some((t) => t.startsWith("Califica unos 10"))).toBe(false)
    expect(consola).toHaveBeenCalledTimes(4)
    consola.mockRestore()
  })

  it("refuses a session that is not Coni's on its own, before reading anything", async () => {
    esConi.valor = false
    await expect(Temas(conParams({}))).rejects.toThrow("NEXT_NOT_FOUND")
    expect(datos.listarTemas).not.toHaveBeenCalled()
    expect(datos.listarPilaresDeTemas).not.toHaveBeenCalled()
    expect(datos.leerUltimaRed).not.toHaveBeenCalled()
    expect(borradores.contarBorradores).not.toHaveBeenCalled()
  })

  it("opens on the stored network, LinkedIn when none, and hands RecordarRed the shown and the stored one", async () => {
    esConi.valor = true
    let arbol = elementos(await Temas(conParams({})))
    expect(datos.listarTemas).toHaveBeenLastCalledWith(expect.anything(), { red: "linkedin", pilar: undefined })
    expect(arbol.find((elemento) => elemento.type === RecordarRed)?.props).toEqual({ red: "linkedin", recordada: null })

    datos.leerUltimaRed.mockResolvedValue("instagram")
    arbol = elementos(await Temas(conParams({})))
    expect(datos.listarTemas).toHaveBeenLastCalledWith(expect.anything(), { red: "instagram", pilar: undefined })
    expect(arbol.find((elemento) => elemento.type === RecordarRed)?.props).toEqual({
      red: "instagram",
      recordada: "instagram",
    })

    arbol = elementos(await Temas(conParams({ red: "linkedin" })))
    expect(arbol.find((elemento) => elemento.type === RecordarRed)?.props).toEqual({
      red: "linkedin",
      recordada: "instagram",
    })
  })

  it("narrows by a pillar of the chosen network, ignores one of the other, and gives 15a's ?pilar= its network", async () => {
    esConi.valor = true
    await Temas(conParams({ red: "linkedin", pilar: PILAR }))
    expect(datos.listarTemas).toHaveBeenLastCalledWith(expect.anything(), { red: "linkedin", pilar: PILAR })
    await Temas(conParams({ red: "linkedin", pilar: OTRO }))
    expect(datos.listarTemas).toHaveBeenLastCalledWith(expect.anything(), { red: "linkedin", pilar: undefined })
    await Temas(conParams({ pilar: OTRO }))
    expect(datos.listarTemas).toHaveBeenLastCalledWith(expect.anything(), { red: "instagram", pilar: OTRO })
  })

  it("shows the topics of the switches on, counting every switch over the network and pillar's topics", async () => {
    esConi.valor = true
    datos.listarTemas.mockResolvedValueOnce([carga, pausas])
    const arbol = elementos(await Temas(conParams({ red: "linkedin", "sin-tratar": "1" })))
    expect(arbol.find((elemento) => elemento.type === AvisoDeIdeas)?.props.texto).toBeNull()
    expect(ids(arbol)).toEqual([PAUSAS])
    expect(arbol.find((elemento) => elemento.type === FilaDeTemas)?.props).toMatchObject({
      filtros: { red: "linkedin", sinTratar: true },
      pilares: PILARES,
      sinTratar: 1,
    })
    expect(arbol.find((elemento) => elemento.type === MasFiltrosDeTemas)?.props.conteos).toEqual({
      sinTratar: 1,
      tratados: 1,
      unAutor: 1,
    })
  })

  it("enters and leaves combining keeping the filters on", async () => {
    esConi.valor = true
    const enlace = (arbol: Elemento[], texto: string) =>
      arbol.find((elemento) => elemento.props.children === texto)?.props.href
    datos.listarTemas.mockResolvedValueOnce([carga, pausas])
    expect(enlace(elementos(await Temas(conParams({ red: "instagram", "sin-tratar": "1" }))), "Combinar")).toBe(
      "/biblioteca/temas?red=instagram&sin-tratar=1&combinar=1",
    )
    datos.listarTemas.mockResolvedValueOnce([carga, pausas])
    const arbol = elementos(await Temas(conParams({ red: "instagram", "sin-tratar": "1", combinar: "1" })))
    expect(enlace(arbol, "Salir de combinar")).toBe("/biblioteca/temas?red=instagram&sin-tratar=1")
    expect(arbol.find((elemento) => elemento.type === FilaDeTemas)?.props.filtros).toEqual({
      red: "instagram",
      sinTratar: true,
      combinar: true,
    })
  })

  it("reads batch 3's ?cobertura= as its switch", async () => {
    esConi.valor = true
    datos.listarTemas.mockResolvedValueOnce([carga, pausas])
    expect(ids(elementos(await Temas(conParams({ cobertura: "tratados" }))))).toEqual([CARGA])
  })

  it("says why the list is empty, with filters and without", async () => {
    esConi.valor = true
    datos.listarTemas.mockResolvedValueOnce([pausas])
    expect(textos(elementos(await Temas(conParams({ tratados: "1" }))))).toContain(
      "Ningún tema coincide con esos filtros.",
    )
    datos.listarTemas.mockResolvedValueOnce([])
    expect(textos(elementos(await Temas(conParams({ red: "instagram" }))))).toContain(
      "Los temas aparecen solos cuando varias ideas sacadas hablan de lo mismo. Sube más material de distintos autores.",
    )
  })

  it("says the note after hiding a topic's last idea, and opens the chosen topic in the side panel", async () => {
    esConi.valor = true
    datos.listarTemas.mockResolvedValueOnce([carga])
    const arbol = elementos(await Temas(conParams({ oculta: IDEA, t: CARGA })))
    expect(arbol.find((elemento) => elemento.type === AvisoDeIdeas)?.props.texto).toBe(AVISO_TRAS_OCULTAR_LA_ULTIMA)
    // A new page: the focus the button gave the old note is gone, so the note takes it on arrival.
    expect(arbol.find((elemento) => elemento.type === TrasElAviso)?.props).toEqual({ parametro: "oculta" })
    expect(arbol.find((elemento) => elemento.type === PanelDeTema)?.props.tema).toEqual(carga)
  })

  it("has nothing to do after the note when there is none", async () => {
    esConi.valor = true
    datos.listarTemas.mockResolvedValueOnce([carga])
    expect(elementos(await Temas(conParams({}))).some((elemento) => elemento.type === TrasElAviso)).toBe(false)
  })

  it("says hiding's note over a draft's, and takes both out of the address", async () => {
    esConi.valor = true
    const arbol = elementos(await Temas(conParams({ oculta: IDEA, aviso: "borrador-guardado" })))
    expect(arbol.find((elemento) => elemento.type === AvisoDeIdeas)?.props.texto).toBe(AVISO_TRAS_OCULTAR_LA_ULTIMA)
    expect(arbol.filter((elemento) => elemento.type === TrasElAviso).map((e) => e.props)).toEqual([
      { parametro: "oculta" },
      { parametro: "aviso" },
    ])
  })

  it("shows «Borradores · N» after the row and says the note a draft's form left, once", async () => {
    esConi.valor = true
    borradores.contarBorradores.mockResolvedValueOnce(2)
    let arbol = elementos(await Temas(conParams({ red: "linkedin", aviso: "borrador-guardado" })))
    expect(arbol.find((elemento) => elemento.type === EnlaceABorradores)?.props).toEqual({ cantidad: 2 })
    expect(arbol.find((elemento) => elemento.type === AvisoDeIdeas)?.props.texto).toBe(AVISOS["borrador-guardado"])
    expect(arbol.find((elemento) => elemento.type === TrasElAviso)?.props).toEqual({ parametro: "aviso" })

    // A note it does not know says nothing, and still leaves the address.
    arbol = elementos(await Temas(conParams({ aviso: "otra-cosa" })))
    expect(arbol.find((elemento) => elemento.type === AvisoDeIdeas)?.props.texto).toBeNull()
    expect(arbol.filter((elemento) => elemento.type === TrasElAviso).map((e) => e.props)).toEqual([
      { parametro: "aviso" },
    ])
    expect(arbol.find((elemento) => elemento.type === EnlaceABorradores)?.props).toEqual({ cantidad: 0 })
    expect(arbol.find((elemento) => elemento.type === EnlaceAFusiones)?.props).toEqual({ cantidad: 0 })
  })

  it("links to Fusiones with the count while proposals wait, and hides the link otherwise", async () => {
    esConi.valor = true
    fusiones.contarPropuestasDeFusion.mockResolvedValueOnce(2)
    const arbol = elementos(await Temas(conParams({})))
    expect(arbol.find((e) => e.type === EnlaceAFusiones)?.props).toEqual({ cantidad: 2 })
    expect(EnlaceAFusiones({ cantidad: 0 })).toBeNull()
    const enlace = elementos(EnlaceAFusiones({ cantidad: 2 })).find((e) => e.props.href !== undefined)
    expect(enlace?.props.href).toBe("/biblioteca/temas/fusiones")
    expect(enlace?.props.children).toBe("Fusiones · 2")
  })
})

const UNA = { id: "i-1", texto: "Una", tipo: "dato", evidencia: "estudio" }
const DOS = { id: "i-2", texto: "Dos", tipo: "dato", evidencia: "estudio" }
const leido = (ideas: IdeaLeida[]) => ({
  tema: { id: CARGA, nombre: "Carga mental", descripcion: "El peso de lo que nadie ve." },
  ideas: ideas.length,
  autores: [{ autor: { id: "a-1", nombre: "Daniela Ruiz", credencial: null }, ideas }],
})
const abrir = (id: string, params: Record<string, string> = {}) =>
  DetalleDeTema({ params: Promise.resolve({ id }), searchParams: Promise.resolve(params) })

describe("a topic's page", () => {
  it("shows «Tu interés» with the topic's ratings, read for that topic only", async () => {
    esConi.valor = true
    datos.destinoDeTema.mockResolvedValue(CARGA)
    datos.leerTema.mockResolvedValueOnce(leido([UNA]))
    const linkedin = { nivel: "alto", creadaEn: "2026-12-16T15:00:00Z" }
    interesDatos.leerInteres.mockResolvedValueOnce(new Map([[CARGA, { linkedin }]]))
    const arbol = elementos(await abrir(CARGA))
    expect(interesDatos.leerInteres).toHaveBeenCalledWith(expect.anything(), { tema: CARGA })
    expect(arbol.find((e) => e.type === InteresDelTema)?.props).toEqual({
      temaId: CARGA,
      interes: { linkedin },
      adivinanzas: {},
      pesos: {},
      anclas: { instagram: 0, linkedin: 0 },
      ahora: expect.any(Number),
    })
  })

  it("hands «Tu interés» the topic's weights and each network's anchors, read for every topic (3c)", async () => {
    esConi.valor = true
    datos.destinoDeTema.mockResolvedValue(CARGA)
    datos.leerTema.mockResolvedValueOnce(leido([UNA]))
    const peso = (anclado: boolean) => ({
      nivel: "alto",
      peso: 1,
      valor: 1,
      anclado,
      renovadoEn: "2026-08-01T00:00:00Z",
      seApaga: false,
    })
    pesosDatos.leerPesos.mockResolvedValueOnce(
      new Map([
        [CARGA, { linkedin: peso(false) }],
        [PAUSAS, { linkedin: peso(true), instagram: peso(true) }],
      ]),
    )
    const arbol = elementos(await abrir(CARGA))
    expect(pesosDatos.leerPesos).toHaveBeenCalledWith(expect.anything())
    expect(arbol.find((e) => e.type === InteresDelTema)?.props).toMatchObject({
      pesos: { linkedin: peso(false) },
      anclas: { instagram: 1, linkedin: 1 },
    })
  })

  it("still shows «Tu interés» without anchors or fading, logged, when the weights cannot be read (3c)", async () => {
    esConi.valor = true
    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined)
    datos.destinoDeTema.mockResolvedValue(CARGA)
    datos.leerTema.mockResolvedValueOnce(leido([UNA]))
    pesosDatos.leerPesos.mockRejectedValueOnce(new Error("caída"))
    const arbol = elementos(await abrir(CARGA))
    expect(arbol.find((e) => e.type === InteresDelTema)?.props).toMatchObject({
      pesos: {},
      anclas: { instagram: 0, linkedin: 0 },
    })
    expect(consola).toHaveBeenCalledWith("No pude leer el peso del interés del tema", expect.any(Error))
    consola.mockRestore()
  })

  it("hands «Tu interés» the topic's guesses, read for that topic only (3b)", async () => {
    esConi.valor = true
    datos.destinoDeTema.mockResolvedValue(CARGA)
    datos.leerTema.mockResolvedValueOnce(leido([UNA]))
    const instagram: Adivinanza = {
      nivel: "bajo",
      territorioNuevo: false,
      seguridad: 0.6,
      vecinos: ["Duelo"],
      motivo: "adivinado",
    }
    adivinadas.leerAdivinanzas.mockResolvedValueOnce(new Map([[CARGA, { instagram }]]))
    const arbol = elementos(await abrir(CARGA))
    expect(adivinadas.leerAdivinanzas).toHaveBeenCalledWith(expect.anything(), { tema: CARGA })
    expect(arbol.find((e) => e.type === InteresDelTema)?.props.adivinanzas).toEqual({ instagram })
  })

  it("shows «Tu interés» without guesses when they cannot be read (3b)", async () => {
    esConi.valor = true
    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined)
    datos.destinoDeTema.mockResolvedValue(CARGA)
    datos.leerTema.mockResolvedValueOnce(leido([UNA]))
    adivinadas.leerAdivinanzas.mockRejectedValueOnce(new Error("caída"))
    const arbol = elementos(await abrir(CARGA))
    expect(arbol.find((e) => e.type === InteresDelTema)?.props.adivinanzas).toEqual({})
    expect(consola).toHaveBeenCalled()
    consola.mockRestore()
  })

  it("says the topic's other names and the topic it is part of, linking to it", async () => {
    esConi.valor = true
    datos.destinoDeTema.mockResolvedValue(CARGA)
    datos.leerTema.mockResolvedValueOnce(leido([UNA]))
    fusiones.leerOrigenDeTema.mockResolvedValueOnce({
      alias: ["Peso invisible", "Carga"],
      subtemaDe: { id: PAUSAS, nombre: "Descanso" },
    })
    const arbol = elementos(await abrir(CARGA))
    expect(textos(arbol)).toContain("También se llamó: Peso invisible, Carga.")
    const enlace = arbol.find((e) => e.props.href === `/biblioteca/temas/${PAUSAS}`)
    expect(enlace?.props.children).toBe("Subtema de «Descanso»")
  })

  it("says neither line when the topic has no other name and no parent", async () => {
    esConi.valor = true
    datos.destinoDeTema.mockResolvedValue(CARGA)
    datos.leerTema.mockResolvedValueOnce(leido([UNA]))
    const arbol = elementos(await abrir(CARGA))
    expect(textos(arbol).some((t) => t.startsWith("También se llamó"))).toBe(false)
    expect(arbol.some((e) => typeof e.props.children === "string" && e.props.children.startsWith("Subtema de"))).toBe(
      false,
    )
  })

  it("refuses what is not an id before reading", async () => {
    esConi.valor = true
    await expect(abrir("no-es-un-id")).rejects.toThrow("NEXT_NOT_FOUND")
    expect(datos.destinoDeTema).not.toHaveBeenCalled()
  })

  it("sends a merged topic's address to the one that stayed", async () => {
    esConi.valor = true
    datos.destinoDeTema.mockResolvedValueOnce(CARGA)
    await expect(abrir(PAUSAS)).rejects.toThrow(`NEXT_REDIRECT /biblioteca/temas/${CARGA}`)
    expect(datos.leerTema).not.toHaveBeenCalled()
  })

  it("is not found for a missing topic, a loop, or one gone meanwhile", async () => {
    esConi.valor = true
    datos.destinoDeTema.mockResolvedValueOnce(null)
    await expect(abrir(CARGA)).rejects.toThrow("NEXT_NOT_FOUND")
    datos.destinoDeTema.mockResolvedValueOnce(CARGA)
    datos.leerTema.mockResolvedValueOnce(null)
    await expect(abrir(CARGA)).rejects.toThrow("NEXT_NOT_FOUND")
  })

  it("after hiding, lands on the list with its note when the topic is gone meanwhile instead of not found", async () => {
    esConi.valor = true
    datos.destinoDeTema.mockResolvedValueOnce(null)
    await expect(abrir(CARGA, { oculta: PAUSAS })).rejects.toThrow(`NEXT_REDIRECT /biblioteca/temas?oculta=${PAUSAS}`)
    datos.destinoDeTema.mockResolvedValueOnce(null)
    await expect(abrir(CARGA, { oculta: "no-es-un-id" })).rejects.toThrow("NEXT_NOT_FOUND")
  })

  it("groups its ideas by author, each title linking to the author with a full-size target", async () => {
    esConi.valor = true
    datos.destinoDeTema.mockResolvedValue(CARGA)
    datos.leerTema.mockResolvedValueOnce(leido([UNA]))
    const titulo = elementos(await abrir(CARGA)).find((elemento) => elemento.type === "h2")
    const enlace = elementos(titulo).find((elemento) => elemento.props.href !== undefined)
    expect(enlace?.props.href).toBe(hrefDeAutor("a-1"))
    expect(enlace?.props.children).toBe("Daniela Ruiz")
    expect(enlace?.props.className).toContain("min-h-objetivo")
  })

  it("gives each idea Ocultar, going to the topic while it keeps ideas and to the list after the last (D6)", async () => {
    esConi.valor = true
    datos.destinoDeTema.mockResolvedValue(CARGA)
    datos.leerTema.mockResolvedValueOnce(leido([UNA, DOS]))
    const lista = elementos(await abrir(CARGA)).find((elemento) => elemento.type === ListaDeIdeas)
    expect(lista?.props.etiqueta).toBe("Ideas de Daniela Ruiz")
    const boton = (lista?.props.accion as (idea: IdeaLeida) => Elemento)(UNA)
    expect(boton.type).toBe(BotonOcultar)
    expect(boton.props).toEqual({ ideaId: "i-1", oculta: false, despues: `/biblioteca/temas/${CARGA}?oculta=i-1` })

    datos.leerTema.mockResolvedValueOnce(leido([UNA]))
    const sola = elementos(await abrir(CARGA)).find((elemento) => elemento.type === ListaDeIdeas)
    expect((sola?.props.accion as (idea: IdeaLeida) => Elemento)(UNA).props.despues).toBe(
      "/biblioteca/temas?oculta=i-1",
    )
  })

  it("shows the topic's pillars per network with the pillars it can take", async () => {
    esConi.valor = true
    const pilares = {
      linkedin: {
        principal: { slug: "bienestar-e-impacto", nombre: "Bienestar e impacto", nombreCorto: "Bienestar e impacto" },
        secundarios: [],
        capa: null,
      },
      instagram: { principal: null, secundarios: [], capa: null },
    }
    const opcion = {
      id: PILAR,
      slug: "bienestar-e-impacto",
      nombreCorto: "Bienestar e impacto",
      red: "linkedin",
      esCapa: false,
    }
    datos.destinoDeTema.mockResolvedValue(CARGA)
    datos.leerTema.mockResolvedValueOnce(leido([UNA]))
    datos.leerPilaresDeTema.mockResolvedValueOnce(pilares)
    datos.listarPilaresDeTemas.mockResolvedValueOnce([opcion])
    const seccion = elementos(await abrir(CARGA)).find((elemento) => elemento.type === PilaresDelTema)
    expect(seccion?.props).toMatchObject({ temaId: CARGA, pilares, opciones: [opcion] })
    expect(datos.leerPilaresDeTema).toHaveBeenCalledWith(expect.anything(), CARGA)
  })

  it("says the quiet note after hiding", async () => {
    esConi.valor = true
    datos.destinoDeTema.mockResolvedValue(CARGA)
    datos.leerTema.mockResolvedValueOnce(leido([UNA]))
    expect(elementos(await abrir(CARGA)).find((elemento) => elemento.type === AvisoDeIdeas)?.props.texto).toBeNull()
    datos.leerTema.mockResolvedValueOnce(leido([UNA]))
    expect(elementos(await abrir(CARGA)).some((elemento) => elemento.type === TrasElAviso)).toBe(false)
    datos.leerTema.mockResolvedValueOnce(leido([UNA]))
    const arbol = elementos(await abrir(CARGA, { oculta: IDEA }))
    expect(arbol.find((elemento) => elemento.type === AvisoDeIdeas)?.props.texto).toBe(AVISO_TRAS_OCULTAR)
    expect(arbol.find((elemento) => elemento.type === TrasElAviso)?.props).toEqual({ parametro: "oculta" })
  })

  it("gives its ideas their badges and itself as the way back (6c-1)", async () => {
    esConi.valor = true
    datos.destinoDeTema.mockResolvedValue(CARGA)
    datos.leerTema.mockResolvedValueOnce(leido([UNA, DOS]))
    const insignias = new Map([["i-1", { tipo: "Dato", evidencia: "Estudio", emociones: [] }]])
    afirmaciones.leerInsigniasDeIdeas.mockResolvedValueOnce(insignias)
    const arbol = elementos(await abrir(CARGA))
    expect(afirmaciones.leerInsigniasDeIdeas).toHaveBeenCalledWith(expect.anything(), [UNA, DOS])
    expect(arbol.find((elemento) => elemento.type === ListaDeIdeas)?.props).toMatchObject({
      insignias,
      desde: `/biblioteca/temas/${CARGA}`,
    })
  })
})

describe("Temas y los ángulos", () => {
  beforeEach(() => {
    esConi.valor = true
    datos.leerUltimaRed.mockResolvedValue(null)
  })

  it("passes the row the angles that fall short, by pillar", async () => {
    datos.listarPilaresDeTemas.mockResolvedValueOnce(PILARES)
    angulos.leerFaltasDeAngulo.mockResolvedValueOnce([
      {
        tipo: "proporcion",
        pilarId: PILAR,
        pilar: "Bienestar e impacto",
        anguloId: "a",
        angulo: "Cómo se mide",
        delAngulo: 0,
        minimo: 2,
      },
    ])
    const pagina = await Temas({ searchParams: Promise.resolve({ red: "linkedin" }) })
    const fila = elementos(pagina).find((elemento) => elemento.type === FilaDeTemas)
    expect(fila?.props.faltas).toEqual({ [PILAR]: ["Cómo se mide"] })
  })
})
