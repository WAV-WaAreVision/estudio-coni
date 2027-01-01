import type { ReactNode, Ref } from "react"
import { Eleccion } from "@/components/ui/filas"
import { LineaDeError } from "@/components/ui/linea-de-error"
import type { EpisodioVisto, Revision } from "@/lib/acciones/enlace-de-audio"
import type { Rol } from "@/lib/dominio/biblioteca/modelo"
import { TAMANO_MAXIMO_BYTES } from "@/lib/dominio/biblioteca/subir"
import { estimarLote, type Tarifas } from "@/lib/dominio/material-de-lote/estimar"
import { textoDeRango } from "@/lib/dominio/material-de-lote/palabras"
import {
  ES_ESTE_EPISODIO,
  MIRA_ANTES_DE_SUBIR,
  REVISANDO_EL_ENLACE,
  SIN_DURACION,
  SPOTIFY_NO_LO_ENTREGA,
  textoDeAudio,
  textoDeEpisodio,
} from "@/lib/dominio/podcasts/palabras"
import type { Respuesta } from "./use-enlace-revisado"

interface Props {
  ref: Ref<HTMLElement>
  nombre: string
  revisando: boolean
  respuesta: Respuesta | null
  elegido: EpisodioVisto | null
  tarifas: Tarifas
  rol: Rol | ""
  leerPantalla: boolean
  /** She pressed Subir before this was on her screen. */
  sinMirar: boolean
  alElegir: (guid: string) => void
}

interface Medido {
  tipo: "audio" | "video"
  segundos: number | null
  bytes: number | null
}

function Costo({
  medido: { tipo, segundos, bytes },
  tarifas,
  rol,
  leerPantalla,
}: { medido: Medido } & Pick<Props, "tarifas" | "rol" | "leerPantalla">) {
  const estimado = estimarLote(tarifas, [
    {
      tipo,
      rol: rol || "referente",
      caracteres: null,
      segundos,
      // Nobody said how big it is: the most it may be, so the range does not promise less.
      bytes: bytes ?? TAMANO_MAXIMO_BYTES,
      imagenes: 0,
      leerPantalla: tipo === "video" && leerPantalla,
    },
  ])
  return (
    <div className="grid gap-1">
      <p className="text-cuerpo font-semibold">{textoDeRango(estimado)}</p>
      {segundos === null ? <p className="text-meta text-apagado">{SIN_DURACION}</p> : null}
    </div>
  )
}

/** What a pasted link leads to and what it may cost, before Subir (change 8b). A page has nothing to add. */
export function EnlaceRevisado({
  ref,
  nombre,
  revisando,
  respuesta,
  elegido,
  tarifas,
  rol,
  leerPantalla,
  sinMirar,
  alElegir,
}: Props) {
  const costo = (medido: Medido) => <Costo medido={medido} tarifas={tarifas} rol={rol} leerPantalla={leerPantalla} />

  function contenidoDe(revision: Revision): ReactNode {
    if (revision.clase === "pagina") return null
    if (revision.clase === "audio") {
      return (
        <>
          <p className="text-cuerpo break-words">{textoDeAudio(revision)}</p>
          {costo({ ...revision, segundos: null })}
        </>
      )
    }
    if (!revision.porConfirmar) {
      return elegido ? (
        <>
          <div className="grid gap-1">
            <p className="text-cuerpo font-semibold break-words">{elegido.nombre}</p>
            <p className="text-meta text-apagado">{textoDeEpisodio(elegido)}</p>
          </div>
          {costo({ ...elegido, bytes: null })}
        </>
      ) : null
    }
    return (
      <>
        <fieldset className="elecciones grid">
          <legend className="text-cuerpo font-semibold">{ES_ESTE_EPISODIO}</legend>
          <p className="text-meta text-apagado">{SPOTIFY_NO_LO_ENTREGA}</p>
          {revision.episodios.map((episodio) => (
            <Eleccion
              key={episodio.guid}
              nombre={nombre}
              valor={episodio.guid}
              elegido={elegido?.guid === episodio.guid}
              etiqueta={episodio.nombre}
              detalle={textoDeEpisodio(episodio)}
              alElegir={alElegir}
            />
          ))}
        </fieldset>
        {elegido ? costo({ ...elegido, bytes: null }) : null}
      </>
    )
  }

  const contenido = respuesta?.ok ? contenidoDe(respuesta.revision) : null
  return (
    <section ref={ref} tabIndex={-1} aria-label="Lo que trae el enlace" className="empty:sr-only">
      {/* Rendered before it has text, or a screen reader may never say it. */}
      <div aria-live="polite" className="grid gap-3 empty:hidden">
        {revisando ? <p className="text-meta text-apagado">{REVISANDO_EL_ENLACE}</p> : null}
        {contenido ? (
          <div className="grid gap-3 rounded-bloque bg-piedra-honda p-3.5">
            {contenido}
            {sinMirar ? <p className="text-meta font-semibold">{MIRA_ANTES_DE_SUBIR}</p> : null}
          </div>
        ) : null}
      </div>
      {respuesta && !respuesta.ok ? <LineaDeError>{respuesta.error}</LineaDeError> : null}
    </section>
  )
}
