// @vitest-environment node
import { describe, expect, it, vi } from "vitest"
import { type Decisiones, medidaDe, proponer, type Respuestas } from "@/lib/dominio/material-de-lote/propuesta"
import type { Repetido } from "@/lib/dominio/material-de-lote/repetidos"
import { ESTA_DOS_VECES, type HerramientasDeRevision, revisarCarpeta } from "@/lib/navegador/revisar-carpeta"

function archivo(ruta: string, contenido = ruta): File {
  const file = new File([contenido], ruta.slice(ruta.lastIndexOf("/") + 1))
  Object.defineProperty(file, "webkitRelativePath", { value: ruta })
  return file
}

const PREVIO: Repetido = {
  huella: "h:vieja",
  enlace: null,
  material_id: "11111111-2222-4333-8444-555555555555",
  titulo: "La de ayer",
  estado: "listo",
  subido_en: "2026-12-27T12:00:00Z",
}

const herramientas = (extra: Partial<HerramientasDeRevision> = {}): HerramientasDeRevision => ({
  huella: async (blob) => `h:${await blob.text()}`,
  leer: async () => ({ ok: true, hojas: [{ pagina: 1, texto: "Texto" }], caracteres: 5 }),
  duracion: async () => 60,
  repetidos: async () => ({ ok: true, repetidos: [PREVIO] }),
  alAvanzar: () => {},
  ...extra,
})

const BASE: Respuestas = { autorId: "a", fuenteId: null, rol: "referente", leerPantalla: false }
const NADA: Decisiones = { subirIgual: new Set(), noEsPaciente: new Set(), cambios: new Map() }

const rutasDe = (retenidos: readonly { archivos: readonly { ruta: string }[] }[]) =>
  retenidos.map(({ archivos }) => archivos.map(({ ruta }) => ruta))

async function revisar(archivos: File[], extra?: Partial<HerramientasDeRevision>) {
  const resultado = await revisarCarpeta(archivos, herramientas(extra))
  if (!resultado.ok) throw new Error(resultado.error)
  return resultado.archivos
}

describe("revisarCarpeta y proponer", () => {
  it("splits a folder in the four groups", async () => {
    const revisados = await revisar([
      archivo("c/.DS_Store"),
      archivo("c/fotos/1.jpg"),
      archivo("c/fotos/2.jpg", "vieja"),
      archivo("c/ficha clinica.pdf"),
      archivo("c/charla.mp4"),
      archivo("c/copia.mp4", "c/charla.mp4"),
    ])
    const { listos, ya, revisar: dudosos, fuera } = proponer(revisados, BASE, NADA)
    expect(listos.map((m) => [m.titulo, m.archivos.length])).toEqual([
      ["charla", 1],
      ["fotos", 1],
    ])
    expect(ya.map((a) => a.ruta)).toEqual(["c/fotos/2.jpg"])
    expect(rutasDe(dudosos)).toEqual([["c/ficha clinica.pdf"]])
    expect(fuera.map((a) => [a.ruta, a.fuera])).toEqual([
      ["c/.DS_Store", "Es un archivo del sistema."],
      ["c/copia.mp4", ESTA_DOS_VECES],
    ])
  })

  it.each([
    ["before", ["c/ficha clinica juana.jpg", "c/IMG_1.jpg"]],
    ["after", ["c/IMG_1.jpg", "c/ficha clinica juana.jpg"]],
  ])("holds the copy that goes in when the one listed %s it looks like a patient's", async (_, rutas) => {
    const revisados = await revisar(rutas.map((ruta) => archivo(ruta, "la misma foto")))
    const { listos, revisar: dudosos, fuera } = proponer(revisados, BASE, NADA)
    expect(listos).toEqual([])
    expect(rutasDe(dudosos)).toEqual([[rutas[0]]])
    expect(fuera.map((a) => [a.ruta, a.fuera])).toEqual([[rutas[1], ESTA_DOS_VECES]])
  })

  it("says it was a copy that looked like a patient's, not the file she sees", async () => {
    const [foto] = await revisar([archivo("c/IMG_1.jpg", "x"), archivo("c/ficha clinica juana.jpg", "x")])
    expect(foto?.senal).toEqual({ tipo: "nombre_de_copia" })
  })

  it("checks the immediate folder of an image, whose name becomes the title, and of nothing else", async () => {
    const revisados = await revisar([
      archivo("Ficha clínica Juana/IMG_1.jpg"),
      archivo("Ficha clínica Juana/charla.mp4"),
      archivo("Ficha clínica Juana/fotos/IMG_2.jpg"),
    ])
    expect(revisados.map((a) => a.senal)).toEqual([{ tipo: "nombre_de_carpeta" }, null, null])
  })

  it("holds the photos of one folder together and lets them in with one answer", async () => {
    const revisados = await revisar([
      archivo("Ficha clínica Juana/1.jpg"),
      archivo("Ficha clínica Juana/2.jpg"),
      archivo("Ficha clínica Juana/paciente.pdf"),
      archivo("fotos/paciente.jpg"),
      archivo("fotos/3.jpg"),
    ])
    const { listos, revisar: dudosos } = proponer(revisados, BASE, NADA)
    expect(rutasDe(dudosos)).toEqual([
      ["Ficha clínica Juana/1.jpg", "Ficha clínica Juana/2.jpg"],
      ["Ficha clínica Juana/paciente.pdf"],
      ["fotos/paciente.jpg"],
    ])
    expect(dudosos[0]).toMatchObject({ titulo: "Ficha clínica Juana", senales: [{ tipo: "nombre_de_carpeta" }] })
    expect(listos.map((m) => m.archivos.map((a) => a.ruta))).toEqual([["fotos/3.jpg"]])

    const noEsPaciente = new Set(rutasDe(dudosos)[0])
    const [material] = proponer(revisados, BASE, { ...NADA, noEsPaciente }).listos
    expect(material).toMatchObject({ titulo: "Ficha clínica Juana", avisoRevisado: true })
    expect(material?.archivos).toHaveLength(2)
  })

  it("holds the photos whose title takes a patient's name from the folder above, whatever she answers elsewhere", async () => {
    const revisados = await revisar([
      archivo("c/Ficha clínica Juana/fotos/1.jpg"),
      archivo("c/Ficha clínica Juana/fotos/2.jpg"),
      archivo("c/Charla/fotos/3.jpg"),
      archivo("c/Ficha/clínica/4.jpg"),
      archivo("c/Taller/clínica/5.jpg"),
    ])
    const { listos, revisar: dudosos } = proponer(revisados, BASE, NADA)
    expect(rutasDe(dudosos)).toEqual([
      ["c/Ficha clínica Juana/fotos/1.jpg", "c/Ficha clínica Juana/fotos/2.jpg"],
      ["c/Ficha/clínica/4.jpg"],
    ])
    expect(dudosos[0]?.senales).toEqual([{ tipo: "nombre_de_carpeta" }])
    // The title does not lose its parent while the other folder of that name is held.
    expect(listos.map((m) => m.titulo)).toEqual(["Charla / fotos", "Taller / clínica"])

    const noEsPaciente = new Set(rutasDe(dudosos).flat())
    const todos = proponer(revisados, BASE, { ...NADA, noEsPaciente }).listos
    expect(todos.map((m) => [m.titulo, m.avisoRevisado])).toEqual([
      ["Charla / fotos", false],
      ["Ficha clínica Juana / fotos", true],
      ["Ficha / clínica", true],
      ["Taller / clínica", false],
    ])
  })

  it("stops at the file it is on when she leaves or picks another folder", async () => {
    const registro = vi.spyOn(console, "error").mockImplementation(() => {})
    const control = new AbortController()
    const huella = vi.fn(async () => {
      control.abort()
      throw new Error("Se cerró la revisión.")
    })
    const repetidos = vi.fn(async () => ({ ok: true as const, repetidos: [] }))
    const revision = revisarCarpeta(
      [archivo("c/a.mp4"), archivo("c/b.mp4")],
      herramientas({ huella, repetidos, cancelada: control.signal }),
    )
    await expect(revision).rejects.toMatchObject({ name: "AbortError" })
    expect(huella).toHaveBeenCalledTimes(1)
    expect(repetidos).not.toHaveBeenCalled()
    expect(registro).not.toHaveBeenCalled()
  })

  it("lets in what she decided, marked, and never skips the patient signal of a repeated file", async () => {
    const revisados = await revisar([archivo("c/paciente.pdf", "vieja")])
    const igual = { ...NADA, subirIgual: new Set(["c/paciente.pdf"]) }
    expect(proponer(revisados, BASE, igual).revisar).toHaveLength(1)
    const [material] = proponer(revisados, BASE, { ...igual, noEsPaciente: new Set(["c/paciente.pdf"]) }).listos
    expect(material).toMatchObject({ subirIgual: true, avisoRevisado: true })
  })

  it("sends only the new photos of a folder she already uploaded", async () => {
    const vieja = (n: number) => archivo(`c/fotos/${n}.jpg`, "vieja")
    const nuevas = [2, 3, 4].map((n) => archivo(`c/fotos/${n}.jpg`))
    const { listos, ya } = proponer(await revisar([vieja(1), ...nuevas]), BASE, NADA)
    expect(listos.map((m) => m.archivos.map((a) => a.ruta))).toEqual([
      ["c/fotos/2.jpg", "c/fotos/3.jpg", "c/fotos/4.jpg"],
    ])
    expect(listos[0]?.subirIgual).toBe(false)
    expect(ya.map((a) => a.ruta)).toEqual(["c/fotos/1.jpg"])
  })

  it("applies her change to one material only", async () => {
    const revisados = await revisar([archivo("c/a.mp4"), archivo("c/b.mp4")])
    const cambios = new Map([["c/a.mp4", { autorId: "otro", leerPantalla: true }]])
    const { listos } = proponer(revisados, BASE, { ...NADA, cambios })
    expect(listos.map((m) => m.autorId)).toEqual(["otro", "a"])
    expect(listos.map((m) => medidaDe(m).leerPantalla)).toEqual([true, false])
  })

  it("tells apart loose files with the same name, so one answer never lets in two", async () => {
    // Without folder support she picks loose files: «ficha.pdf» can come from two places.
    const sueltos = ["uno", "dos", "tres"].map((texto) => new File([texto], "ficha clínica.txt"))
    const otro = new File(["cuatro"], "ficha clínica (2).txt")
    const h = herramientas({ huella: async (a) => (await a.text()).padEnd(64, "0") })
    const resultado = await revisarCarpeta([...sueltos, otro], h)
    if (!resultado.ok) throw new Error(resultado.error)
    const rutas = resultado.archivos.map(({ ruta }) => ruta)
    expect(rutas).toEqual([
      "ficha clínica.txt",
      "ficha clínica (3).txt",
      "ficha clínica (4).txt",
      "ficha clínica (2).txt",
    ])
    const respuestas: Respuestas = { autorId: "x", fuenteId: null, rol: "referente", leerPantalla: false }
    const { listos, revisar } = proponer(resultado.archivos, respuestas, {
      subirIgual: new Set(),
      noEsPaciente: new Set(["ficha clínica.txt"]),
      cambios: new Map(),
    })
    expect(listos).toHaveLength(1)
    expect(revisar).toHaveLength(3)
  })

  it("searches the fingerprints in groups of 500 and reports a refused search", async () => {
    const repetidos = vi.fn(async (_: string[]) => ({ ok: true as const, repetidos: [] }))
    await revisar(
      Array.from({ length: 501 }, (_, i) => archivo(`c/${i}.jpg`)),
      { repetidos },
    )
    expect(repetidos.mock.calls.map(([huellas]) => huellas.length)).toEqual([500, 1])
    const falla = await revisarCarpeta(
      [archivo("c/1.jpg")],
      herramientas({ repetidos: async () => ({ ok: false, error: "x" }) }),
    )
    expect(falla).toEqual({ ok: false, error: "x" })
  })

  it("leaves out a file whose fingerprint could not be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    const [r] = await revisar([archivo("c/a.mp4")], { huella: () => Promise.reject(new Error("x")) })
    expect(r?.fuera).toBe("No pude leerlo desde tu computador.")
  })
})
