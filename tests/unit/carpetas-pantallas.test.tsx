import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { MOTIVO_LOTE_EN_PAUSA } from "@/lib/dominio/biblioteca/estado"

const acciones = vi.hoisted(() => ({
  pausarLoteAccion: vi.fn(),
  seguirLoteAccion: vi.fn(),
  reintentarLoteAccion: vi.fn(),
  cancelarLoteAccion: vi.fn(),
  deshacerCancelacionAccion: vi.fn(),
}))
const { redibujar } = vi.hoisted(() => ({ redibujar: vi.fn() }))
vi.mock("@/app/(app)/biblioteca/carpetas/acciones", () => acciones)
vi.mock("@/components/use-redibujar", () => ({ useRedibujar: () => redibujar, hayRedibujoEnVuelo: () => false }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }))

import { AccionesDeCarpeta, ID_DEL_TITULO_DE_CARPETA } from "@/app/(app)/biblioteca/carpetas/acciones-de-carpeta"
import { CuentasDeCarpeta } from "@/app/(app)/biblioteca/carpetas/cuentas-de-carpeta"
import { ListaDeCarpetas } from "@/app/(app)/biblioteca/carpetas/lista-de-carpetas"
import { MaterialesDeCarpeta } from "@/app/(app)/biblioteca/carpetas/materiales-de-carpeta"
import { ResumenDeCarpeta } from "@/app/(app)/biblioteca/carpetas/resumen-de-carpeta"
import type { LoteDeLista, MaterialDeLote } from "@/lib/datos/lotes"

const LOTE = "10000000-2222-4333-8444-555555555555"
const AVANCE = { listos: 3, enProceso: 0, enEspera: 2, conProblemas: 0, total: 5 }

beforeEach(() => {
  cleanup()
  vi.clearAllMocks()
  for (const accion of Object.values(acciones)) accion.mockResolvedValue({ ok: true })
})

const botones = (extra: Partial<Parameters<typeof AccionesDeCarpeta>[0]> = {}) => (
  <AccionesDeCarpeta loteId={LOTE} estado="procesando" avance={AVANCE} porBorrar={2} pausa={null} {...extra} />
)
const boton = (name: string) => screen.getByRole("button", { name })

describe("AccionesDeCarpeta", () => {
  it("pauses in one tap and redraws the screen", async () => {
    render(botones())
    fireEvent.click(boton("Pausar"))
    await waitFor(() => expect(redibujar).toHaveBeenCalled())
    expect(acciones.pausarLoteAccion).toHaveBeenCalledWith(LOTE)
  })

  it("goes on in one tap, and keeps the focus on the button that changed", async () => {
    const { rerender } = render(botones())
    boton("Pausar").focus()
    rerender(botones({ estado: "pausado" }))
    expect(boton("Seguir")).toHaveFocus()
    fireEvent.click(boton("Seguir"))
    await waitFor(() => expect(acciones.seguirLoteAccion).toHaveBeenCalledWith(LOTE))
  })

  it("closes Seguir with the reason while Claude is paused", () => {
    render(botones({ estado: "pausado", pausa: "Sin saldo por ahora." }))
    expect(boton("Seguir")).toHaveAttribute("aria-disabled", "true")
    expect(boton("Seguir")).toHaveAccessibleDescription("Sin saldo por ahora.")
  })

  it("says why it could not", async () => {
    acciones.pausarLoteAccion.mockResolvedValue({ ok: false, error: "Esta carpeta ya no se puede pausar." })
    render(botones())
    fireEvent.click(boton("Pausar"))
    expect(await screen.findByText("Esta carpeta ya no se puede pausar.")).toBeInTheDocument()
  })

  it("asks before cancelling, with what goes and what stays, and undoes it", async () => {
    acciones.cancelarLoteAccion.mockResolvedValue({ ok: true, borrados: 2 })
    const { rerender } = render(botones())
    fireEvent.click(boton("Cancelar la carpeta"))
    expect(screen.getByText(/Borro los 2 materiales que no terminaron/)).toHaveTextContent("Los 3 listos se quedan")
    expect(acciones.cancelarLoteAccion).not.toHaveBeenCalled()
    fireEvent.click(boton("Sí, cancelar"))
    fireEvent.click(await screen.findByRole("button", { name: "Deshacer" }))
    rerender(botones({ estado: "cancelado" }))
    expect(await screen.findByText("La recuperé. Está en pausa: toca Seguir cuando quieras.")).toBeInTheDocument()
    expect(acciones.deshacerCancelacionAccion).toHaveBeenCalledWith(LOTE)
  })

  it("closes the question once cancelled, so undoing before the redraw does not leave it open", async () => {
    acciones.cancelarLoteAccion.mockResolvedValue({ ok: true, borrados: 2 })
    render(botones({ estado: "pausado" }))
    fireEvent.click(boton("Cancelar la carpeta"))
    fireEvent.click(boton("Sí, cancelar"))
    const deshacer = await screen.findByRole("button", { name: "Deshacer" })
    expect(screen.queryByRole("button", { name: "Sí, cancelar" })).toBeNull()
    await waitFor(() => expect(deshacer).toHaveFocus())
    fireEvent.click(deshacer)
    expect(await screen.findByText("La recuperé. Está en pausa: toca Seguir cuando quieras.")).toBeInTheDocument()
    expect(boton("Cancelar la carpeta")).toBeInTheDocument()
  })

  it("offers no undo when nothing was deleted", async () => {
    acciones.cancelarLoteAccion.mockResolvedValue({ ok: true, borrados: 0 })
    render(botones({ avance: { ...AVANCE, enEspera: 0, total: 3 }, porBorrar: 0 }))
    fireEvent.click(boton("Cancelar la carpeta"))
    fireEvent.click(boton("Sí, cancelar"))
    expect(await screen.findByText("Carpeta cancelada.")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Deshacer" })).toBeNull()
  })

  it("retries what failed after asking, only when something did", async () => {
    const { rerender } = render(botones({ estado: "terminado" }))
    expect(screen.queryByRole("button")).toBeNull()
    rerender(botones({ estado: "terminado", avance: { ...AVANCE, conProblemas: 2 } }))
    fireEvent.click(boton("Reintentar los que fallaron"))
    await act(async () => fireEvent.click(boton("Sí, reintentar")))
    expect(acciones.reintentarLoteAccion).toHaveBeenCalledWith(LOTE)
  })

  it("moves the focus to the title when the button she used goes away", async () => {
    const pantalla = (extra: Parameters<typeof botones>[0]) => (
      <>
        <h1 id={ID_DEL_TITULO_DE_CARPETA} tabIndex={-1}>
          Carpeta
        </h1>
        {botones(extra)}
      </>
    )
    // The notice of an earlier test hands its focus over in a timer.
    await new Promise((listo) => setTimeout(listo))
    const { rerender } = render(pantalla({ estado: "pausado" }))
    // Safari does not focus a tapped button: nothing was lost, so nothing moves.
    await act(async () => fireEvent.click(boton("Seguir")))
    rerender(pantalla({ estado: "procesando" }))
    expect(document.body).toHaveFocus()
    boton("Pausar").focus()
    rerender(pantalla({ estado: "terminado" }))
    expect(screen.getByRole("heading")).toHaveFocus()
  })
})

describe("CuentasDeCarpeta", () => {
  it("names each count and hides the problems when there are none", () => {
    const { rerender } = render(
      <CuentasDeCarpeta
        avance={AVANCE}
        gastado={0.03}
        estimado={{ min: 0.1, max: 0.2 }}
        notas={["1 no se pudo subir."]}
      />,
    )
    const cuenta = (nombre: string) => screen.getByText(nombre).closest("div")
    expect(cuenta("Listos")).toHaveTextContent("3 de 5")
    expect(cuenta("En espera")).toHaveTextContent("2")
    expect(screen.queryByText("Con problemas")).toBeNull()
    expect(screen.getByText(/US\$ 0,03 gastados/)).toBeInTheDocument()
    expect(screen.getByText("1 no se pudo subir.")).toBeInTheDocument()
    rerender(
      <CuentasDeCarpeta
        avance={{ ...AVANCE, conProblemas: 1 }}
        gastado={0}
        estimado={{ min: 0.1, max: 0.2 }}
        notas={[]}
      />,
    )
    expect(cuenta("Con problemas")).toHaveTextContent("1")
  })
})

const material = (extra: Partial<MaterialDeLote>): MaterialDeLote => ({
  id: "m1",
  titulo: "Taller de pausas",
  tipo: "documento",
  estado: "procesando",
  motivo_fallo: null,
  corrida_desde: null,
  reprocesado_en: null,
  ...extra,
})

describe("MaterialesDeCarpeta", () => {
  it("puts the ones with problems first, with the reason in her words", () => {
    render(
      <MaterialesDeCarpeta
        materiales={[
          material({ id: "a", titulo: "Uno", estado: "listo" }),
          material({ id: "b", titulo: "Dos", estado: "fallido", motivo_fallo: "El archivo no tiene texto." }),
          material({ id: "c", titulo: "Tres" }),
          material({ id: "d", titulo: "Cuatro", corrida_desde: "2026-12-29T12:00:00Z" }),
          material({ id: "e", titulo: null, motivo_fallo: MOTIVO_LOTE_EN_PAUSA }),
        ]}
      />,
    )
    const problemas = within(screen.getByRole("region", { name: "Con problemas" }))
    expect(problemas.getByRole("link", { name: "Dos" })).toHaveAttribute("href", "/biblioteca/materiales/b")
    expect(problemas.getByText("El archivo no tiene texto.")).toBeInTheDocument()
    const filas = within(screen.getByRole("region", { name: "Materiales" })).getAllByRole("listitem")
    expect(filas.map((fila) => fila.textContent)).toEqual([
      expect.stringContaining("Listo"),
      expect.stringContaining("En espera"),
      expect.stringContaining("Procesando"),
      expect.stringMatching(/Sin título.*En pausa/),
    ])
  })
})

describe("ResumenDeCarpeta", () => {
  const RESUMEN = {
    total: 12,
    sinTema: 2,
    temas: Array.from({ length: 10 }, (_, n) => ({ id: `t${n}`, nombre: `Tema ${n}`, ideas: 1, nuevo: n === 0 })),
    autores: [
      { id: "a1", nombre: "Ana", ideas: 11 },
      { id: null, nombre: "", ideas: 1 },
    ],
  }
  it("tells the ideas by topic and author, the new topics, and folds the long tail", () => {
    render(<ResumenDeCarpeta resumen={RESUMEN} />)
    expect(screen.getByRole("heading", { name: "Lo que dejó" })).toBeInTheDocument()
    expect(screen.getByText("12 ideas")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Tema 0" }).closest("li")).toHaveTextContent("Nuevo")
    expect(screen.getByRole("link", { name: "Tema 1" }).closest("li")).not.toHaveTextContent("Nuevo")
    expect(screen.getByText("Ver 2 temas más")).toBeInTheDocument()
    expect(screen.getByText(/2 ideas sin tema/)).toHaveTextContent(
      "Un tema se forma cuando varias ideas hablan de lo mismo.",
    )
    expect(screen.getByRole("link", { name: "Ana" })).toHaveAttribute("href", "/biblioteca/autores/a1")
    expect(screen.getByText("Autor por confirmar")).toBeInTheDocument()
  })

  it("says so when it left no ideas", () => {
    render(<ResumenDeCarpeta resumen={{ total: 0, sinTema: 0, temas: [], autores: [] }} />)
    expect(screen.getByText("Esta carpeta no dejó ideas.")).toBeInTheDocument()
  })
})

describe("ListaDeCarpetas", () => {
  const lote: LoteDeLista = {
    id: LOTE,
    autor: "Ana",
    creado_en: "2026-12-29T12:00:00Z",
    estado: "pausado",
    motivoDePausa: "coni",
    archivos: 5,
    repetidos: 0,
    sinSubir: 0,
    subidaCortada: false,
    estimado: { min: 0.1, max: 0.2 },
    avance: { ...AVANCE, conProblemas: 1 },
  }
  it("links each folder with its state and how far it got", () => {
    render(<ListaDeCarpetas carpetas={[lote]} ahora={Date.parse("2026-12-29T15:00:00Z")} />)
    const fila = screen.getByRole("link", { name: /Carpeta de Ana/ })
    expect(fila).toHaveAttribute("href", `/biblioteca/carpetas/${LOTE}`)
    expect(fila).toHaveTextContent("3 de 5 listos · 1 con problemas")
    expect(fila).toHaveTextContent("En pausa")
    expect(fila).toHaveTextContent("Hoy")
  })

  it("leads to upload one when there is none", () => {
    render(<ListaDeCarpetas carpetas={[]} ahora={0} />)
    expect(screen.getByRole("link", { name: "Subir una carpeta" })).toHaveAttribute("href", "/biblioteca/subir/carpeta")
  })
})
