import Link from "next/link"
import { clasesDeBoton } from "@/components/ui/clases-de-boton"
import { TEXTOS_DE_SISTEMA } from "@/lib/dominio/pantallas-de-sistema"

/**
 * What a page that is not there says (change 28a), most often a notice whose piece was discarded: plain words and
 * the way to Inicio. On a computer the button keeps its label's width (issue 103).
 */
export function PaginaNoEncontrada() {
  return (
    <div className="grid gap-4">
      <h1 className="text-pantalla text-balance">{TEXTOS_DE_SISTEMA.noEncontrada}</h1>
      <p className="text-cuerpo text-apagado">{TEXTOS_DE_SISTEMA.quizasDescartada}</p>
      <Link href="/" className={clasesDeBoton({ className: "mt-2 md:w-fit" })}>
        {TEXTOS_DE_SISTEMA.irAInicio}
      </Link>
    </div>
  )
}
