"use client"

import { useEffect, useId, useRef, useState } from "react"
import { FilaParaEscuchar } from "@/components/escuchar"
import { Boton } from "@/components/ui/boton"
import { Eleccion } from "@/components/ui/filas"
import { LineaDeError } from "@/components/ui/linea-de-error"
import { useAccion } from "@/components/use-accion"
import type { AutorDeLista } from "@/lib/dominio/biblioteca/autores"
import { reloj } from "@/lib/dominio/biblioteca/minutos-faltantes"
import {
  ETIQUETA_DE_ROL_DE_VOZ,
  esPorConfirmar,
  minutoDe,
  ROLES_ELEGIBLES,
  type RolDeVoz,
  textoDeVocesPorConfirmar,
  type VozDelMaterial,
} from "@/lib/dominio/biblioteca/voces"
import { enlaceAlSegundo } from "@/lib/dominio/biblioteca/youtube"
import type { MomentoParaEscuchar } from "@/lib/dominio/escuchar"
import { confirmarVozAccion, crearAutorAccion } from "../../acciones"
import { SelectorDeAutor } from "../../selector-de-autor"

const ELIGE_QUIEN_HABLA = "Elige quién habla en esta voz."

interface Propiedades {
  /** By first appearance in the recording. */
  voces: VozDelMaterial[]
  autores: AutorDeLista[]
  /** The material's link: a YouTube video lets her listen where a voice whose name was read on screen starts. */
  video: string | null
}

/** Who speaks in a recording (5b-2): confirm the proposed name in one tap, or change author and role. */
export function VocesDelMaterial({ voces, autores, video }: Propiedades) {
  const id = useId()
  // Confirmed here before the refreshed page says so; a refusal takes the voice out again.
  const [confirmadas, setConfirmadas] = useState<ReadonlySet<string>>(new Set())
  if (voces.length === 0) return null

  const vistas = voces.map((voz) => (confirmadas.has(voz.id) ? { ...voz, estado: "confirmada" as const } : voz))
  const porConfirmar = vistas.filter(esPorConfirmar).length
  const marcar = (vozId: string, confirmada: boolean) =>
    setConfirmadas((antes) => {
      const despues = new Set(antes)
      if (confirmada) despues.add(vozId)
      else despues.delete(vozId)
      return despues
    })

  return (
    <section aria-labelledby={`${id}-titulo`} className="grid gap-2">
      <h2 id={`${id}-titulo`} className="text-cuerpo font-semibold">
        Voces
      </h2>
      {porConfirmar > 0 ? <p className="text-meta text-apagado">{textoDeVocesPorConfirmar(porConfirmar)}</p> : null}
      <ul className="grid gap-3">
        {vistas.map((voz) => (
          <FilaDeVoz
            key={voz.id}
            voz={voz}
            autores={autores}
            video={video}
            alConfirmar={() => marcar(voz.id, true)}
            alRevertir={() => marcar(voz.id, false)}
          />
        ))}
      </ul>
    </section>
  )
}

export function FilaDeVoz({
  voz,
  autores,
  video,
  material = null,
  momento = null,
  alConfirmar,
  alRevertir,
}: {
  voz: VozDelMaterial
  autores: AutorDeLista[]
  video: string | null
  /** The review page (5d-3) names the material the voice was heard in; the material's own page does not. */
  material?: string | null
  /** «Escuchar» at the phrase where the voice was introduced (5d-3). */
  momento?: MomentoParaEscuchar | null
  alConfirmar: () => void
  alRevertir: () => void
}) {
  // The detail mounts a phone copy and a computer copy: each needs ids of its own.
  const id = useId()
  const [editando, setEditando] = useState(false)
  const [autorId, setAutorId] = useState(voz.autorId ?? "")
  const [rol, setRol] = useState<RolDeVoz>(voz.rol)
  const [problema, setProblema] = useState<string | null>(null)
  const [enfocar, setEnfocar] = useState<"editor" | "cambiar" | null>(null)
  const editor = useRef<HTMLFieldSetElement>(null)
  const cambiar = useRef<HTMLButtonElement>(null)
  const confirmacion = useAccion()
  const edicion = useAccion()

  // The element to focus only exists after the render that shows it.
  useEffect(() => {
    const destino =
      enfocar === "editor" && editando ? editor.current : enfocar === "cambiar" && !editando ? cambiar.current : null
    if (!destino) return
    destino.focus()
    setEnfocar(null)
  }, [enfocar, editando])

  function confirmar() {
    alConfirmar()
    confirmacion.ejecutar(
      () =>
        confirmarVozAccion({
          vozId: voz.id,
          autor: voz.autorId ? { id: voz.autorId } : { nombre: voz.nombre },
          rol: voz.rol,
        }),
      undefined,
      alRevertir,
    )
  }

  function abrir() {
    confirmacion.limpiarError()
    setAutorId(voz.autorId ?? "")
    setRol(voz.rol)
    setProblema(null)
    setEditando(true)
    setEnfocar("editor")
  }

  function cerrar() {
    edicion.limpiarError()
    setProblema(null)
    setEditando(false)
    setEnfocar("cambiar")
  }

  function guardar() {
    edicion.limpiarError()
    const publico = rol === "publico"
    if (!publico && autorId === "") {
      setProblema(ELIGE_QUIEN_HABLA)
      return
    }
    setProblema(null)
    edicion.ejecutar(() => confirmarVozAccion({ vozId: voz.id, autor: publico ? null : { id: autorId }, rol }), cerrar)
  }

  const detalle = `${ETIQUETA_DE_ROL_DE_VOZ[voz.rol]} · ${voz.afirmaciones === 1 ? "1 idea" : `${voz.afirmaciones} ideas`} · ${
    voz.estado === "confirmada" ? "Confirmada" : "Por confirmar"
  }`
  const pendiente = confirmacion.pendiente || edicion.pendiente

  return (
    <li className="grid gap-2 rounded-panel bg-piedra p-4 shadow-relieve">
      <p className="text-cuerpo font-semibold text-tinta">{voz.nombre}</p>
      <p className="text-meta text-apagado">{detalle}</p>
      {material ? <p className="text-meta text-apagado">{material}</p> : null}
      {voz.frase ? (
        <p className="text-meta text-apagado">
          {voz.segundo !== null ? `«${voz.frase}» · ${minutoDe(voz.segundo)}` : `«${voz.frase}»`}
        </p>
      ) : null}
      {momento ? <FilaParaEscuchar clave={voz.id} momento={momento} /> : null}
      {voz.origenDelNombre === "pantalla" && voz.nombre === voz.nombrePropuesto ? (
        <TomadoDelVideo video={video} segundo={voz.primerSegundo} />
      ) : null}
      {voz.origenDelNombre === "descripcion" && voz.nombre === voz.nombrePropuesto ? (
        <p className="text-meta text-apagado">Nombre tomado de la descripción del video</p>
      ) : null}
      {voz.ideasDescartadas && voz.rol !== "publico" ? (
        <p className="text-meta text-apagado">Sus ideas no se guardaron. Reprocesa el material para recuperarlas.</p>
      ) : null}
      {confirmacion.error ? <LineaDeError>{confirmacion.error}</LineaDeError> : null}
      {editando ? (
        <fieldset
          ref={editor}
          tabIndex={-1}
          aria-label="Quién habla en esta voz"
          className="grid gap-4 rounded-panel bg-piedra-alta p-4 outline-none"
        >
          <fieldset className="elecciones grid">
            <legend className="text-cuerpo font-semibold">Qué hace en la grabación</legend>
            {ROLES_ELEGIBLES.map((opcion) => (
              <Eleccion
                key={opcion}
                nombre={`${id}-rol`}
                valor={opcion}
                elegido={rol === opcion}
                etiqueta={ETIQUETA_DE_ROL_DE_VOZ[opcion]}
                alElegir={() => setRol(opcion)}
              />
            ))}
          </fieldset>
          {rol === "publico" ? null : (
            <SelectorDeAutor autores={autores} valor={autorId} alElegir={setAutorId} alCrear={crearAutorAccion} />
          )}
          {(problema ?? edicion.error) ? <LineaDeError>{problema ?? edicion.error}</LineaDeError> : null}
          <Boton cargando={edicion.pendiente} onClick={guardar}>
            Guardar voz
          </Boton>
          <Boton variante="callado" deshabilitado={edicion.pendiente} onClick={cerrar}>
            Cancelar
          </Boton>
        </fieldset>
      ) : esPorConfirmar(voz) && !voz.nombreDeClaude ? (
        // A placeholder name («Expositor 1 de …») names nobody: there is nothing to confirm, she chooses.
        <div className="flex flex-wrap gap-2">
          <Boton
            ref={cambiar}
            tamano="chico"
            aria-label={`Elegir quién habla: ${voz.nombre}`}
            deshabilitado={pendiente}
            onClick={abrir}
          >
            Elegir quién habla
          </Boton>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {esPorConfirmar(voz) ? (
            <Boton tamano="chico" aria-label={`Confirmar ${voz.nombre}`} deshabilitado={pendiente} onClick={confirmar}>
              Confirmar
            </Boton>
          ) : null}
          <Boton
            ref={cambiar}
            variante="secundario"
            tamano="chico"
            aria-label={`Cambiar ${voz.nombre}`}
            deshabilitado={pendiente}
            onClick={abrir}
          >
            Cambiar
          </Boton>
        </div>
      )}
    </li>
  )
}

/**
 * Federico (5c, dormant since issue 166): a name Gemini took from the video (on screen or an introduction it heard) may confirm a voice, so she sees
 * where it came from and can listen to it. Gone once she chose another author: it no longer speaks of the name shown.
 */
function TomadoDelVideo({ video, segundo }: { video: string | null; segundo: number | null }) {
  const enlace = video !== null && segundo !== null ? enlaceAlSegundo(video, segundo) : null
  if (enlace === null || segundo === null) return <p className="text-meta text-apagado">Nombre tomado del video</p>
  return (
    <p className="text-meta text-apagado">
      Nombre tomado del video ·{" "}
      <a href={enlace} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 text-tinta">
        escúchala en el video ({reloj(segundo)})
      </a>
    </p>
  )
}
