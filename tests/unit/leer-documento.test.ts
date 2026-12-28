// @vitest-environment node
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it, onTestFinished, vi } from "vitest"
import {
  leerDocumento,
  NO_SE_ABRE,
  PESA_PARA_ABRIRLO,
  SIN_TEXTO,
  TARDO_EN_ABRIRSE,
} from "@/lib/navegador/leer-documento"

describe("leerDocumento", () => {
  it("reads a text file whole", async () => {
    expect(await leerDocumento(new Blob(["Hola, Coni"]), "txt")).toEqual({
      ok: true,
      hojas: [{ pagina: null, texto: "Hola, Coni" }],
      caracteres: 10,
    })
  })
  it("reads a PDF page by page", async () => {
    const pdf = readFileSync(join(__dirname, "../fixtures/ingesta/dos-paginas.pdf"))
    const leido = await leerDocumento(new Blob([pdf]), "pdf")
    expect(leido.ok && leido.hojas.map(({ pagina, texto }) => [pagina, texto.length > 0])).toEqual([
      [1, true],
      [2, true],
    ])
  })
  it("says a document without text looks scanned", async () => {
    expect(await leerDocumento(new Blob(["  \n "]), "txt")).toEqual({ ok: false, razon: SIN_TEXTO })
  })
  it("does not open a document over 200 MB", async () => {
    const pesado = new Blob(["x"])
    Object.defineProperty(pesado, "size", { value: 200 * 1024 ** 2 + 1 })
    const abrir = vi.spyOn(pesado, "arrayBuffer")
    expect(await leerDocumento(pesado, "pdf")).toEqual({ ok: false, razon: PESA_PARA_ABRIRLO })
    expect(abrir).not.toHaveBeenCalled()
  })
  it("leaves out a document that did not finish in 60 seconds", async () => {
    vi.useFakeTimers()
    onTestFinished(() => void vi.useRealTimers())
    const eterno = new Blob(["x"])
    vi.spyOn(eterno, "arrayBuffer").mockReturnValue(new Promise(() => {}))
    const leido = leerDocumento(eterno, "pdf")
    await vi.advanceTimersByTimeAsync(60_000)
    expect(await leido).toEqual({ ok: false, razon: TARDO_EN_ABRIRSE })
  })
  it("closes a PDF that hangs while it opens, before anything of it could be read", async () => {
    vi.useFakeTimers()
    const cerrar = vi.fn(async () => {})
    const abrir = vi.fn(() => ({ promise: new Promise(() => {}), destroy: cerrar }))
    vi.doMock("unpdf", () => ({ getResolvedPDFJS: async () => ({ getDocument: abrir }), extractText: vi.fn() }))
    onTestFinished(() => {
      vi.doUnmock("unpdf")
      vi.useRealTimers()
    })
    const leido = leerDocumento(new Blob(["x"]), "pdf")
    await vi.waitFor(() => expect(abrir).toHaveBeenCalled())
    await vi.advanceTimersByTimeAsync(60_000)
    expect(await leido).toEqual({ ok: false, razon: TARDO_EN_ABRIRSE })
    expect(cerrar).toHaveBeenCalledTimes(1)
  })
  it("leaves no clock running behind a document that opened", async () => {
    vi.useFakeTimers()
    onTestFinished(() => void vi.useRealTimers())
    await leerDocumento(new Blob(["Hola"]), "txt")
    expect(vi.getTimerCount()).toBe(0)
  })
  it.each(["pdf", "docx"])("says it could not open a damaged %s, without quoting it", async (extension) => {
    const registro = vi.spyOn(console, "error").mockImplementation(() => {})
    expect(await leerDocumento(new Blob(["Nombre: Juana Pérez"]), extension)).toEqual({ ok: false, razon: NO_SE_ABRE })
    expect(JSON.stringify(registro.mock.calls)).not.toContain("Juana")
  })
})
