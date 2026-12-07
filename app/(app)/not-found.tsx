import { PaginaNoEncontrada } from "@/components/pagina-no-encontrada"

// What `notFound()` of any app screen outside the Biblioteca shows, inside the app's layout (change 28a). The
// Biblioteca keeps its own page. With loading.tsx streaming, this answers HTTP 200: tests read the words.
export default function NoEncontradaEnLaApp() {
  return <PaginaNoEncontrada />
}
