// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest"

// The page gates itself: a layout does not run again on client navigation and renders in parallel with its pages.
const { esConi, datos, leerAvisoAFederico } = vi.hoisted(() => ({
  leerAvisoAFederico: vi.fn(async (): Promise<{ avisado: boolean } | null> => null),
  esConi: { valor: false },
  datos: {
    leerMaterialConFicha: vi.fn(async (): Promise<unknown> => null),
    leerMapaDelMaterial: vi.fn(async () => ({ total: 0, temas: [], sinTema: 0, tipos: {}, evidencia: {} })),
    listarAutores: vi.fn(async () => []),
    listarFuentes: vi.fn(async () => [{ id: "f-1", nombre: "Simposio", anio: 2025, organizador: null, enlace: null }]),
  },
}))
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
vi.mock("@/lib/datos/aviso-a-federico", () => ({ leerAvisoAFederico }))
vi.mock("@/app/(app)/acciones-avisar", () => ({ avisarAFedericoAccion: vi.fn() }))
// No provider paused: the pages read the open pauses through the same session.
vi.mock("@/lib/datos/pausas", () => ({ leerPausasAbiertas: async () => [] }))
vi.mock("@/app/(app)/biblioteca/acciones", () => ({
  reintentarMaterialAccion: vi.fn(),
  reprocesarMaterialAccion: vi.fn(),
  leerPantallaAccion: vi.fn(),
  editarMaterialAccion: vi.fn(),
  editarFichaAccion: vi.fn(),
  crearAutorAccion: vi.fn(),
  borrarMaterialAccion: vi.fn(),
  asignarFuenteAccion: vi.fn(),
  editarFuenteAccion: vi.fn(),
  confirmarVozAccion: vi.fn(),
  crearFuenteAccion: vi.fn(),
}))

import { BotonBorrar } from "@/app/(app)/biblioteca/boton-borrar"
import { BotonReintentar } from "@/app/(app)/biblioteca/boton-reintentar"
import { BotonLeerPantalla, preguntaLeerPantalla } from "@/app/(app)/biblioteca/materiales/[id]/boton-leer-pantalla"
import { EditarAutorYRol } from "@/app/(app)/biblioteca/materiales/[id]/editar-autor-y-rol"
import { EventoDelMaterial } from "@/app/(app)/biblioteca/materiales/[id]/evento-del-material"
import { MapaDelMaterial } from "@/app/(app)/biblioteca/materiales/[id]/mapa-del-material"
import DetalleDeMaterial from "@/app/(app)/biblioteca/materiales/[id]/page"
import { VocesDelMaterial } from "@/app/(app)/biblioteca/materiales/[id]/voces-del-material"
import { AvisarAFederico } from "@/components/avisar-a-federico"
import { RefrescoAutomatico } from "@/components/refresco-automatico"
import { TEXTO_FICHA_ILEGIBLE } from "@/lib/dominio/avisar-a-federico"
import { REFRESCO_DE_LA_BIBLIOTECA_MS } from "@/lib/dominio/biblioteca/estado"
import { estimarLectura } from "@/lib/ingesta/estimar-lectura"

const ID = "11111111-2222-4333-8444-555555555555"
const conId = (id: string) => ({ params: Promise.resolve({ id }) })

const MATERIAL = {
  id: ID,
  titulo: "Carga mental en pareja",
  autor_id: "22222222-2222-4333-8444-555555555555",
  autor: "Daniela Ruiz",
  credencial: null,
  rol: "referente",
  tipo: "documento",
  estado: "listo",
  motivo_fallo: null,
  costo_estimado_usd: null,
  creado_en: "2026-11-01T12:00:00Z",
  idioma_original: "es",
  origen_url: null,
  origen_del_audio: null,
}

/** Every element of a rendered tree, depth first, as plain objects with their props. */
function elementos(nodo: unknown): { type: unknown; props: Record<string, unknown> }[] {
  if (Array.isArray(nodo)) return nodo.flatMap(elementos)
  if (typeof nodo !== "object" || nodo === null || !("props" in nodo)) return []
  const elemento = nodo as { type: unknown; props: Record<string, unknown> }
  return [elemento, ...elementos(elemento.props.children)]
}

beforeEach(() => vi.clearAllMocks())

describe("the material detail page", () => {
  it("refuses a session that is not Coni's on its own, before reading anything", async () => {
    esConi.valor = false
    await expect(DetalleDeMaterial(conId(ID))).rejects.toThrow("NEXT_NOT_FOUND")
    expect(datos.leerMaterialConFicha).not.toHaveBeenCalled()
    expect(datos.listarAutores).not.toHaveBeenCalled()
  })

  it("answers not found for an id that is not a material's", async () => {
    esConi.valor = true
    await expect(DetalleDeMaterial(conId("no-es-un-id"))).rejects.toThrow("NEXT_NOT_FOUND")
    expect(datos.leerMaterialConFicha).not.toHaveBeenCalled()
    await expect(DetalleDeMaterial(conId(ID))).rejects.toThrow("NEXT_NOT_FOUND")
    expect(datos.leerMaterialConFicha).toHaveBeenCalledWith(expect.anything(), ID)
  })

  it("links the original text with a plain anchor to its route, and goes back to Materiales", async () => {
    esConi.valor = true
    datos.leerMaterialConFicha.mockResolvedValueOnce({ material: MATERIAL, ficha: null })
    const arbol = elementos(await DetalleDeMaterial(conId(ID)))
    const descarga = arbol.find((elemento) => elemento.props.href === `/biblioteca/materiales/${ID}/texto`)
    expect(descarga?.type).toBe("a")
    expect(descarga?.props.children).toBe("Descargar texto original")
    const volver = arbol.find((elemento) => elemento.props.href === "/biblioteca")
    expect(volver?.props.children).toBe("Materiales")
    expect(datos.leerMapaDelMaterial).toHaveBeenCalledWith(expect.anything(), ID)
  })

  it("lists the minutes Gemini did not transcribe, and nothing when it missed none (5c)", async () => {
    esConi.valor = true
    datos.leerMaterialConFicha.mockResolvedValueOnce({
      material: { ...MATERIAL, minutos_faltantes: [{ desde: 2490, hasta: 2690 }] },
      ficha: null,
    })
    const conHueco = textos(elementos(await DetalleDeMaterial(conId(ID))))
    expect(conHueco).toContain("Faltan 3:20 min sin transcripción (41:30 a 44:50); puede ser silencio o música.")
    datos.leerMaterialConFicha.mockResolvedValueOnce({
      material: { ...MATERIAL, minutos_faltantes: null },
      ficha: null,
    })
    const sinHueco = textos(elementos(await DetalleDeMaterial(conId(ID))))
    expect(sinHueco.some((texto) => texto.includes("sin transcripción"))).toBe(false)
  })

  it("offers to read the screen only for a finished video that was only heard (8a-1)", async () => {
    const ofrece = async (cambios: Record<string, unknown>) => {
      esConi.valor = true
      datos.leerMaterialConFicha.mockResolvedValueOnce({
        material: { ...MATERIAL, tipo: "video", leer_pantalla: false, ...cambios },
        ficha: null,
      })
      return elementos(await DetalleDeMaterial(conId(ID))).some(({ type }) => type === BotonLeerPantalla)
    }
    expect(await ofrece({})).toBe(true)
    expect(await ofrece({ leer_pantalla: true })).toBe(false)
    expect(await ofrece({ estado: "procesando" })).toBe(false)
    expect(await ofrece({ tipo: "audio" })).toBe(false)
    // Its card is kept when it runs again: she would pay for a screen that changes nothing she sees.
    expect(await ofrece({ rol: "estrategia" })).toBe(false)
  })

  it("gives the button the most the screen can cost, on top of the ideas of this material", async () => {
    const hasta = async (costo_estimado_usd: number | null) => {
      esConi.valor = true
      datos.leerMaterialConFicha.mockResolvedValueOnce({
        material: { ...MATERIAL, tipo: "video", leer_pantalla: false, costo_estimado_usd },
        ficha: null,
      })
      const boton = elementos(await DetalleDeMaterial(conId(ID))).find(({ type }) => type === BotonLeerPantalla)
      return boton?.props as { hastaUsd: number; conSusIdeas: boolean }
    }
    const sin = await hasta(null)
    const con = await hasta(0.4)
    expect(sin).toMatchObject({ conSusIdeas: false })
    expect(sin.hastaUsd).toBeGreaterThan(10 * estimarLectura(20))
    expect(con).toMatchObject({ conSusIdeas: true })
    expect(con.hastaUsd).toBeCloseTo(sin.hastaUsd + 0.4)
  })

  it("says before reading the screen what is paid, what is lost and what happens if it cannot be read (8a-1)", () => {
    const pregunta = preguntaLeerPantalla(2.841, true)
    expect(pregunta).toMatch(/^Puede costar hasta US\$ 2,85/)
    expect(pregunta).toMatch(/Pagas esa lectura y las ideas nuevas, no la transcripción/)
    expect(pregunta).toMatch(/se pierde lo que corregiste en sus etiquetas/)
    expect(pregunta).toMatch(/Si no puedo leerla, el material queda con las ideas de lo que se dice/)
    // An old material without its estimate: the figure must not read as the whole.
    expect(preguntaLeerPantalla(2.841, false)).toMatch(/^Puede costar hasta US\$ 2,85, más lo que costaron sus ideas/)
  })

  const CAMBIASTE = "Cambiaste quién es para ti: reprocesa el material para verlo así."
  const FICHA = {
    resumen: "R",
    ideasClave: ["Una", "Dos", "Tres", "Cuatro", "Cinco"],
    citas: [],
    fuente: { autor: null, anio: null, enlace: null },
  }
  const textos = (arbol: { props: Record<string, unknown> }[]) =>
    arbol.flatMap((elemento) => [elemento.props.children, elemento.props.titulo]).filter((x) => typeof x === "string")

  it("asks to reprocess, not a failure, for a strategy material that was processed with another role", async () => {
    esConi.valor = true
    datos.leerMaterialConFicha.mockResolvedValueOnce({ material: { ...MATERIAL, rol: "estrategia" }, ficha: null })
    const arbol = elementos(await DetalleDeMaterial(conId(ID)))
    expect(textos(arbol)).toContain(CAMBIASTE)
    expect(textos(arbol)).not.toContain(TEXTO_FICHA_ILEGIBLE)
    expect(arbol.some((elemento) => elemento.type === AvisarAFederico)).toBe(false)
  })

  // Regression: «procesado con otro rol» used to catch a card that exists but does not read, so this never showed.
  it("says the card cannot be read and offers «Avisar a Federico» for a ready strategy material", async () => {
    esConi.valor = true
    leerAvisoAFederico.mockResolvedValueOnce({ avisado: false })
    datos.leerMaterialConFicha.mockResolvedValueOnce({
      material: { ...MATERIAL, rol: "estrategia" },
      ficha: null,
      fichaIlegible: true,
      ocurrenciaDeFicha: "f0123456789abcdef",
    })
    const arbol = elementos(await DetalleDeMaterial(conId(ID)))
    expect(textos(arbol)).toContain(TEXTO_FICHA_ILEGIBLE)
    expect(textos(arbol)).not.toContain(CAMBIASTE)
    expect(textos(arbol).some((texto) => texto.includes("Avísale a Federico"))).toBe(false)
    // The page's own session reads it (RLS lets Coni select it): no service client for a read.
    expect(leerAvisoAFederico).toHaveBeenCalledWith(expect.objectContaining({ auth: expect.anything() }), {
      tipo: "material",
      id: ID,
      explicacion: TEXTO_FICHA_ILEGIBLE,
      ocurrencia: "f0123456789abcdef",
    })
    const botones = arbol.filter((elemento) => elemento.type === AvisarAFederico)
    expect(botones).toHaveLength(1)
    expect(botones[0]?.props).toMatchObject({ tipo: "material", id: ID, avisado: false })
  })

  it("says Federico was told once the email for this card went out", async () => {
    esConi.valor = true
    leerAvisoAFederico.mockResolvedValueOnce({ avisado: true })
    datos.leerMaterialConFicha.mockResolvedValueOnce({
      material: { ...MATERIAL, rol: "estrategia" },
      ficha: null,
      fichaIlegible: true,
      ocurrenciaDeFicha: "f0123456789abcdef",
    })
    const arbol = elementos(await DetalleDeMaterial(conId(ID)))
    const boton = arbol.find((elemento) => elemento.type === AvisarAFederico)
    expect(boton?.props.avisado).toBe(true)
  })

  it("asks to reprocess, not an empty map, for a material that has a card from when it was a strategy", async () => {
    esConi.valor = true
    datos.leerMaterialConFicha.mockResolvedValueOnce({ material: MATERIAL, ficha: FICHA })
    const arbol = elementos(await DetalleDeMaterial(conId(ID)))
    expect(textos(arbol)).toContain(CAMBIASTE)
    expect(arbol.some((elemento) => "mapa" in elemento.props)).toBe(false)
  })

  it("counts a strategy card as a processed result, so a change of role warns to reprocess", async () => {
    esConi.valor = true
    datos.leerMaterialConFicha.mockResolvedValueOnce({ material: { ...MATERIAL, rol: "estrategia" }, ficha: FICHA })
    const arbol = elementos(await DetalleDeMaterial(conId(ID)))
    expect(textos(arbol)).not.toContain(CAMBIASTE)
    const editor = arbol.find((elemento) => "conIdeas" in elemento.props)
    expect(editor?.props.conIdeas).toBe(true)
  })

  it("tells the reprocess button the material's role", async () => {
    esConi.valor = true
    datos.leerMaterialConFicha.mockResolvedValueOnce({ material: { ...MATERIAL, rol: "estrategia" }, ficha: FICHA })
    const arbol = elementos(await DetalleDeMaterial(conId(ID)))
    const boton = arbol.find((elemento) => "rol" in elemento.props && !("autores" in elemento.props))
    expect(boton?.props.rol).toBe("estrategia")
  })

  it("shows the material's event right after the author and role, on the phone and in the side column", async () => {
    esConi.valor = true
    const fuente = { id: "f-1", nombre: "Simposio", anio: 2025, organizador: null, enlace: null, materiales: 3 }
    datos.leerMaterialConFicha.mockResolvedValueOnce({ material: MATERIAL, ficha: null, fuente })
    const arbol = elementos(await DetalleDeMaterial(conId(ID)))
    const eventos = arbol.filter((elemento) => elemento.type === EventoDelMaterial)
    expect(eventos.map((evento) => evento.props)).toEqual([
      { materialId: ID, fuentes: await datos.listarFuentes(), fuente },
      { materialId: ID, fuentes: await datos.listarFuentes(), fuente },
    ])
    for (const columna of [
      arbol.filter((e) => e.props.className === "contents md:hidden")[1],
      arbol.find((e) => e.type === "aside"),
    ]) {
      const dentro = elementos(columna?.props.children)
      const autor = dentro.findIndex((e) => e.type === EditarAutorYRol)
      const evento = dentro.findIndex((e) => e.type === EventoDelMaterial)
      expect(autor).toBeGreaterThanOrEqual(0)
      expect(evento).toBeGreaterThan(autor)
    }
  })

  it("shows the voices after the event, on the phone and in the side column", async () => {
    esConi.valor = true
    const voces = [
      {
        id: "v-1",
        etiqueta: "speaker_0",
        rol: "expositor",
        nombre: "Ana Pérez",
        autorId: null,
        frase: null,
        segundo: null,
        estado: "propuesta",
        afirmaciones: 3,
      },
    ]
    datos.leerMaterialConFicha.mockResolvedValueOnce({ material: MATERIAL, ficha: null, voces, vocesPorConfirmar: 1 })
    const arbol = elementos(await DetalleDeMaterial(conId(ID)))
    expect(arbol.filter((e) => e.type === VocesDelMaterial).map((e) => e.props)).toEqual([
      { voces, autores: await datos.listarAutores(), video: MATERIAL.origen_url },
      { voces, autores: await datos.listarAutores(), video: MATERIAL.origen_url },
    ])
    for (const columna of [
      arbol.filter((e) => e.props.className === "contents md:hidden")[1],
      arbol.find((e) => e.type === "aside"),
    ]) {
      const dentro = elementos(columna?.props.children)
      expect(dentro.findIndex((e) => e.type === VocesDelMaterial)).toBeGreaterThan(
        dentro.findIndex((e) => e.type === EventoDelMaterial),
      )
    }
  })

  it("offers «Borrar material» once on the phone column and once in the desktop side column, at the end", async () => {
    esConi.valor = true
    datos.leerMaterialConFicha.mockResolvedValueOnce({ material: MATERIAL, ficha: null })
    const arbol = elementos(await DetalleDeMaterial(conId(ID)))
    const botones = arbol.filter((elemento) => elemento.type === BotonBorrar)
    expect(botones.map((boton) => boton.props)).toEqual([
      { tipo: "material", id: ID },
      { tipo: "material", id: ID },
    ])
    const ultimoDe = (cual: { props: Record<string, unknown> } | undefined) => {
      const hijos = cual?.props.children
      return Array.isArray(hijos) ? hijos.at(-1) : hijos
    }
    const telefono = arbol.filter((e) => e.props.className === "contents md:hidden").at(-1)
    expect(ultimoDe(telefono)).toEqual(expect.objectContaining({ type: BotonBorrar }))
    const lateral = arbol.find((e) => e.type === "aside")
    expect(ultimoDe(lateral)).toEqual(expect.objectContaining({ type: BotonBorrar }))
  })

  it("offers Reintentar for a material whose run stopped because she deleted it and then undid it", async () => {
    esConi.valor = true
    datos.leerMaterialConFicha.mockResolvedValueOnce({
      material: {
        ...MATERIAL,
        estado: "procesando",
        motivo_fallo: "Paré de procesarlo porque lo borraste. Toca Reintentar para seguir.",
        costo_estimado_usd: 0.4,
      },
      ficha: null,
    })
    const arbol = elementos(await DetalleDeMaterial(conId(ID)))
    expect(arbol.filter((elemento) => elemento.type === BotonReintentar).map((b) => b.props)).toEqual([
      { materialId: ID, pausa: null, costoUsd: 0.4 },
      { materialId: ID, pausa: null, costoUsd: 0.4 },
    ])
  })

  describe("while it is processing (spec decision 3)", () => {
    const AVISO_CON_COSTO = "Lo estoy procesando. Costará cerca de US$\u00a00,40."
    const avisos = (arbol: { props: Record<string, unknown> }[]) =>
      textos(arbol).filter((texto) => String(texto).startsWith("Lo estoy procesando."))

    it("says once what it will cost, and offers no button to confirm it", async () => {
      esConi.valor = true
      datos.leerMaterialConFicha.mockResolvedValueOnce({
        material: { ...MATERIAL, estado: "procesando", costo_estimado_usd: 0.4 },
        ficha: null,
      })
      const arbol = elementos(await DetalleDeMaterial(conId(ID)))
      expect(avisos(arbol)).toEqual([AVISO_CON_COSTO])
      expect(arbol.some((elemento) => "costoUsd" in elemento.props)).toBe(false)
    })

    it("says only «Lo estoy procesando.» before the task wrote the estimate", async () => {
      esConi.valor = true
      datos.leerMaterialConFicha.mockResolvedValueOnce({ material: { ...MATERIAL, estado: "procesando" }, ficha: null })
      expect(avisos(elementos(await DetalleDeMaterial(conId(ID))))).toEqual(["Lo estoy procesando."])
    })

    it("says nothing of it when the material is ready or paused with a reason", async () => {
      esConi.valor = true
      datos.leerMaterialConFicha.mockResolvedValueOnce({
        material: { ...MATERIAL, costo_estimado_usd: 0.4 },
        ficha: null,
      })
      expect(avisos(elementos(await DetalleDeMaterial(conId(ID))))).toEqual([])
      datos.leerMaterialConFicha.mockResolvedValueOnce({
        material: { ...MATERIAL, estado: "procesando", motivo_fallo: "tope_mensual", costo_estimado_usd: 0.4 },
        ficha: null,
      })
      expect(avisos(elementos(await DetalleDeMaterial(conId(ID))))).toEqual([])
    })

    it("asks again while it works, so the estimate shows up without a reload, and stops once it is not", async () => {
      esConi.valor = true
      const refresco = (arbol: { type: unknown; props: Record<string, unknown> }[]) =>
        arbol.filter((elemento) => elemento.type === RefrescoAutomatico).map((elemento) => elemento.props)
      datos.leerMaterialConFicha.mockResolvedValueOnce({ material: { ...MATERIAL, estado: "procesando" }, ficha: null })
      expect(refresco(elementos(await DetalleDeMaterial(conId(ID))))).toEqual([
        { activo: true, cadaMs: REFRESCO_DE_LA_BIBLIOTECA_MS },
      ])
      datos.leerMaterialConFicha.mockResolvedValueOnce({ material: MATERIAL, ficha: null })
      expect(refresco(elementos(await DetalleDeMaterial(conId(ID))))).toEqual([
        { activo: false, cadaMs: REFRESCO_DE_LA_BIBLIOTECA_MS },
      ])
      datos.leerMaterialConFicha.mockResolvedValueOnce({
        material: { ...MATERIAL, estado: "procesando", motivo_fallo: "tope_mensual" },
        ficha: null,
      })
      expect(refresco(elementos(await DetalleDeMaterial(conId(ID))))[0]?.activo).toBe(false)
    })
  })

  it("hands the map each idea with its badges (6c-1)", async () => {
    esConi.valor = true
    datos.leerMaterialConFicha.mockResolvedValueOnce({ material: MATERIAL, ficha: null })
    datos.leerMapaDelMaterial.mockResolvedValueOnce({
      total: 1,
      temas: [],
      sinTema: 1,
      tipos: { dato: 1 },
      evidencia: { estudio: 1 },
    })
    const ideas = [{ id: "i-1", texto: "Una", tipo: "dato", evidencia: "estudio" }]
    const insignias = new Map([["i-1", { tipo: "Dato", evidencia: "Estudio", emociones: [] }]])
    afirmaciones.leerIdeasDelMaterial.mockResolvedValueOnce(ideas)
    afirmaciones.leerInsigniasDeIdeas.mockResolvedValueOnce(insignias)
    const arbol = elementos(await DetalleDeMaterial(conId(ID)))
    expect(afirmaciones.leerIdeasDelMaterial).toHaveBeenCalledWith(expect.anything(), ID)
    expect(arbol.find((elemento) => elemento.type === MapaDelMaterial)?.props.cadaIdea).toEqual({
      materialId: ID,
      ideas,
      insignias,
    })
  })

  it("reads no ideas for a map with none", async () => {
    esConi.valor = true
    datos.leerMaterialConFicha.mockResolvedValueOnce({ material: MATERIAL, ficha: null })
    const arbol = elementos(await DetalleDeMaterial(conId(ID)))
    expect(afirmaciones.leerIdeasDelMaterial).not.toHaveBeenCalled()
    expect(arbol.find((elemento) => elemento.type === MapaDelMaterial)?.props.cadaIdea).toBeUndefined()
  })
})
