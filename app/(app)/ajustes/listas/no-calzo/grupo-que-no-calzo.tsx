"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useId, useState } from "react"
import { CLASES_DE_CAMPO } from "@/app/(app)/biblioteca/campo"
import { Boton } from "@/components/ui/boton"
import { Casilla } from "@/components/ui/casilla"
import { ConfirmacionEnLinea } from "@/components/ui/confirmacion-en-linea"
import { LineaDeError } from "@/components/ui/linea-de-error"
import { useAccion } from "@/components/use-accion"
import { hrefDeAfirmacion } from "@/lib/dominio/biblioteca/etiquetas-de-afirmacion"
import {
  cuantasElegidas,
  detalleDeFila,
  etiquetaSugerida,
  type GrupoDeNoCalzo,
  preguntaDeAsignar,
  preguntaDeOtro,
  rutaDeLista,
  TEXTOS_DE_LISTAS,
  textoOtroEstaBien,
} from "@/lib/dominio/listas"
import { asignarOtrosAccion, cambiarListaAccion, confirmarOtrosAccion } from "../acciones"
import { FormularioDeValor, idDelBorradorDeValorNuevo } from "../formulario-de-valor"

type Modo = "crear" | "asignar" | "otro"

interface Propiedades {
  grupo: GrupoDeNoCalzo
  /** The active values of the group's list, for «Asignar a…». */
  opciones: readonly { valor: string; etiqueta: string }[]
  /** The list's draft revision when the page rendered (0 with none): «Crear valor» is refused on a changed draft. */
  revision: number
}

/**
 * Spec 6d: one list's otro or otra marks with their phrase and why. She chooses some and creates a value with them
 * (it goes to the draft and they move on publication), assigns them to an existing value at once, or keeps them.
 */
export function GrupoQueNoCalzo({ grupo, opciones, revision }: Propiedades) {
  const router = useRouter()
  const id = useId()
  const [elegidas, setElegidas] = useState<string[]>([])
  const [modo, setModo] = useState<Modo | null>(null)
  const [destino, setDestino] = useState("")
  const { pendiente, error, ejecutar, limpiarError } = useAccion()
  const lista = grupo.lista.lista
  const elegido = opciones.find((o) => o.valor === destino)

  function cerrar() {
    setModo(null)
    setDestino("")
    limpiarError()
  }
  function hecho() {
    setElegidas([])
    cerrar()
  }
  function elegir(marcaId: string, marcada: boolean) {
    setElegidas((actuales) => (marcada ? [...actuales, marcaId] : actuales.filter((m) => m !== marcaId)))
  }

  return (
    <section aria-labelledby={`${id}-titulo`} className="grid gap-3">
      <h2 id={`${id}-titulo`} className="text-cuerpo font-semibold text-tinta">
        {grupo.titulo}
      </h2>
      <ul className="grid gap-2 lg:grid-cols-2">
        {grupo.filas.map((f) => (
          <li key={f.marcaId} className="grid content-start gap-1 rounded-panel bg-piedra-alta px-3 pb-1">
            <Casilla
              etiqueta={f.frase ?? TEXTOS_DE_LISTAS.sinFrase}
              detalle={detalleDeFila(f)}
              marcada={elegidas.includes(f.marcaId)}
              deshabilitada={pendiente}
              alCambiar={(marcada) => elegir(f.marcaId, marcada)}
            />
            <Link
              href={hrefDeAfirmacion(f.afirmacionId)}
              aria-label={`${TEXTOS_DE_LISTAS.verLaIdea}: ${f.texto}`}
              className="inline-flex min-h-objetivo items-center justify-self-start text-meta font-semibold text-tinta underline underline-offset-4"
            >
              {TEXTOS_DE_LISTAS.verLaIdea}
            </Link>
          </li>
        ))}
      </ul>
      {elegidas.length > 0 ? (
        <div className="grid gap-3 rounded-panel bg-piedra-alta p-3">
          <p className="text-meta text-apagado" aria-live="polite">
            {cuantasElegidas(elegidas.length)}
          </p>
          {modo === null ? (
            <div className="flex flex-wrap gap-2">
              <Boton tamano="chico" onClick={() => setModo("crear")}>
                {TEXTOS_DE_LISTAS.crearValor}
              </Boton>
              <Boton variante="secundario" tamano="chico" onClick={() => setModo("asignar")}>
                {TEXTOS_DE_LISTAS.asignarA}
              </Boton>
              <Boton variante="callado" tamano="chico" onClick={() => setModo("otro")}>
                {textoOtroEstaBien(lista)}
              </Boton>
            </div>
          ) : null}
          {modo === "crear" ? (
            <FormularioDeValor
              titulo={TEXTOS_DE_LISTAS.crearValor}
              inicial={{
                etiqueta: etiquetaSugerida(grupo.filas.filter((f) => elegidas.includes(f.marcaId))),
                descripcion: "",
              }}
              conGrupos={lista === "emocion"}
              guardar={TEXTOS_DE_LISTAS.agregarACambios}
              pendiente={pendiente}
              error={error}
              idDelBorrador={idDelBorradorDeValorNuevo(grupo.lista.clave)}
              esNuevo
              alGuardar={(campos, alGuardarse) =>
                ejecutar(
                  () =>
                    cambiarListaAccion({
                      clave: grupo.lista.clave,
                      revision,
                      operacion: { accion: "agrega", ...campos, marcas: elegidas },
                    }),
                  () => {
                    alGuardarse()
                    router.push(rutaDeLista(grupo.lista.clave))
                  },
                )
              }
              alCerrar={cerrar}
            />
          ) : null}
          {modo === "asignar" ? (
            <div className="grid gap-2">
              <label htmlFor={`${id}-destino`} className="text-cuerpo font-semibold">
                {TEXTOS_DE_LISTAS.asignarA}
              </label>
              <select
                id={`${id}-destino`}
                className={CLASES_DE_CAMPO}
                value={destino}
                onChange={(evento) => setDestino(evento.target.value)}
              >
                <option value="">{TEXTOS_DE_LISTAS.eligeValor}</option>
                {opciones.map((o) => (
                  <option key={o.valor} value={o.valor}>
                    {o.etiqueta}
                  </option>
                ))}
              </select>
              {elegido ? (
                <ConfirmacionEnLinea
                  trato="neutro"
                  pregunta={preguntaDeAsignar(elegidas.length, elegido.etiqueta)}
                  confirmar={TEXTOS_DE_LISTAS.asignar}
                  volver={TEXTOS_DE_LISTAS.volver}
                  cargando={pendiente}
                  alConfirmar={() =>
                    ejecutar(() => asignarOtrosAccion({ marcas: elegidas, valor: elegido.valor }), hecho)
                  }
                  alVolver={cerrar}
                />
              ) : (
                <div>
                  <Boton variante="callado" tamano="chico" onClick={cerrar}>
                    {TEXTOS_DE_LISTAS.cerrar}
                  </Boton>
                </div>
              )}
            </div>
          ) : null}
          {modo === "otro" ? (
            <ConfirmacionEnLinea
              trato="neutro"
              pregunta={preguntaDeOtro(elegidas.length, lista)}
              confirmar={textoOtroEstaBien(lista)}
              volver={TEXTOS_DE_LISTAS.volver}
              cargando={pendiente}
              alConfirmar={() => ejecutar(() => confirmarOtrosAccion({ marcas: elegidas }), hecho)}
              alVolver={cerrar}
            />
          ) : null}
          {modo !== null && modo !== "crear" && error ? <LineaDeError>{error}</LineaDeError> : null}
        </div>
      ) : null}
    </section>
  )
}
