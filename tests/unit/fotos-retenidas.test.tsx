import { act, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { FotosRetenidas } from "@/app/(app)/biblioteca/subir/carpeta/fotos-retenidas"
import type { ArchivoRevisado } from "@/lib/navegador/revisar-carpeta"

const foto = (nombre: string): ArchivoRevisado => ({
  archivo: new File(["x"], nombre),
  ruta: `Ficha/${nombre}`,
  tamano: 1,
  tipo: "imagen",
  fuera: null,
  huella: nombre,
  caracteres: null,
  segundos: null,
  senal: { tipo: "nombre_de_carpeta" },
  previo: null,
})

type Avisar = (alto: { visible: number; foto: number; pantalla: number }) => void
const observadas = new Map<Element, Avisar>()

class ObservadorDePrueba {
  private mias: Element[] = []
  constructor(private readonly alCruzar: (entradas: unknown[]) => void) {}
  observe(elemento: Element) {
    this.mias.push(elemento)
    observadas.set(elemento, ({ visible, foto: total, pantalla }) =>
      this.alCruzar([
        {
          isIntersecting: visible > 0,
          intersectionRatio: visible / total,
          intersectionRect: { height: visible },
          rootBounds: { height: pantalla },
        },
      ]),
    )
  }
  disconnect() {
    for (const elemento of this.mias) observadas.delete(elemento)
  }
}

const imagenes = () => {
  const [una, dos] = screen.getAllByRole("presentation")
  if (!una || !dos) throw new Error("Faltan las fotos")
  return [una, dos] as const
}
const cruzar = (imagen: Element, visible: number, total = 200, pantalla = 800) =>
  act(() => observadas.get(imagen)?.({ visible, foto: total, pantalla }))

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:x")
  URL.revokeObjectURL = vi.fn()
  observadas.clear()
})
afterEach(() => vi.unstubAllGlobals())

it("counts a photo as seen once it is drawn and on the screen, not when it only loaded", () => {
  vi.stubGlobal("IntersectionObserver", ObservadorDePrueba)
  const alVerTodas = vi.fn()
  render(<FotosRetenidas fotos={[foto("1.jpg"), foto("2.jpg")]} alVerTodas={alVerTodas} />)
  const [una, dos] = imagenes()
  // On the screen but still blank: there is nothing to see yet.
  cruzar(una, 200)
  fireEvent.load(una)
  fireEvent.load(dos)
  cruzar(una, 200)
  cruzar(dos, 0)
  cruzar(dos, 20)
  expect(alVerTodas).not.toHaveBeenCalled()
  cruzar(dos, 150)
  expect(alVerTodas).toHaveBeenCalled()
})

it("counts a photo taller than the screen when it fills most of it", () => {
  vi.stubGlobal("IntersectionObserver", ObservadorDePrueba)
  const alVerTodas = vi.fn()
  render(<FotosRetenidas fotos={[foto("1.jpg"), foto("2.jpg")]} alVerTodas={alVerTodas} />)
  for (const imagen of imagenes()) {
    fireEvent.load(imagen)
    // 300 of 1000 px: never half of the photo, but the whole screen.
    cruzar(imagen, 300, 1000, 300)
  }
  expect(alVerTodas).toHaveBeenCalled()
})

it("without a way to know what is on the screen, only opening them counts", () => {
  vi.stubGlobal("IntersectionObserver", undefined)
  const alVerTodas = vi.fn()
  render(<FotosRetenidas fotos={[foto("1.jpg"), foto("2.jpg")]} alVerTodas={alVerTodas} />)
  for (const imagen of imagenes()) fireEvent.load(imagen)
  expect(alVerTodas).not.toHaveBeenCalled()
  expect(screen.getByText("Para responder, míralas todas o ábrelas.")).toBeInTheDocument()
  for (const enlace of screen.getAllByRole("link")) fireEvent.click(enlace)
  expect(alVerTodas).toHaveBeenCalled()
})
