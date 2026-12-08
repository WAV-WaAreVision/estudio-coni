"use client"

import Link from "next/link"
import { useCallback, useId, useRef, useState } from "react"
import { BorradorRecuperado } from "@/components/borrador-recuperado"
import { Aviso } from "@/components/ui/aviso"
import { Boton } from "@/components/ui/boton"
import { LineaDeBloqueo } from "@/components/ui/linea-de-bloqueo"
import { LineaDeError } from "@/components/ui/linea-de-error"
import { useAccion } from "@/components/use-accion"
import { useBorrador } from "@/components/use-borrador"
import type { OpcionDelTaller } from "@/lib/datos/taller"
import {
  MOTIVOS_DE_DESCARTE,
  type MotivoDeDescarte,
  NOMBRE_DE_ENFOQUE,
  NOMBRE_DE_FORMATO,
  NOMBRE_DE_MOTIVO,
  NOMBRE_DE_RED,
} from "@/lib/dominio/taller/seleccion"
import { deshacerAccion, reaccionarAccion } from "../acciones"

const NIVEL = { alto: "Respaldo fuerte", medio: "Respaldo medio", debil: "Respaldo débil" } as const
/** Mirrors the action's limit (`Reaccion.gancho` in acciones.ts). */
const LARGO_DEL_GANCHO = 400

type Reaccion = {
  reaccion: "guardada" | "descartada" | null
  motivo: MotivoDeDescarte | null
  /** Saved here with the hook she edited: the bank keeps hers, not Claude's. */
  conSuGancho?: boolean
}

/**
 * One option of a round. Her reaction shows on the card as soon as the server answers, without waiting for the
 * screen's redraw; the toast keeps «Deshacer» for its 8 s (the server allows 20 s, spec amendment 5).
 */
export function TarjetaDeOpcion({ opcion }: { opcion: OpcionDelTaller }) {
  const { pendiente, error, ejecutar } = useAccion()
  const deshacerla = useAccion()
  const [editando, setEditando] = useState(false)
  const [descartando, setDescartando] = useState(false)
  const [gancho, setGancho] = useState(opcion.gancho)
  const [aviso, setAviso] = useState<string | null>(null)
  // What she did here, until the server's own data catches up; null while the card follows the server.
  const [local, setLocal] = useState<Reaccion | null>(null)
  const caja = useRef<HTMLTextAreaElement>(null)
  const idDelVacio = useId()
  const borrador = useBorrador({ campo: "taller-gancho", id: opcion.id, valor: gancho, guardado: opcion.gancho, caja })

  const actual: Reaccion = local ?? { reaccion: opcion.reaccion, motivo: opcion.motivoDescarte }
  const ganchoLimpio = gancho.trim()
  const vacio = ganchoLimpio === ""
  const cerrarAviso = useCallback(() => setAviso(null), [])

  const reaccionar = (reaccion: "guardada" | "descartada", motivo: MotivoDeDescarte | null) => {
    const suGancho = reaccion === "guardada" && ganchoLimpio !== opcion.gancho ? ganchoLimpio : null
    ejecutar(
      () => reaccionarAccion({ opcionId: opcion.id, reaccion, motivo, gancho: suGancho }),
      () => {
        // Either answer closes the box: a draft left behind would come back on the card after an undo.
        borrador.limpiar()
        setDescartando(false)
        setEditando(false)
        setLocal({ reaccion, motivo, conSuGancho: suGancho !== null })
        setAviso(reaccion === "guardada" ? "Guardada en tu banco." : "Descartada.")
      },
    )
  }

  const deshacer = () =>
    deshacerla.ejecutar(
      () => deshacerAccion({ opcionId: opcion.id }),
      () => {
        setLocal({ reaccion: null, motivo: null })
        setAviso(null)
      },
      () => setAviso(null),
    )

  return (
    <article className="grid h-full content-start gap-3 rounded-panel bg-piedra p-5 shadow-relieve-alto">
      <div className="grid gap-0.5">
        <p className="text-meta font-semibold text-apagado">{NOMBRE_DE_ENFOQUE[opcion.enfoque]}</p>
        <p className="text-meta font-medium text-tinta">
          {NOMBRE_DE_RED[opcion.red]} · {NOMBRE_DE_FORMATO[opcion.formato]}
        </p>
      </div>
      {editando ? (
        <label className="grid gap-1.5">
          <span className="text-cuerpo font-semibold">Gancho</span>
          <textarea
            ref={caja}
            value={gancho}
            onChange={(evento) => setGancho(evento.target.value)}
            rows={3}
            maxLength={LARGO_DEL_GANCHO}
            aria-describedby={vacio ? idDelVacio : undefined}
            className="campo w-full text-cuerpo"
          />
        </label>
      ) : (
        <h3 className="text-pieza text-balance">{gancho}</h3>
      )}
      {borrador.recuperado && actual.reaccion === null ? (
        <BorradorRecuperado
          recuperado={borrador.recuperado}
          alUsar={() => {
            setGancho(borrador.usar())
            setEditando(true)
          }}
          alDescartar={borrador.descartar}
        />
      ) : null}
      <p className="text-cuerpo">{opcion.desarrollo}</p>
      <div className="grid gap-1 border-t border-hilo pt-3">
        <p className="text-meta font-semibold text-apagado">{NIVEL[opcion.nivelEvidencia]}</p>
        <ul className="grid gap-1">
          {opcion.respaldo.map((r) => (
            <li key={r.afirmacionId} className="text-meta text-tinta">
              {r.autor ? `${r.autor}: ${r.texto}` : r.texto}
            </li>
          ))}
        </ul>
        {opcion.advertencias.map((a) => (
          <p key={a} className="text-meta text-apagado">
            {a}
          </p>
        ))}
      </div>

      {actual.reaccion === "guardada" ? (
        <div className="grid gap-1">
          <p className="text-cuerpo font-semibold">
            Guardada en tu banco.{" "}
            <Link href="/ideas" className="underline decoration-1 underline-offset-4">
              Ver tus ideas
            </Link>
          </p>
          {actual.conSuGancho ? <p className="text-meta text-apagado">Guardada con tu gancho.</p> : null}
        </div>
      ) : actual.reaccion === "descartada" && actual.motivo !== null ? (
        <p className="text-cuerpo text-apagado">Descartada: {NOMBRE_DE_MOTIVO[actual.motivo]}</p>
      ) : descartando ? (
        <fieldset className="grid gap-2">
          <legend className="mb-2 text-cuerpo font-semibold">¿Por qué la descartas?</legend>
          <div className="flex flex-wrap gap-2">
            {MOTIVOS_DE_DESCARTE.map((m) => (
              <Boton
                key={m}
                variante="secundario"
                tamano="chico"
                cargando={pendiente}
                onClick={() => reaccionar("descartada", m)}
              >
                {NOMBRE_DE_MOTIVO[m]}
              </Boton>
            ))}
            <Boton variante="callado" tamano="chico" onClick={() => setDescartando(false)}>
              Volver
            </Boton>
          </div>
        </fieldset>
      ) : (
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Boton
              variante="secundario"
              tamano="chico"
              cargando={pendiente}
              deshabilitado={vacio}
              aria-describedby={vacio ? idDelVacio : undefined}
              onClick={() => reaccionar("guardada", null)}
            >
              Guardar en el banco
            </Boton>
            {editando ? null : (
              <Boton variante="callado" tamano="chico" onClick={() => setEditando(true)}>
                Editar el gancho
              </Boton>
            )}
            <Boton variante="callado" tamano="chico" onClick={() => setDescartando(true)}>
              Descartar
            </Boton>
          </div>
          {vacio ? <LineaDeBloqueo id={idDelVacio}>Escribe un gancho antes de guardarla.</LineaDeBloqueo> : null}
        </div>
      )}
      {error ? <LineaDeError>{error}</LineaDeError> : null}
      {deshacerla.error ? <LineaDeError>{deshacerla.error}</LineaDeError> : null}
      {aviso ? (
        <Aviso mensaje={aviso} alCerrar={cerrarAviso} alDeshacer={deshacer} deshaciendo={deshacerla.pendiente} />
      ) : null}
    </article>
  )
}
