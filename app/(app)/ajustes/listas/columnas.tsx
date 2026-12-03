import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

/**
 * Change 6d on a computer: the lists on the left at a row's width and the open one with the rest (Ajustes opens to
 * 70rem from md:). The lists stay in view below the app's top bar, as the Biblioteca's side columns do
 * (no scroll box of its own: it would clip the panels' relief). A phone shows
 * the lists on the index and only the open one on its own page.
 */
export function ListasEnColumnas({
  nav,
  navEnCelular,
  children,
}: {
  nav: ReactNode
  navEnCelular: boolean
  children: ReactNode
}) {
  return (
    <div className="md:mt-6 md:grid md:grid-cols-[17rem_minmax(0,1fr)] md:items-start md:gap-x-8 lg:grid-cols-[19rem_minmax(0,1fr)] lg:gap-x-12">
      <nav
        aria-label="Listas"
        data-testid="listas-nav"
        className={cn(navEnCelular ? "mt-6 md:mt-0" : "hidden md:block", "md:sticky md:top-24")}
      >
        {nav}
      </nav>
      <div data-testid="listas-detalle" className="mt-6 grid min-w-0 gap-6 md:mt-0">
        {children}
      </div>
    </div>
  )
}
