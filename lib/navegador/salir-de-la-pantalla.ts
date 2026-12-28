/** Runs while the tab must not close unnoticed; returns how to stop. */
export function avisarAlCerrar(): () => void {
  const avisar = (evento: BeforeUnloadEvent) => evento.preventDefault()
  window.addEventListener("beforeunload", avisar)
  return () => window.removeEventListener("beforeunload", avisar)
}

/**
 * Asks before following any link of the app that would leave this screen; returns how to stop. Next offers `onNavigate`
 * per `Link`, which would put this in the menu, in the spending line and in every link to come: one listener in the
 * capture phase stops the click before `Link` sees it. The browser's Back button is not a link, and nothing stops it.
 */
export function preguntarAlSalir(pregunta: string): () => void {
  const preguntar = (evento: MouseEvent) => {
    if (evento.button !== 0 || evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey) return
    const enlace = evento.target instanceof Element ? evento.target.closest("a") : null
    if (!enlace?.href || (enlace.target !== "" && enlace.target !== "_self")) return
    // Another site closes this page: `avisarAlCerrar` asks there.
    if (enlace.origin !== window.location.origin || window.confirm(pregunta)) return
    evento.preventDefault()
    evento.stopPropagation()
  }
  document.addEventListener("click", preguntar, { capture: true })
  return () => document.removeEventListener("click", preguntar, { capture: true })
}
