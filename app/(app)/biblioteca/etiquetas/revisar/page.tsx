import type { SupabaseClient } from "@supabase/supabase-js"
import { Volver } from "@/components/ui/volver"
import { listarAutores } from "@/lib/datos/biblioteca"
import { leerRevisionDeEtiquetas, type RevisionDeEtiquetas } from "@/lib/datos/lote-de-etiquetas"
import type { AutorDeLista } from "@/lib/dominio/biblioteca/autores"
import { progresoDeLote, TEXTOS_DE_REVISION } from "@/lib/dominio/biblioteca/lote-de-etiquetas"
import { exigirConi } from "@/lib/sesion/coni"
import type { Database } from "@/lib/supabase/database.types"
import { TarjetaDeEtiquetaDudosa } from "./tarjeta-de-etiqueta"
import { VocesDeLaSemana } from "./voces-de-la-semana"

/**
 * The batch and, when it has a voice, the authors «Cambiar» picks among. Authors that cannot be read fail the page
 * like the batch does: a voice card without them could not be changed.
 */
async function leerLote(
  db: SupabaseClient<Database>,
): Promise<{ revision: RevisionDeEtiquetas; autores: AutorDeLista[] }> {
  const revision = await leerRevisionDeEtiquetas(db)
  if (revision.estado !== "lista" || revision.voces.length === 0) return { revision, autores: [] }
  try {
    return { revision, autores: await listarAutores(db) }
  } catch (error) {
    console.error("No pude cargar los autores para las voces por revisar", error)
    return { revision: { estado: "error" }, autores: [] }
  }
}

/**
 * Spec 6c-2 and 5d-3: the week's batch, five at most, voices first and then the doubtful tags. Two columns from
 * 1024 px (the Biblioteca uses the width on a computer), one on a phone and a tablet. Coni only, like every
 * Biblioteca page (Ajustes a la spec, 1).
 */
export default async function RevisarEtiquetas() {
  const { db } = await exigirConi()
  const { revision, autores } = await leerLote(db)
  const items = revision.estado === "lista" ? revision.items : []
  const tarjetas = revision.estado === "lista" ? revision.tarjetas : []
  const voces = revision.estado === "lista" ? revision.voces : []
  const aviso =
    revision.estado === "error"
      ? TEXTOS_DE_REVISION.error
      : items.length === 0 && voces.length === 0
        ? TEXTOS_DE_REVISION.vacio
        : tarjetas.every((tarjeta) => tarjeta.estado === "hecha") && voces.every((voz) => voz.hecha)
          ? TEXTOS_DE_REVISION.listo
          : null
  const lista = (
    <ol className="grid gap-3 lg:grid-cols-2">
      {tarjetas.map((tarjeta) => (
        // Keyed by its state too: a card that became done remounts and drops an editor left open.
        <li key={`${tarjeta.posicion}-${tarjeta.estado}`}>
          <TarjetaDeEtiquetaDudosa tarjeta={tarjeta} />
        </li>
      ))}
    </ol>
  )
  return (
    <div className="grid gap-6">
      <Volver href="/">Inicio</Volver>
      <header className="grid gap-1.5">
        <h1 className="text-pantalla">{TEXTOS_DE_REVISION.titulo}</h1>
        {tarjetas.length + voces.length > 0 ? (
          <p className="text-meta text-apagado">{progresoDeLote(tarjetas, voces)}</p>
        ) : null}
      </header>
      {aviso ? <p className="text-cuerpo text-apagado">{aviso}</p> : null}
      <VocesDeLaSemana voces={voces} autores={autores} />
      {tarjetas.length === 0 ? null : voces.length > 0 ? (
        // Under the voices the tags get a heading of their own, so a screen reader does not file them under «Quién habla».
        <section aria-labelledby="etiquetas-de-la-semana" className="grid gap-3">
          <h2 id="etiquetas-de-la-semana" className="text-cuerpo font-semibold">
            {TEXTOS_DE_REVISION.etiquetas}
          </h2>
          {lista}
        </section>
      ) : (
        lista
      )}
    </div>
  )
}
