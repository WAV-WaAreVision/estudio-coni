"use client"

import { useId, useState } from "react"
import { FilaDeVoz } from "@/app/(app)/biblioteca/materiales/[id]/voces-del-material"
import type { AutorDeLista } from "@/lib/dominio/biblioteca/autores"
import { TEXTOS_DE_REVISION, type VozDeLaSemana } from "@/lib/dominio/biblioteca/lote-de-etiquetas"

/** Spec 5d-3: the batch's voices first, each with the material's «Voces» controls and «Escuchar» at its phrase. */
export function VocesDeLaSemana({ voces, autores }: { voces: VozDeLaSemana[]; autores: AutorDeLista[] }) {
  const id = useId()
  // Confirmed here before the refreshed page says so; a refusal takes the voice out again (as VocesDelMaterial).
  const [confirmadas, setConfirmadas] = useState<ReadonlySet<string>>(new Set())
  if (voces.length === 0) return null

  const marcar = (vozId: string, confirmada: boolean) =>
    setConfirmadas((antes) => {
      const despues = new Set(antes)
      if (confirmada) despues.add(vozId)
      else despues.delete(vozId)
      return despues
    })

  return (
    <section aria-labelledby={`${id}-titulo`} className="grid gap-3">
      <h2 id={`${id}-titulo`} className="text-cuerpo font-semibold">
        {TEXTOS_DE_REVISION.quienHabla}
      </h2>
      <ul className="grid gap-3 lg:grid-cols-2">
        {voces.map(({ voz, material, momento }) => (
          <FilaDeVoz
            key={voz.id}
            voz={confirmadas.has(voz.id) ? { ...voz, estado: "confirmada" as const } : voz}
            autores={autores}
            video={momento?.origen.tipo === "youtube" ? momento.origen.enlace : null}
            material={material}
            momento={momento}
            alConfirmar={() => marcar(voz.id, true)}
            alRevertir={() => marcar(voz.id, false)}
          />
        ))}
      </ul>
    </section>
  )
}
