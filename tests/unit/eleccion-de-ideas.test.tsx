import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { type AccionesDeEleccion, EleccionDeIdeas } from "@/app/(app)/ideas/eleccion-de-ideas"
import { costoDeAccion, textoDePrecio } from "@/lib/dominio/costo-de-accion"
import { nombreDePilar } from "@/lib/dominio/pilares"
import type { IdeaDeBanco } from "@/lib/ideas/mazo"
import { PILARES_DE_PRUEBA } from "../fixtures/pilares"

const todasEmpezadas = (ids: string[]) => ({
  ok: true as const,
  tipo: "empezadas" as const,
  resultados: ids.map((ideaId) => ({ ideaId, tipo: "empezada" as const, piezaId: `p-${ideaId}` })),
})

function idea(id: string, gancho: string): IdeaDeBanco {
  return {
    id,
    numero: null,
    pilar: "practica-clinica",
    nombrePilar: nombreDePilar(PILARES_DE_PRUEBA, "practica-clinica"),
    nombreCortoPilar: "Práctica clínica",
    gancho,
    tema: "",
    formato: "",
    fuerza: "alta",
    alertas: [],
    estado: "idea",
    fijada: false,
    nueva: false,
    porQue: null,
    origen: "motor",
    temasDeTeoria: [],
  }
}

const precioDe = (n: number) => textoDePrecio(costoDeAccion({ tipo: "guiones", cantidad: n }))
const hacerLos = (n: number) => `Hacer los guiones (${n}), cuesta ${precioDe(n)}`

const IDEAS = ["Uno", "Dos", "Tres", "Cuatro", "Cinco", "Seis"].map((g, i) => idea(`i${i}`, g))

function mostrar(cambios: Partial<AccionesDeEleccion> = {}) {
  const acciones: AccionesDeEleccion = {
    elegirVarias: vi.fn(async (ids: string[]) => todasEmpezadas(ids)),
    descartarVarias: vi.fn(async () => ({ ok: true as const })),
    restaurar: vi.fn(async (ids: string[]) => ({ ok: true as const, restauradas: ids })),
    ...cambios,
  }
  const alSacar = vi.fn()
  const alDevolver = vi.fn()
  const alEmpezar = vi.fn()
  render(
    <EleccionDeIdeas
      ideas={IDEAS}
      acciones={acciones}
      alSacar={alSacar}
      alDevolver={alDevolver}
      alEmpezar={alEmpezar}
    />,
  )
  return { acciones, alSacar, alDevolver, alEmpezar }
}

const marcar = (gancho: string) => fireEvent.click(screen.getByRole("checkbox", { name: gancho }))

/**
 * A tap that starts an action, settled before the test goes on. The answer lands over several commits (the rows, the
 * toast mounting empty, then its message, then the transition ending), and findBy would race its one-second wall clock
 * through all of them, which a busy machine loses. act() flushes every one of them first, because every mock
 * here resolves in microtasks: a mock with a real delay would make the synchronous checks below fail, never pass.
 */
const tocar = (nombre: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name: nombre }))
  })

describe("EleccionDeIdeas", () => {
  it("prices the batch by the ideas she marks, and the price follows the selection", () => {
    mostrar()
    marcar("Uno")
    expect(screen.getByRole("button", { name: "Hacer los guiones (1), cuesta cerca de US$ 0,50" })).toBeInTheDocument()
    marcar("Dos")
    marcar("Tres")
    expect(screen.getByRole("button", { name: "Hacer los guiones (3), cuesta cerca de US$ 1,50" })).toBeInTheDocument()
    marcar("Dos")
    expect(screen.getByRole("button", { name: "Hacer los guiones (2), cuesta cerca de US$ 1,00" })).toBeInTheDocument()
  })

  it("names each row's pillar by its short name", () => {
    mostrar()
    expect(screen.getAllByText(/^Práctica clínica\b/)).toHaveLength(IDEAS.length)
    expect(screen.queryByText(/aumentada/)).toBeNull()
    expect(screen.queryByText(/Fuerza/)).toBeNull()
  })

  it("shows the bar only once something is ticked, counting what she ticked", () => {
    mostrar()
    expect(screen.queryByRole("region", { name: "Ideas elegidas" })).toBeNull()
    marcar("Uno")
    marcar("Dos")
    const barra = screen.getByRole("region", { name: "Ideas elegidas" })
    expect(within(barra).getByText("2 elegidas")).toBeInTheDocument()
    expect(within(barra).getByRole("button", { name: hacerLos(2) })).toBeInTheDocument()
    expect(within(barra).getByRole("button", { name: "Descartar (2)" })).toBeInTheDocument()
  })

  it("stops at five: the rest read as disabled and say why", () => {
    mostrar()
    for (const g of ["Uno", "Dos", "Tres", "Cuatro", "Cinco"]) marcar(g)
    expect(screen.getByRole("checkbox", { name: "Seis" })).toHaveAttribute("aria-disabled", "true")
    expect(screen.getByText("Llegaste al máximo de 5.")).toBeInTheDocument()
    marcar("Seis")
    expect(screen.getByRole("checkbox", { name: "Seis" })).not.toBeChecked()
  })

  it("starts the scripts in the order she ticked them and takes them out of the list", async () => {
    const { acciones, alSacar } = mostrar()
    marcar("Dos")
    marcar("Uno")
    await tocar(hacerLos(2))
    expect(acciones.elegirVarias).toHaveBeenCalledWith(["i1", "i0"])
    expect(alSacar).toHaveBeenCalledWith(["i1", "i0"])
    expect(screen.getByText("Escribiendo 2 guiones. Te aviso cuando estén.")).toBeInTheDocument()
    expect(screen.queryByRole("region", { name: "Ideas elegidas" })).toBeNull()
  })

  it("asks before doing fewer when the month covers fewer, and does the first ones only on her tap", async () => {
    const elegirVarias = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, tipo: "alcanza", cuantas: 1 })
      .mockResolvedValueOnce(todasEmpezadas(["i0"]))
    const { alSacar } = mostrar({ elegirVarias })
    marcar("Uno")
    marcar("Dos")
    await tocar(hacerLos(2))

    expect(screen.getByText("Alcanza para 1 este mes. ¿Hago ese?")).toBeInTheDocument()
    expect(screen.getByText("Hago la primera que elegiste. El resto queda en el banco.")).toBeInTheDocument()
    expect(alSacar).not.toHaveBeenCalled()
    // tocar() let the first transition end, so the button is active again and takes the tap.
    await tocar(`Sí, hacer 1 guion, cuesta ${precioDe(1)}`)

    expect(elegirVarias).toHaveBeenLastCalledWith(["i0"])
    expect(alSacar).toHaveBeenCalledWith(["i0"])
  })

  it("goes back to the choice from the cap question without starting anything", async () => {
    const elegirVarias = vi.fn(async () => ({ ok: true as const, tipo: "alcanza" as const, cuantas: 1 }))
    mostrar({ elegirVarias })
    marcar("Uno")
    marcar("Dos")
    await tocar(hacerLos(2))
    fireEvent.click(screen.getByRole("button", { name: "Volver" }))
    expect(screen.getByRole("button", { name: hacerLos(2) })).toBeInTheDocument()
    expect(elegirVarias).toHaveBeenCalledTimes(1)
  })

  it("discards the batch with one motive, then brings it back on Deshacer", async () => {
    const { acciones, alSacar, alDevolver } = mostrar()
    marcar("Uno")
    marcar("Tres")
    fireEvent.click(screen.getByRole("button", { name: "Descartar (2)" }))
    await tocar("Repetida")

    expect(acciones.descartarVarias).toHaveBeenCalledWith(["i0", "i2"], "repetida")
    expect(alSacar).toHaveBeenCalledWith(["i0", "i2"])
    expect(screen.getByText("Descarté 2 ideas.")).toBeInTheDocument()

    await tocar("Deshacer")
    expect(acciones.restaurar).toHaveBeenCalledWith(["i0", "i2"])
    expect(alDevolver).toHaveBeenCalledWith(["i0", "i2"])
    expect(screen.getByText("Volvieron al banco.")).toBeInTheDocument()
  })

  it("says the window closed when nothing came back", async () => {
    mostrar({ restaurar: vi.fn(async () => ({ ok: true as const, restauradas: [] })) })
    marcar("Uno")
    fireEvent.click(screen.getByRole("button", { name: "Descartar (1)" }))
    await tocar("Débil")
    await tocar("Deshacer")
    expect(screen.getByText("Ya pasaron los 8 segundos: quedaron descartadas.")).toBeInTheDocument()
  })

  it("keeps the selection and says why when an action is refused", async () => {
    mostrar({
      elegirVarias: vi.fn(async () => ({
        ok: false as const,
        error: "Llegaste al tope de gasto de este mes. Súbelo en Ajustes para seguir.",
      })),
    })
    marcar("Uno")
    await tocar(hacerLos(1))
    expect(screen.getByText(/Llegaste al tope de gasto/)).toBeInTheDocument()
    expect(screen.getByRole("checkbox", { name: "Uno" })).toBeChecked()
  })

  it("takes out only what left the bank, keeps the idea that came back ticked and says the truth", async () => {
    const elegirVarias = vi.fn(async () => ({
      ok: true as const,
      tipo: "empezadas" as const,
      resultados: [
        { ideaId: "i0", tipo: "empezada" as const, piezaId: "p0" },
        { ideaId: "i1", tipo: "devuelta" as const },
        { ideaId: "i2", tipo: "con_aviso" as const, piezaId: "p2" },
      ],
    }))
    const { alSacar, alEmpezar } = mostrar({ elegirVarias })
    marcar("Uno")
    marcar("Dos")
    marcar("Tres")
    await tocar(hacerLos(3))

    expect(screen.getByText("Empecé 1 de 3. 1 volvió al banco y 1 quedó con un aviso en Inicio.")).toBeInTheDocument()
    expect(alSacar).toHaveBeenCalledWith(["i0", "i2"])
    expect(alEmpezar).toHaveBeenCalled()
    expect(screen.getByRole("checkbox", { name: "Dos" })).toBeChecked()
    expect(screen.getByRole("checkbox", { name: "Uno" })).not.toBeChecked()
    expect(screen.getByRole("button", { name: hacerLos(1) })).toBeInTheDocument()
  })

  it("puts the focus on Deshacer after a discard, since undoing is what she may want next", async () => {
    mostrar()
    marcar("Uno")
    fireEvent.click(screen.getByRole("button", { name: "Descartar (1)" }))
    await tocar("Débil")
    expect(screen.getByRole("button", { name: "Deshacer" })).toHaveFocus()
  })
})
