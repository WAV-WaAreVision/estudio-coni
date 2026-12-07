import { clasesDeBoton } from "@/components/ui/clases-de-boton"
import { TEXTOS_DE_SISTEMA } from "@/lib/dominio/pantallas-de-sistema"

/**
 * What global-error shows when the root layout itself failed (change 28a). Plain markup and the app's tokens only:
 * no Link (the router may be what failed) and no status component. «Ir a Inicio» is a full load.
 */
export function FalloDeLaApp({ reintentar }: { reintentar: () => void }) {
  return (
    <div className="grid gap-4">
      <h1 className="text-pantalla text-balance">{TEXTOS_DE_SISTEMA.appFallida}</h1>
      <button type="button" onClick={reintentar} className={clasesDeBoton({ variante: "secundario" })}>
        {TEXTOS_DE_SISTEMA.intentarDeNuevo}
      </button>
      <a href="/" className={clasesDeBoton({ variante: "callado" })}>
        {TEXTOS_DE_SISTEMA.irAInicio}
      </a>
    </div>
  )
}
