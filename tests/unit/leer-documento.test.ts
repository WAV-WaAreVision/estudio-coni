// @vitest-environment node
import { describe, expect, it, vi } from "vitest"
import { leerDocumento, NO_SE_ABRE, SIN_TEXTO } from "@/lib/navegador/leer-documento"

describe("leerDocumento", () => {
  it("reads a text file whole", async () => {
    expect(await leerDocumento(new Blob(["Hola, Coni"]), "txt")).toEqual({
      ok: true,
      hojas: [{ pagina: null, texto: "Hola, Coni" }],
      caracteres: 10,
    })
  })
  it("says a document without text looks scanned", async () => {
    expect(await leerDocumento(new Blob(["  \n "]), "txt")).toEqual({ ok: false, razon: SIN_TEXTO })
  })
  it.each(["pdf", "docx"])("says it could not open a damaged %s, without quoting it", async (extension) => {
    const registro = vi.spyOn(console, "error").mockImplementation(() => {})
    expect(await leerDocumento(new Blob(["Nombre: Juana Pérez"]), extension)).toEqual({ ok: false, razon: NO_SE_ABRE })
    expect(JSON.stringify(registro.mock.calls)).not.toContain("Juana")
  })
})
