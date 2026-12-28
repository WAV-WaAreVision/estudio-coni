import { LineaDeBloqueo } from "@/components/ui/linea-de-bloqueo"
import type { Estimado, Parte } from "@/lib/dominio/material-de-lote/estimar"
import { textoDeRango, textoDeVideoSinVoz } from "@/lib/dominio/material-de-lote/palabras"

const NOMBRE_DE_PARTE: Record<Parte, string> = {
  audio: "Audios y videos",
  documentos: "Documentos",
  imagenes: "Imágenes",
}
const PARTES: readonly Parte[] = ["audio", "documentos", "imagenes"]

export function CostoDelLote({ estimado, quedaUsd }: { estimado: Estimado; quedaUsd: number }) {
  const partes = PARTES.filter((parte) => estimado.desglose[parte].max > 0)
  return (
    <section aria-label="Costo estimado" className="grid gap-2">
      <p className="text-cuerpo font-semibold">{textoDeRango(estimado)}</p>
      {partes.length > 1 ? (
        <dl className="grid gap-1 text-meta">
          {partes.map((parte) => (
            <div key={parte} className="flex flex-wrap justify-between gap-x-3">
              <dt className="text-apagado">{NOMBRE_DE_PARTE[parte]}</dt>
              <dd>{textoDeRango(estimado.desglose[parte])}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {estimado.sinDuracion > 0 ? (
        <p className="text-meta text-apagado">
          {estimado.sinDuracion === 1
            ? "No pude medir la duración de un archivo, por eso el rango es amplio."
            : `No pude medir la duración de ${estimado.sinDuracion} archivos, por eso el rango es amplio.`}
        </p>
      ) : null}
      {estimado.pantallaSiNoHabla > 0 ? (
        <p className="text-meta text-apagado">{textoDeVideoSinVoz(estimado.pantallaSiNoHabla)}</p>
      ) : null}
      {estimado.max > quedaUsd ? (
        <LineaDeBloqueo id="costo-sobre-el-limite">
          Puede pasar lo que te queda este mes. Si llegas al límite, lo que falte queda en pausa y puedes reintentarlo.
        </LineaDeBloqueo>
      ) : null}
    </section>
  )
}
