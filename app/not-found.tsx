import { PaginaNoEncontrada } from "@/components/pagina-no-encontrada"
import { Wordmark } from "@/components/ui/wordmark"

// An address outside every route (change 28a): no app layout here, so the page brings the sign-in screen's column.
export default function NoEncontrada() {
  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-[560px] content-start px-5 pt-[max(2rem,env(safe-area-inset-top))] pb-[var(--final-pagina)]">
      <Wordmark className="mb-16" />
      <PaginaNoEncontrada />
    </main>
  )
}
