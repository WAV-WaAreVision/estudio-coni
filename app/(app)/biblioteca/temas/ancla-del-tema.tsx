"use client"

import { useRouter } from "next/navigation"
import { useCallback, useState, useTransition } from "react"
import { Aviso } from "@/components/ui/aviso"
import { clasesDeBoton } from "@/components/ui/clases-de-boton"
import { ERROR_GENERICO, ERROR_SESION_VENCIDA, type Resultado } from "@/lib/acciones/resultado"
import {
  limiteDeAnclas,
  lineaDeSeApaga,
  MAXIMO_DE_ANCLAS,
  type Peso,
  TEXTOS_DE_ANCLA,
} from "@/lib/dominio/interes-con-peso"
import { NOMBRE_DE_RED, type Red } from "@/lib/dominio/pilares"
import { RUTA_DE_INGRESO } from "@/lib/sesion/rutas"
import { anclarTemaAccion, soltarTemaAccion } from "../acciones"
import { MarcaDePeso } from "./marca-de-peso"

const ENLACE = clasesDeBoton({ variante: "callado", tamano: "chico", className: "w-fit" })

/**
 * Change 3c, under the interest buttons of the side panel and the topic page: «Anclar» / «Anclado» + «Soltar», the
 * notice at 10 anchors, and «Se está apagando…» for a fading «alto». Only for a topic rated in `red`. Not optimistic:
 * the refresh after the action brings the new state.
 */
export function AnclaDelTema({
  temaId,
  red,
  peso,
  anclasEnRed,
  ahora,
}: {
  temaId: string
  red: Red
  peso: Peso | null
  anclasEnRed: number
  /** The server's clock at render, so the months match between server and browser. */
  ahora: number
}) {
  const router = useRouter()
  const [ocupado, empezar] = useTransition()
  const [error, setError] = useState<string | null>(null)
  // Stable, or the toast's timer would start again on every render.
  const cerrarError = useCallback(() => setError(null), [])
  if (!peso) return null

  function cambiar(accion: (t: { temaId: string; red: Red }) => Promise<Resultado>) {
    // aria-disabled, not disabled: a disabled button drops her focus while the action runs.
    if (ocupado) return
    setError(null)
    empezar(async () => {
      let resultado: Resultado
      try {
        resultado = await accion({ temaId, red })
      } catch (fallo) {
        console.error("No pude anclar ni soltar el tema", fallo)
        resultado = { ok: false, error: ERROR_GENERICO }
      }
      if (resultado.ok) return
      if (resultado.error === ERROR_SESION_VENCIDA) {
        router.push(RUTA_DE_INGRESO)
        return
      }
      setError(resultado.error === ERROR_GENERICO ? TEXTOS_DE_ANCLA.noPude : resultado.error)
    })
  }

  const enRed = ` en ${NOMBRE_DE_RED[red]}`
  // One button in a fixed place, whose word follows the anchor: anchoring or releasing keeps her focus on it.
  const texto = peso.anclado ? TEXTOS_DE_ANCLA.soltar : TEXTOS_DE_ANCLA.anclar
  const enElLimite = !peso.anclado && anclasEnRed >= MAXIMO_DE_ANCLAS
  return (
    <div className="grid gap-1.5">
      {peso.seApaga ? <p className="text-meta text-apagado">{lineaDeSeApaga(peso.renovadoEn, ahora)}</p> : null}
      <div className="flex flex-wrap items-center gap-3">
        <MarcaDePeso peso={peso.anclado ? peso : null} />
        {enElLimite ? (
          <p className="text-meta text-apagado">{limiteDeAnclas(red)}</p>
        ) : (
          <button
            type="button"
            aria-disabled={ocupado || undefined}
            aria-label={`${texto}${enRed}`}
            onClick={() => cambiar(peso.anclado ? soltarTemaAccion : anclarTemaAccion)}
            className={ENLACE}
          >
            {texto}
          </button>
        )}
      </div>
      {error ? <Aviso mensaje={error} alCerrar={cerrarError} /> : null}
    </div>
  )
}
