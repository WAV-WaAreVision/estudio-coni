import type { SupabaseClient } from "@supabase/supabase-js"
import type { ReactNode } from "react"
import { DespuesDeFirmar } from "@/components/despues-de-firmar"
import { EstadoSencillo } from "@/components/estado-sencillo"
import { MomentoDeCierre } from "@/components/momento-de-cierre"
import { RefrescoAutomatico } from "@/components/refresco-automatico"
import { Seccion } from "@/components/seccion"
import { Bloque } from "@/components/ui/bloque"
import { ExplicacionParaConi } from "@/components/ui/detalle-para-wav"
import { LineaDeEstado } from "@/components/ui/linea-de-estado"
import { urlParaVer } from "@/lib/acciones/medios"
import { contarCambiosDeTexto, leerCarruselVigente, leerVersion, leerVersionVigente } from "@/lib/datos/carrusel"
import { leerSiguientePorFirmar } from "@/lib/datos/inicio"
import { leerMomentosParaLaPuerta } from "@/lib/datos/momentos"
import { type FilaDePieza, leerPublicaciones, leerVencimientoLinkedin } from "@/lib/datos/repositorio"
import { leerRespaldo } from "@/lib/datos/respaldo"
import { leerRevision } from "@/lib/datos/revision"
import { cambiosQuedan } from "@/lib/dominio/carrusel"
import { costoDeAccion, textoDePrecio } from "@/lib/dominio/costo-de-accion"
import { etiquetaDeFecha } from "@/lib/dominio/fechas"
import { ESTADOS_TRAS_FIRMAR, firmaReciente } from "@/lib/dominio/firma-reciente"
import { explicacionAnteLaPausa, type ProveedorConPausa, textoDePausa } from "@/lib/dominio/pausas"
import type { PilarVisible } from "@/lib/dominio/pilares"
import type { Database } from "@/lib/supabase/database.types"
import { AccionesDeEstado } from "../../estado-de-pieza"
import { fechasDePuerta2 } from "../../fechas-de-puerta-2"
import { descargarCarruselAccion, marcarSubidoAManoAccion } from "../../piezas/acciones"
import { LaminasEnLectura } from "./laminas-en-lectura"
import { detalleDeProgramado } from "./linea-de-linkedin"
import { PantallaCarrusel } from "./pantalla-carrusel"
import { PantallaPuerta2Carrusel } from "./puerta-2-carrusel"
import { SubirCarruselAMano } from "./subir-carrusel"
import {
  TEXTO_ARMANDO,
  TEXTO_ARMANDO_DETALLE,
  TEXTO_ASI_QUEDO_FIRMADO,
  TEXTO_ESCRIBIENDO_CARRUSEL,
  TEXTO_NO_ARME,
  TEXTO_NO_ESCRIBI_CARRUSEL,
  TEXTO_PROGRAMADO_CARRUSEL,
  TEXTO_REINTENTA,
} from "./textos"
import { Trabajando } from "./trabajando"

/** A carousel's `/guion/<id>` (design 2026-10-26): every state, from writing to gate 2 and the manual upload. */
export async function VistaDeCarrusel({
  db,
  fila,
  pilar,
  angulo,
  pausas,
  firmada,
}: {
  db: SupabaseClient<Database>
  fila: FilaDePieza
  pilar: PilarVisible | null
  /** The angle control while gate 1 is not signed (spec 15d). */
  angulo?: ReactNode
  /** The providers paused right now: a paused Claude closes «Reintentar» of the carousel's text. */
  pausas: readonly ProveedorConPausa[]
  /** `?firmada=<version>` after a signature (change 28b). */
  firmada?: string
}) {
  switch (fila.estado) {
    case "guion_en_proceso": {
      const pausaDeClaude = textoDePausa(pausas, "claude")
      const porQue = explicacionAnteLaPausa(
        fila.explicacion,
        pausaDeClaude,
        "Algo falló al preparar tu carrusel. WAV ya está revisando.",
      )
      return (
        <EstadoSencillo
          titulo={fila.titulo}
          pilar={pilar}
          lateral={
            fila.explicacion ? (
              <AccionesDeEstado piezaId={fila.id} version={fila.version} acciones={["descartar"]} />
            ) : undefined
          }
        >
          {fila.explicacion ? (
            <Bloque
              tipo={pausaDeClaude ? "aviso" : "error"}
              grande
              titulo={TEXTO_NO_ESCRIBI_CARRUSEL}
              accion={
                <AccionesDeEstado
                  piezaId={fila.id}
                  version={fila.version}
                  acciones={["reintentarGuion"]}
                  enUnError
                  bloqueo={pausaDeClaude}
                  precio={textoDePrecio(costoDeAccion({ tipo: "reintentar-guion", formato: "carrusel" }))}
                />
              }
            >
              {porQue ? <ExplicacionParaConi texto={porQue} enSusPalabras={TEXTO_REINTENTA} /> : null}
            </Bloque>
          ) : (
            <Trabajando
              titulo={TEXTO_ESCRIBIENDO_CARRUSEL}
              detalle="Tarda unos minutos; te aviso cuando esté para que lo leas."
            />
          )}
          <RefrescoAutomatico activo={fila.explicacion === null} cadaMs={4000} />
        </EstadoSencillo>
      )
    }
    case "guion_por_aprobar": {
      const [carrusel, cambios, momentos] = await Promise.all([
        leerCarruselVigente(db, fila.id),
        contarCambiosDeTexto(db, fila.id),
        leerMomentosParaLaPuerta(db, leerRespaldo(fila.respaldo)),
      ])
      if (!carrusel) throw new Error(`La pieza ${fila.id} está por aprobar sin carrusel.`)
      return (
        <PantallaCarrusel
          // A new version or a refused signature brings a new piece version: the screen starts over with it.
          key={`${fila.id}:${fila.version}`}
          angulo={angulo}
          datos={{
            id: fila.id,
            version: fila.version,
            titulo: fila.titulo,
            pilar,
            laminas: carrusel.laminas,
            textoPost: carrusel.textoPost,
            revision: leerRevision(fila.revision),
            cambiosQuedan: cambiosQuedan(cambios),
            explicacion: fila.explicacion,
            momentos,
          }}
        />
      )
    }
    case "armando_carrusel": {
      const carrusel = await leerCarruselVigente(db, fila.id)
      const trabajando = <Trabajando titulo={TEXTO_ARMANDO} detalle={TEXTO_ARMANDO_DETALLE} />
      return (
        <EstadoSencillo titulo={fila.titulo} pilar={pilar}>
          {firmaReciente(firmada, fila, ESTADOS_TRAS_FIRMAR.carrusel) ? (
            <DespuesDeFirmar siguiente={await leerSiguientePorFirmar(db, fila.id)}>{trabajando}</DespuesDeFirmar>
          ) : (
            trabajando
          )}
          {carrusel ? (
            <Seccion titulo={TEXTO_ASI_QUEDO_FIRMADO} id="firmado">
              <LaminasEnLectura laminas={carrusel.laminas} />
            </Seccion>
          ) : null}
          <RefrescoAutomatico activo={fila.explicacion === null} cadaMs={4000} />
        </EstadoSencillo>
      )
    }
    case "carrusel_por_aprobar": {
      const version = await leerVersionVigente(db, fila.id)
      if (!version || version.estado !== "listo")
        throw new Error(`La pieza ${fila.id} está en la puerta 2 sin láminas.`)
      const [imagenes, { fechas, zona, horaDelRitmo }, linkedinExpiraEn] = await Promise.all([
        Promise.all(version.pngClaves.map((clave) => urlParaVer(clave))),
        fechasDePuerta2(db, fila.id, Date.now()),
        leerVencimientoLinkedin(db),
      ])
      return (
        <PantallaPuerta2Carrusel
          key={`${fila.id}:${fila.version}`}
          datos={{
            id: fila.id,
            version: fila.version,
            titulo: fila.titulo,
            pilar,
            carruselId: version.id,
            laminas: version.laminas,
            imagenes,
            diseno: version.diseno,
            textoPost: version.textoPost,
            fechas,
            zona,
            horaDelRitmo,
            cambiosQuedan: cambiosQuedan(fila.cambios_de_texto),
            explicacion: fila.explicacion,
            linkedinExpiraEn,
          }}
        />
      )
    }
    case "programado": {
      const [{ zona }, linkedinExpiraEn] = await Promise.all([
        fechasDePuerta2(db, fila.id, Date.now()),
        leerVencimientoLinkedin(db),
      ])
      const cuando = fila.puerta2_publicar_en
        ? etiquetaDeFecha(fila.puerta2_publicar_en, zona, "larga")
        : "día aprobado"
      const detalle = fila.puerta2_publicar_en
        ? detalleDeProgramado(linkedinExpiraEn, fila.puerta2_publicar_en)
        : TEXTO_PROGRAMADO_CARRUSEL
      const linea = <LineaDeEstado tipo="exito" titulo={`Programado para el ${cuando}`} detalle={detalle} />
      return (
        <EstadoSencillo
          titulo={fila.titulo}
          pilar={pilar}
          lateral={
            <AccionesDeEstado piezaId={fila.id} version={fila.version} acciones={["cambiarFecha", "descartar"]} />
          }
        >
          {firmaReciente(firmada, fila, ESTADOS_TRAS_FIRMAR.puerta2) ? (
            <DespuesDeFirmar siguiente={await leerSiguientePorFirmar(db, fila.id)}>{linea}</DespuesDeFirmar>
          ) : (
            linea
          )}
        </EstadoSencillo>
      )
    }
    case "para_subir_a_mano": {
      const [version, publicaciones] = await Promise.all([
        fila.puerta2_carrusel_id ? leerVersion(db, fila.puerta2_carrusel_id) : Promise.resolve(null),
        leerPublicaciones(db, fila.id),
      ])
      if (!version) throw new Error(`La pieza ${fila.id} espera subirse sin el carrusel aprobado.`)
      const razon = publicaciones.find((p) => p.destino === "linkedin" && p.estado === "para_subir")?.explicacion
      return (
        <EstadoSencillo
          titulo={fila.titulo}
          pilar={pilar}
          lateral={<AccionesDeEstado piezaId={fila.id} version={fila.version} acciones={["descartar"]} />}
        >
          <LineaDeEstado tipo="aviso" titulo="Listo para que lo subas a LinkedIn" detalle={razon ?? undefined} />
          <SubirCarruselAMano
            piezaId={fila.id}
            version={fila.version}
            texto={version.textoPost}
            alDescargar={descargarCarruselAccion}
            alMarcar={marcarSubidoAManoAccion}
          />
        </EstadoSencillo>
      )
    }
    case "publicado": {
      const enlace = (await leerPublicaciones(db, fila.id)).find((p) => p.destino === "linkedin")?.enlace
      return (
        <EstadoSencillo titulo={fila.titulo} pilar={pilar}>
          <MomentoDeCierre
            titulo="Publicado en LinkedIn"
            detalle="Salió solo a la hora que elegiste."
            enlaces={enlace ? [{ etiqueta: "Ver en LinkedIn", href: enlace }] : []}
          />
        </EstadoSencillo>
      )
    }
    case "publicado_a_mano": {
      const enlace = (await leerPublicaciones(db, fila.id)).find((p) => p.destino === "linkedin")?.enlace
      return (
        <EstadoSencillo titulo={fila.titulo} pilar={pilar}>
          <MomentoDeCierre
            titulo="Subido a LinkedIn"
            detalle="Lo subiste tú a LinkedIn."
            enlaces={enlace ? [{ etiqueta: "Ver en LinkedIn", href: enlace }] : []}
          />
        </EstadoSencillo>
      )
    }
    case "error_produccion":
      return (
        <EstadoSencillo
          titulo={fila.titulo}
          pilar={pilar}
          lateral={<AccionesDeEstado piezaId={fila.id} version={fila.version} acciones={["descartar"]} />}
        >
          <Bloque
            tipo="error"
            grande
            titulo={TEXTO_NO_ARME}
            accion={
              <AccionesDeEstado piezaId={fila.id} version={fila.version} acciones={["reintentarCarrusel"]} enUnError />
            }
          >
            <ExplicacionParaConi
              texto={fila.explicacion ?? "Algo no salió como esperábamos con esta pieza."}
              enSusPalabras={TEXTO_REINTENTA}
            />
          </Bloque>
        </EstadoSencillo>
      )
    case "error_publicacion":
      return (
        <EstadoSencillo
          titulo={fila.titulo}
          pilar={pilar}
          lateral={<AccionesDeEstado piezaId={fila.id} version={fila.version} acciones={["reintentar", "descartar"]} />}
        >
          <LineaDeEstado
            tipo="error"
            titulo="No te lo pude dejar para subir"
            detalle={
              <ExplicacionParaConi
                texto={fila.explicacion ?? "Algo no salió como esperábamos con esta pieza."}
                enSusPalabras={TEXTO_REINTENTA}
              />
            }
          />
        </EstadoSencillo>
      )
    default:
      return (
        <EstadoSencillo titulo={fila.titulo} pilar={pilar}>
          <p className="text-cuerpo text-apagado">Esta pieza ya no está en curso.</p>
        </EstadoSencillo>
      )
  }
}
