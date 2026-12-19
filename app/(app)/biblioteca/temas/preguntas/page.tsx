import type { SupabaseClient } from "@supabase/supabase-js"
import { Volver } from "@/components/ui/volver"
import { leerAciertos } from "@/lib/datos/interes-adivinado"
import { leerPesos } from "@/lib/datos/interes-con-peso"
import { leerPreguntasDeLaSemana } from "@/lib/datos/preguntas-de-interes"
import {
  type PreguntaDeInteres,
  pendientes,
  progreso,
  TEXTOS_DE_PREGUNTAS,
} from "@/lib/dominio/biblioteca/preguntas-de-interes"
import { REDES_DEL_INTERES } from "@/lib/dominio/interes"
import { lineaDeAciertos, SIN_ACIERTOS_AUN } from "@/lib/dominio/interes-adivinado"
import { anclasEn } from "@/lib/dominio/interes-con-peso"
import type { Red } from "@/lib/dominio/pilares"
import { exigirConi } from "@/lib/sesion/coni"
import type { Database } from "@/lib/supabase/database.types"
import { TarjetaDePregunta } from "./tarjeta-de-pregunta"
import { TarjetaQueSeApaga } from "./tarjeta-que-se-apaga"

type Db = SupabaseClient<Database>

/** null when the batch could not be read: the page says it in her words. */
async function leerPreguntas(db: Db): Promise<PreguntaDeInteres[] | null> {
  try {
    return await leerPreguntasDeLaSemana(db)
  } catch (error) {
    console.error("No pude cargar las preguntas de interés", error)
    return null
  }
}

const SIN_ANCLAS: Record<Red, number> = { instagram: 0, linkedin: 0 }

/**
 * Change 3c: each network's anchors, for a pending fading card to say the limit instead of «Anclar». Read only while
 * one is pending; when it fails the cards keep «Anclar» (the action still refuses at the limit) and it is logged.
 */
async function leerAnclas(db: Db, items: PreguntaDeInteres[] | null): Promise<Record<Red, number>> {
  if (!items?.some((i) => i.tipo === "se_apaga" && i.estado === "pendiente")) return SIN_ANCLAS
  try {
    const pesos = await leerPesos(db)
    return { instagram: anclasEn(pesos, "instagram"), linkedin: anclasEn(pesos, "linkedin") }
  } catch (error) {
    console.error("No pude leer las anclas para las preguntas", error)
    return SIN_ANCLAS
  }
}

/**
 * «Este mes acerté a de t en LinkedIn» per network with enough guesses; «Aún no…» when none has. A network whose hits
 * cannot be read is left out (logged): the page does not claim there are none.
 */
async function leerLineasDeAciertos(db: Db): Promise<string[]> {
  const ahora = Date.now()
  const porRed = await Promise.all(
    REDES_DEL_INTERES.map((red) =>
      leerAciertos(db, red, ahora)
        .then((aciertos) => ({ linea: lineaDeAciertos(red, aciertos), fallo: false }))
        .catch((error: unknown) => {
          console.error("No pude leer los aciertos del mes", error)
          return { linea: null, fallo: true }
        }),
    ),
  )
  const lineas = porRed.flatMap((r) => (r.linea ? [r.linea] : []))
  if (lineas.length > 0 || porRed.some((r) => r.fallo)) return lineas
  return [SIN_ACIERTOS_AUN]
}

/**
 * Change 3b: up to 5 questions a week about her interest. Two columns from 1024 px, like the label batch (6c-2); one
 * on a phone and a tablet. Coni only: `exigirConi` answers 404 to anyone else (WAV included) before the first read,
 * which is what builds the week's batch.
 */
export default async function PreguntasDeInteres() {
  const { db } = await exigirConi()
  const [items, lineasDeAciertos] = await Promise.all([leerPreguntas(db), leerLineasDeAciertos(db)])
  const anclas = await leerAnclas(db, items)
  const ahora = Date.now()
  const aviso =
    items === null
      ? TEXTOS_DE_PREGUNTAS.error
      : items.length === 0
        ? TEXTOS_DE_PREGUNTAS.vacio
        : pendientes(items) === 0
          ? TEXTOS_DE_PREGUNTAS.listo
          : null
  return (
    <div className="grid gap-6">
      <Volver href="/">Inicio</Volver>
      <header className="grid gap-1.5">
        <h1 className="text-pantalla">{TEXTOS_DE_PREGUNTAS.titulo}</h1>
        {/* `output` is a live region (role status), always mounted, so the progress and «Listo…» are announced when an answer refreshes the page. */}
        <output className="grid gap-1.5 empty:hidden">
          {items && items.length > 0 ? <p className="text-meta text-apagado">{progreso(items)}</p> : null}
          {aviso ? <p className="text-cuerpo text-apagado">{aviso}</p> : null}
        </output>
        {lineasDeAciertos.map((linea) => (
          <p key={linea} className="text-meta text-apagado">
            {linea}
          </p>
        ))}
      </header>
      {items && items.length > 0 ? (
        <ol className="grid gap-3 lg:grid-cols-2">
          {items.map((pregunta) => (
            // Keyed by its state too: a card answered here remounts done and takes the focus on its state line.
            <li key={`${pregunta.posicion}-${pregunta.estado}`}>
              {pregunta.tipo === "se_apaga" ? (
                <TarjetaQueSeApaga pregunta={pregunta} ahora={ahora} anclasEnRed={anclas[pregunta.red]} />
              ) : (
                <TarjetaDePregunta pregunta={pregunta} />
              )}
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  )
}
