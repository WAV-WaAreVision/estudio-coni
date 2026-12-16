"use client"

import { useRouter } from "next/navigation"
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react"
import { Aviso } from "@/components/ui/aviso"
import { ERROR_GENERICO, ERROR_SESION_VENCIDA, type Resultado } from "@/lib/acciones/resultado"
import { ID_DEL_TITULO_DE_LA_LISTA } from "@/lib/dominio/biblioteca/borrado"
import {
  anuncioDeInteres,
  type NivelDeInteres,
  NO_PUDE_GUARDAR_LA_CALIFICACION,
  TEMA_NO_DISPONIBLE,
} from "@/lib/dominio/interes"
import type { Red } from "@/lib/dominio/pilares"
import { RUTA_DE_INGRESO } from "@/lib/sesion/rutas"
import { calificarTemaAccion } from "../acciones"

export interface DestinoDeInteres {
  temaId: string
  red: Red
}

/** A toast about her interest; `deshacer` is the rating to write back, captured when she removed it. */
export interface AvisoDeInteres {
  texto: string
  deshacer?: DestinoDeInteres & { nivel: NivelDeInteres }
}

interface Host {
  avisar: (aviso: AvisoDeInteres) => void
  /** She rated that topic in that network again: its undo no longer applies. */
  olvidar: (destino: DestinoDeInteres) => void
  /** What a tap did, said by the list: the row may leave before its own region could speak. */
  anunciar: (texto: string) => void
  /** A control that held her focus is leaving the list (a filter dropped its row). */
  soltoElFoco: () => void
}

const Contexto = createContext<Host | null>(null)

/** The list's host, or null where each control keeps its own toast (the topic page). */
export const useAvisosDeInteres = () => useContext(Contexto)

interface Mostrado extends AvisoDeInteres {
  id: number
  deshaciendo: boolean
}

const esDe = (aviso: Mostrado | null, { temaId, red }: DestinoDeInteres) =>
  aviso?.deshacer?.temaId === temaId && aviso.deshacer.red === red

/** Focus that fell to <body> goes to the list's heading; focus she put somewhere else stays there. */
function rescatarElFoco() {
  const activo = document.activeElement
  if (activo !== null && activo !== document.body) return
  document.getElementById(ID_DEL_TITULO_DE_LA_LISTA)?.focus()
}

/**
 * Change 3a: the one toast of the Temas list. A filter on «Interés» drops the row she just rated, and opening another
 * topic or network reuses the controls, so the toast and its «Deshacer» live here and write what was captured.
 */
export function AvisosDeInteres({ children }: { children: ReactNode }) {
  const router = useRouter()
  const [, empezar] = useTransition()
  const [aviso, setAviso] = useState<Mostrado | null>(null)
  // `vuelta` gives the same words (the same level on another topic) a new node, so the atomic region speaks again.
  const [anuncio, setAnuncio] = useState({ texto: "", vuelta: 0 })
  // Never reused: an undo on its way only touches the toast it came from.
  const ultimoId = useRef(0)

  const avisar = useCallback((nuevo: AvisoDeInteres) => {
    ultimoId.current += 1
    setAviso({ ...nuevo, id: ultimoId.current, deshaciendo: false })
  }, [])
  const olvidar = useCallback((destino: DestinoDeInteres) => {
    setAviso((actual) => (esDe(actual, destino) && !actual?.deshaciendo ? null : actual))
  }, [])
  const anunciar = useCallback((texto: string) => {
    setAnuncio((anterior) => ({ texto, vuelta: anterior.vuelta + 1 }))
  }, [])
  // The row leaves the document after its cleanup runs: look once it is gone, and never after the list itself left.
  // A layout effect clears `montado` in the same commit that leaves the route, before the look below can run.
  const montado = useRef(true)
  useLayoutEffect(() => {
    montado.current = true
    return () => {
      montado.current = false
    }
  }, [])
  const soltoElFoco = useCallback(() => {
    setTimeout(() => {
      if (montado.current) rescatarElFoco()
    }, 0)
  }, [])
  const host = useMemo(() => ({ avisar, olvidar, anunciar, soltoElFoco }), [avisar, olvidar, anunciar, soltoElFoco])
  const cerrar = useCallback(() => setAviso(null), [])

  function deshacer(id: number, { temaId, red, nivel }: NonNullable<AvisoDeInteres["deshacer"]>) {
    const delMismo = (cambio: (actual: Mostrado) => Mostrado | null) =>
      setAviso((actual) => (actual?.id === id ? cambio(actual) : actual))
    delMismo((actual) => ({ ...actual, deshaciendo: true }))
    empezar(async () => {
      let resultado: Resultado
      try {
        resultado = await calificarTemaAccion({ temaId, red, nivel })
      } catch (fallo) {
        console.error("No pude deshacer la calificación", fallo)
        resultado = { ok: false, error: ERROR_GENERICO }
      }
      if (resultado.ok) {
        delMismo(() => null)
        anunciar(anuncioDeInteres(red, nivel))
        return
      }
      if (resultado.error === ERROR_SESION_VENCIDA) {
        delMismo(() => null)
        router.push(RUTA_DE_INGRESO)
        return
      }
      // The topic left: nothing to undo. Anything else: «Deshacer» stays, focused, to try again.
      const sinTema = resultado.error === TEMA_NO_DISPONIBLE
      delMismo((actual) => ({
        ...actual,
        texto: sinTema ? TEMA_NO_DISPONIBLE : NO_PUDE_GUARDAR_LA_CALIFICACION,
        deshacer: sinTema ? undefined : actual.deshacer,
        deshaciendo: false,
      }))
    })
  }

  const conDeshacer = aviso?.deshacer
  // «Deshacer» held her focus; when it goes (undone, the 8 s ran out, the topic left) the focus would fall to <body>.
  // Same rule as `AvisoDeBorrado`: it goes to the list's heading, unless she already moved it elsewhere.
  const hayDeshacer = conDeshacer !== undefined
  const habiaDeshacer = useRef(false)
  useEffect(() => {
    if (hayDeshacer) {
      habiaDeshacer.current = true
      return
    }
    if (!habiaDeshacer.current) return
    habiaDeshacer.current = false
    rescatarElFoco()
  }, [hayDeshacer])

  return (
    <Contexto value={host}>
      {children}
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        <span key={anuncio.vuelta}>{anuncio.texto}</span>
      </p>
      {aviso ? (
        <Aviso
          key={aviso.id}
          mensaje={aviso.texto}
          alCerrar={cerrar}
          enfocarDeshacer={conDeshacer !== undefined}
          deshaciendo={conDeshacer ? aviso.deshaciendo : undefined}
          alDeshacer={conDeshacer ? () => deshacer(aviso.id, conDeshacer) : undefined}
        />
      ) : null}
    </Contexto>
  )
}
