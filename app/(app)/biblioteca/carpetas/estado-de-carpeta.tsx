import { HourglassMedium, PauseCircle, UploadSimple } from "@phosphor-icons/react/dist/ssr"
import { PildoraDeEstado, type TipoDePildora } from "@/components/ui/estado"
import { ICONO } from "@/components/ui/icono"
import type { EstadoDeLote } from "@/lib/dominio/lotes/estado"
import { PALABRA_DE_LOTE } from "@/lib/dominio/lotes/palabras"

const TIPO: Record<EstadoDeLote, TipoDePildora> = {
  subiendo: "neutro",
  procesando: "neutro",
  pausado: "aviso",
  terminado: "ok",
  cancelado: "neutro",
}
const ICONOS = { subiendo: UploadSimple, procesando: HourglassMedium, pausado: PauseCircle } as const

/** The state of a folder as a word with its icon, like the state of a material. */
export function EstadoDeCarpeta({ estado }: { estado: EstadoDeLote }) {
  const Icono = estado === "terminado" || estado === "cancelado" ? null : ICONOS[estado]
  return (
    <PildoraDeEstado
      tipo={TIPO[estado]}
      icono={Icono ? <Icono aria-hidden="true" size={ICONO.chico} weight="bold" className="shrink-0" /> : undefined}
    >
      {PALABRA_DE_LOTE[estado]}
    </PildoraDeEstado>
  )
}
