import { z } from "zod"

/** Change 5c (dormant since #166): the stretches of a YouTube video Gemini did not transcribe, in seconds (`materiales.minutos_faltantes`). */
export const MinutosFaltantes = z.array(z.object({ desde: z.number(), hasta: z.number() }))
export type MinutosFaltantes = z.infer<typeof MinutosFaltantes>

const dos = (n: number) => String(n).padStart(2, "0")

/** `m:ss`, or `h:mm:ss` past an hour. */
export function reloj(segundos: number): string {
  const total = Math.max(0, Math.round(segundos))
  const horas = Math.floor(total / 3600)
  const minutos = Math.floor((total % 3600) / 60)
  const resto = total % 60
  return horas > 0 ? `${horas}:${dos(minutos)}:${dos(resto)}` : `${minutos}:${dos(resto)}`
}

/** One line per gap for the material detail; none when Gemini missed nothing. */
export function textosDeMinutosFaltantes(faltan: MinutosFaltantes | null): string[] {
  return (faltan ?? []).map(
    ({ desde, hasta }) =>
      `Faltan ${reloj(hasta - desde)} min sin transcripción (${reloj(desde)} a ${reloj(hasta)}); puede ser silencio o música.`,
  )
}
