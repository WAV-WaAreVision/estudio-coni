import Link from "next/link"
import { notFound } from "next/navigation"
import { RefrescoAutomatico } from "@/components/refresco-automatico"
import { clasesDeBoton } from "@/components/ui/clases-de-boton"
import { Volver } from "@/components/ui/volver"
import { leerPresupuesto } from "@/lib/datos/pantallas"
import { leerPausasAbiertas } from "@/lib/datos/pausas"
import { leerCombinacionOrdenada } from "@/lib/datos/taller"
import { ESTIMADO_COMBINAR_USD } from "@/lib/dominio/estimados"
import { textoDePausa } from "@/lib/dominio/pausas"
import { MAXIMO_DE_TEMAS, RUTA_DEL_TALLER, rutaDelTaller } from "@/lib/dominio/taller/seleccion"
import { TEXTO_LIMITE } from "@/lib/presupuesto/texto-limite"
import { exigirConi } from "@/lib/sesion/coni"
import { BotonPedirMas } from "./botones-de-ronda"
import { BloqueDeRonda } from "./rondas"

const CADA_MS = 4000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * One combination: its rounds in order, polling while the last one writes; options in the order she tends to keep
 * (21b); more options or a third topic after it.
 */
export default async function Combinacion({ params }: { params: Promise<{ id: string }> }) {
  const [{ db }, { id }] = await Promise.all([exigirConi(), params])
  // Not an id: the database would refuse the cast; it is simply not a combination.
  if (!UUID.test(id)) notFound()
  const ahora = Date.now()
  const [combinacion, pausas, presupuesto] = await Promise.all([
    leerCombinacionOrdenada(db, id, ahora),
    leerPausasAbiertas(db),
    leerPresupuesto(db, ahora),
  ])
  if (!combinacion) notFound()
  const bloqueo =
    textoDePausa(pausas, "claude") ??
    (presupuesto.limite - presupuesto.usado < ESTIMADO_COMBINAR_USD ? TEXTO_LIMITE : null)
  const ultima = combinacion.rondas.at(-1)
  const ids = combinacion.temas.map((t) => t.id)

  return (
    <div className="grid gap-6">
      <RefrescoAutomatico activo={combinacion.enCurso} cadaMs={CADA_MS} />
      <Volver href={RUTA_DEL_TALLER}>Taller</Volver>
      <h1 className="text-pantalla text-balance">{combinacion.temas.map((t) => t.nombre).join(" + ")}</h1>
      {combinacion.rondas.map((ronda) => (
        <BloqueDeRonda key={ronda.id} ronda={ronda} bloqueo={bloqueo} />
      ))}
      {ultima?.estado === "lista" ? (
        <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
          <BotonPedirMas combinacionId={combinacion.id} bloqueo={bloqueo} />
          {ids.length < MAXIMO_DE_TEMAS ? (
            <Link href={rutaDelTaller(ids, combinacion.origen)} className={clasesDeBoton({ variante: "callado" })}>
              Sumar un tercer tema
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
