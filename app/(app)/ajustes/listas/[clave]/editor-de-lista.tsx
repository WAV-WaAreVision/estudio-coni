"use client"

import { useId, useState } from "react"
import { CLASES_DE_CAMPO } from "@/app/(app)/biblioteca/campo"
import { Boton } from "@/components/ui/boton"
import { ConfirmacionEnLinea } from "@/components/ui/confirmacion-en-linea"
import { LineaDeError } from "@/components/ui/linea-de-error"
import { useAccion } from "@/components/use-accion"
import {
  type ClaveDeLista,
  etiquetaDeFusion,
  lineaDeUsos,
  type Operacion,
  preguntaDeFusion,
  preguntaDeRetiro,
  TEXTOS_DE_LISTAS,
  type ValorEnPantalla,
  type VistaDeLista,
} from "@/lib/dominio/listas"
import type { Lista } from "@/lib/dominio/vocabulario"
import { cn } from "@/lib/utils"
import { cambiarListaAccion } from "../acciones"
import { FormularioDeValor, idDelBorradorDeValorNuevo } from "../formulario-de-valor"

type Modo = "editar" | "retirar" | "fusionar"
type Abierto = { valor: string; modo: Modo } | "agregar" | null

interface Propiedades {
  clave: ClaveDeLista
  /** What a retirement keeps depends on the list: marks reach the weekly batch, the rest does not. */
  lista: Lista
  /** The shown draft's revision (0 with none): the database refuses an edit built on a draft that changed since. */
  revision: number
  vista: VistaDeLista
  conGrupos: boolean
  admiteNuevos: boolean
}

/**
 * Spec 6d: the list's values (the draft's when there is one) with Editar, Retirar and Fusionar con…, and «Agregar
 * valor». Every action goes to the draft; one panel open at a time; the refreshed page brings the new draft.
 */
export function EditorDeLista({ clave, lista, revision, vista, conGrupos, admiteNuevos }: Propiedades) {
  const [abierto, setAbierto] = useState<Abierto>(null)
  const { pendiente, error, ejecutar, limpiarError } = useAccion()

  function cerrar() {
    setAbierto(null)
    limpiarError()
  }
  function abrir(siguiente: Abierto) {
    limpiarError()
    setAbierto(siguiente)
  }
  const guardar = (operacion: Operacion, alGuardarse?: () => void) =>
    ejecutar(
      () => cambiarListaAccion({ clave, revision, operacion }),
      () => {
        alGuardarse?.()
        cerrar()
      },
    )

  const fila = (v: ValorEnPantalla) => (
    <FilaDeValor
      key={v.valor}
      clave={clave}
      lista={lista}
      valor={v}
      modo={abierto !== null && abierto !== "agregar" && abierto.valor === v.valor ? abierto.modo : null}
      destinos={vista.destinos}
      conGrupos={conGrupos}
      pendiente={pendiente}
      error={error}
      alAbrir={(modo) => abrir({ valor: v.valor, modo })}
      alCerrar={cerrar}
      alGuardar={guardar}
    />
  )

  return (
    <div className="grid gap-6">
      {vista.grupos.map((grupo) => (
        <section
          key={grupo.titulo ?? "valores"}
          aria-label={grupo.titulo ?? TEXTOS_DE_LISTAS.valores}
          className="grid gap-2"
        >
          {grupo.titulo ? <h2 className="text-meta font-semibold text-apagado">{grupo.titulo}</h2> : null}
          <ul className="grid gap-2 lg:grid-cols-2">{grupo.valores.map(fila)}</ul>
        </section>
      ))}
      {admiteNuevos ? (
        abierto === "agregar" ? (
          <div className="rounded-panel bg-piedra-alta p-3">
            <FormularioDeValor
              titulo={TEXTOS_DE_LISTAS.agregar}
              inicial={{ etiqueta: "", descripcion: "" }}
              conGrupos={conGrupos}
              guardar={TEXTOS_DE_LISTAS.agregarACambios}
              pendiente={pendiente}
              error={error}
              idDelBorrador={idDelBorradorDeValorNuevo(clave)}
              esNuevo
              alGuardar={(campos, alGuardarse) => guardar({ accion: "agrega", ...campos }, alGuardarse)}
              alCerrar={cerrar}
            />
          </div>
        ) : (
          <div>
            <Boton variante="secundario" tamano="chico" onClick={() => abrir("agregar")}>
              {TEXTOS_DE_LISTAS.agregar}
            </Boton>
          </div>
        )
      ) : null}
      {vista.retirados.length > 0 ? (
        <section aria-label={TEXTOS_DE_LISTAS.retirados} className="grid gap-2">
          <h2 className="text-meta font-semibold text-apagado">{TEXTOS_DE_LISTAS.retirados}</h2>
          <ul className="grid gap-2 lg:grid-cols-2">{vista.retirados.map(fila)}</ul>
        </section>
      ) : null}
    </div>
  )
}

interface PropiedadesDeFila {
  clave: ClaveDeLista
  lista: Lista
  valor: ValorEnPantalla
  modo: Modo | null
  destinos: VistaDeLista["destinos"]
  conGrupos: boolean
  pendiente: boolean
  error: string | null
  alAbrir: (modo: Modo) => void
  alCerrar: () => void
  alGuardar: (operacion: Operacion, alGuardarse?: () => void) => void
}

function FilaDeValor({
  clave,
  lista,
  valor: v,
  modo,
  destinos,
  conGrupos,
  pendiente,
  error,
  alAbrir,
  alCerrar,
  alGuardar,
}: PropiedadesDeFila) {
  const otros = destinos.filter((d) => d.valor !== v.valor)
  return (
    <li className="grid content-start gap-2 rounded-panel bg-piedra-alta p-3">
      <div className="grid min-w-0 gap-0.5">
        <span className={cn("text-cuerpo font-semibold", v.activo ? "text-tinta" : "text-apagado")}>{v.etiqueta}</span>
        {v.descripcion ? <span className="text-meta text-tinta">{v.descripcion}</span> : null}
        <span className="text-meta text-apagado">{lineaDeUsos(v)}</span>
        {v.insignia ? <span className="text-meta font-semibold text-apagado">{v.insignia}</span> : null}
      </div>
      {v.activo && modo === null ? (
        <div className="flex flex-wrap gap-2">
          <Boton variante="callado" tamano="chico" onClick={() => alAbrir("editar")}>
            {TEXTOS_DE_LISTAS.editar}
          </Boton>
          {v.protegido ? null : (
            <>
              <Boton variante="callado" tamano="chico" onClick={() => alAbrir("retirar")}>
                {TEXTOS_DE_LISTAS.retirar}
              </Boton>
              {otros.length > 0 ? (
                <Boton variante="callado" tamano="chico" onClick={() => alAbrir("fusionar")}>
                  {TEXTOS_DE_LISTAS.fusionar}
                </Boton>
              ) : null}
            </>
          )}
        </div>
      ) : null}
      {modo === "editar" ? (
        <FormularioDeValor
          titulo={`${TEXTOS_DE_LISTAS.editar} ${v.etiqueta}`}
          inicial={{
            etiqueta: v.etiqueta,
            descripcion: v.descripcion ?? "",
            ...(v.grupo ? { grupo: v.grupo } : {}),
            ...(v.activacion ? { activacion: v.activacion } : {}),
          }}
          conGrupos={conGrupos}
          guardar={TEXTOS_DE_LISTAS.guardarEnCambios}
          pendiente={pendiente}
          error={error}
          idDelBorrador={`${clave}:${v.valor}`}
          esNuevo={false}
          alGuardar={(campos, alGuardarse) => alGuardar({ accion: "edita", valor: v.valor, ...campos }, alGuardarse)}
          alCerrar={alCerrar}
        />
      ) : null}
      {modo === "retirar" ? (
        <ConfirmacionEnLinea
          trato="neutro"
          pregunta={preguntaDeRetiro(lista, v.etiqueta, v.usos)}
          confirmar={TEXTOS_DE_LISTAS.retirar}
          volver={TEXTOS_DE_LISTAS.volver}
          cargando={pendiente}
          alConfirmar={() => alGuardar({ accion: "retira", valor: v.valor })}
          alVolver={alCerrar}
        />
      ) : null}
      {modo === "fusionar" ? (
        <ElegirDestino
          origen={v}
          destinos={otros}
          pendiente={pendiente}
          alConfirmar={(destino) => alGuardar({ accion: "fusiona", valor: v.valor, destino })}
          alVolver={alCerrar}
        />
      ) : null}
      {modo !== null && modo !== "editar" && error ? <LineaDeError>{error}</LineaDeError> : null}
    </li>
  )
}

function ElegirDestino({
  origen,
  destinos,
  pendiente,
  alConfirmar,
  alVolver,
}: {
  origen: ValorEnPantalla
  destinos: VistaDeLista["destinos"]
  pendiente: boolean
  alConfirmar: (destino: string) => void
  alVolver: () => void
}) {
  const id = useId()
  const [destino, setDestino] = useState("")
  const elegido = destinos.find((d) => d.valor === destino)
  return (
    <div className="grid gap-2 border-t border-hilo pt-3">
      <label htmlFor={id} className="text-cuerpo font-semibold">
        {etiquetaDeFusion(origen.etiqueta)}
      </label>
      <select
        id={id}
        className={CLASES_DE_CAMPO}
        value={destino}
        onChange={(evento) => setDestino(evento.target.value)}
      >
        <option value="">{TEXTOS_DE_LISTAS.eligeValor}</option>
        {destinos.map((d) => (
          <option key={d.valor} value={d.valor}>
            {d.etiqueta}
          </option>
        ))}
      </select>
      {elegido ? (
        <ConfirmacionEnLinea
          trato="neutro"
          pregunta={preguntaDeFusion(origen.etiqueta, elegido.etiqueta, origen.usos)}
          confirmar={TEXTOS_DE_LISTAS.confirmarFusion}
          volver={TEXTOS_DE_LISTAS.volver}
          cargando={pendiente}
          alConfirmar={() => alConfirmar(elegido.valor)}
          alVolver={alVolver}
        />
      ) : (
        <div>
          <Boton variante="callado" tamano="chico" onClick={alVolver}>
            {TEXTOS_DE_LISTAS.cerrar}
          </Boton>
        </div>
      )}
    </div>
  )
}
