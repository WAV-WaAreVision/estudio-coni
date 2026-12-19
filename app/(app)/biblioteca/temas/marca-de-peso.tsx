import { marcaDePeso, type Peso } from "@/lib/dominio/interes-con-peso"

/** Change 3c: «Anclado» or «Se apaga» on the phone card, the desktop table and the panel. */
export function MarcaDePeso({ peso }: { peso: Peso | null | undefined }) {
  const marca = marcaDePeso(peso)
  if (!marca) return null
  return (
    <span className="w-fit rounded-casilla bg-piedra-honda px-2.5 py-1 text-meta font-semibold text-tinta">
      {marca}
    </span>
  )
}
