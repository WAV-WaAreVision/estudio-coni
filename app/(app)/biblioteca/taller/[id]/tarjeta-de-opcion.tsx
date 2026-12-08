"use client"

import type { OpcionDelTaller } from "@/lib/datos/taller"

export function TarjetaDeOpcion({ opcion }: { opcion: OpcionDelTaller }) {
  return (
    <article className="grid gap-3 rounded-panel bg-piedra p-5 shadow-relieve-alto">
      <h3 className="text-pieza text-balance">{opcion.gancho}</h3>
    </article>
  )
}
