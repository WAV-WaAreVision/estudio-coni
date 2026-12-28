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
    expect(dudosos.map((a) => a.ruta)).toEqual(["c/ficha clinica.pdf"])
    expect(fuera.map((a) => [a.ruta, a.fuera])).toEqual([
      ["c/.DS_Store", "Es un archivo del sistema."],
      ["c/copia.mp4", ESTA_DOS_VECES],
    ])
  })

  it("lets in what she decided, marked, and never skips the patient signal of a repeated file", async () => {
    const revisados = await revisar([archivo("c/paciente.pdf", "vieja")])
    const igual = { ...NADA, subirIgual: new Set(["c/paciente.pdf"]) }
    expect(proponer(revisados, BASE, igual).revisar).toHaveLength(1)
    const [material] = proponer(revisados, BASE, { ...igual, noEsPaciente: new Set(["c/paciente.pdf"]) }).listos
    expect(material).toMatchObject({ subirIgual: true, avisoRevisado: true })
  })

  it("applies her change to one material only", async () => {
    const revisados = await revisar([archivo("c/a.mp4"), archivo("c/b.mp4")])
    const cambios = new Map([["c/a.mp4", { autorId: "otro", leerPantalla: true }]])
    const { listos } = proponer(revisados, BASE, { ...NADA, cambios })
    expect(listos.map((m) => m.autorId)).toEqual(["otro", "a"])
    expect(listos.map((m) => medidaDe(m).leerPantalla)).toEqual([true, false])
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
