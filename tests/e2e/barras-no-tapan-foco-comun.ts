import { expect, type Page } from "@playwright/test"
import { sembrarIdea } from "../integration/siembra"
import { sembrarEscena } from "./escena"

// The app's pinned bars (change 28a, WCAG 2.2 SC 2.4.11): the nav (bottom on a phone, top from md), the batch bar and
// the idea's actions that float above the nav, and the sign bar. A control inside one of them is the bar's own.
const BARRAS = ".nav-inferior, [data-barra-de-lote], [data-barra-flotante], [data-barra-de-firma]"

interface Foco {
  nombre: string
  primero: boolean
  enUnaBarra: boolean
  arriba: number
  abajo: number
  tapadoPor: string[]
}

/**
 * Walks the page once around with Tab (from the top) or Shift+Tab (from the end) and lists every control that, once
 * focused, is not whole inside the window or overlaps a pinned bar. Fails when the walk checked no control, so an
 * empty list always means something was walked.
 */
export async function tapadosAlTabular(page: Page, hacia: "adelante" | "atras"): Promise<string[]> {
  await page.evaluate((atras) => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    for (const nodo of document.querySelectorAll("[data-primer-foco]")) nodo.removeAttribute("data-primer-foco")
    window.scrollTo(0, atras ? document.documentElement.scrollHeight : 0)
  }, hacia === "atras")
  const tecla = hacia === "atras" ? "Shift+Tab" : "Tab"
  const tapados: string[] = []
  let revisados = 0
  for (let i = 0; i < 200; i++) {
    await page.keyboard.press(tecla)
    const foco = await page.evaluate((selector): Foco | null => {
      const nodo = document.activeElement
      if (!(nodo instanceof HTMLElement) || nodo === document.body) return null
      const primero = nodo.hasAttribute("data-primer-foco")
      if (!document.querySelector("[data-primer-foco]")) nodo.setAttribute("data-primer-foco", "")
      const barras = [...document.querySelectorAll<HTMLElement>(selector)]
      const medido = nodo.getBoundingClientRect()
      // A visually hidden input (a choice row's radio) is seen through its label.
      const caja =
        medido.width <= 1 || medido.height <= 1 ? (nodo.closest("label") ?? nodo).getBoundingClientRect() : medido
      const tapadoPor: string[] = []
      const cabe = caja.height <= window.innerHeight
      const fuera = cabe
        ? caja.top < -0.5 || caja.bottom > window.innerHeight + 0.5
        : caja.top < -0.5 || caja.top >= window.innerHeight
      if (fuera) tapadoPor.push("fuera de la ventana")
      for (const barra of barras) {
        if (barra.contains(nodo)) continue
        const posicion = getComputedStyle(barra).position
        if (posicion !== "sticky" && posicion !== "fixed") continue
        const b = barra.getBoundingClientRect()
        const cruza =
          caja.left < b.right - 0.5 &&
          caja.right > b.left + 0.5 &&
          caja.top < b.bottom - 0.5 &&
          caja.bottom > b.top + 0.5
        if (cruza) tapadoPor.push(barra.getAttribute("aria-label") ?? barra.className.split(" ")[0] ?? barra.tagName)
      }
      const texto = (nodo.textContent ?? "").trim().slice(0, 40)
      return {
        nombre: nodo.getAttribute("aria-label") ?? (texto || nodo.tagName),
        primero,
        enUnaBarra: barras.some((barra) => barra.contains(nodo)),
        arriba: Math.round(caja.top),
        abajo: Math.round(caja.bottom),
        tapadoPor,
      }
    }, BARRAS)
    if (!foco) continue
    if (foco.primero) break
    if (foco.enUnaBarra) continue
    revisados++
    if (foco.tapadoPor.length > 0)
      tapados.push(`${foco.nombre} (${foco.arriba}..${foco.abajo}): ${foco.tapadoPor.join(", ")}`)
  }
  expect(revisados, "no control outside the bars took the focus").toBeGreaterThan(0)
  return tapados
}

/**
 * The nav's real height next to the constant globals.css keeps for it (`--alto-nav` on a phone, `--alto-nav-arriba`
 * from md), measured through a probe as tall as the constant.
 */
export async function altoDeLaNav(page: Page, variable: "--alto-nav" | "--alto-nav-arriba") {
  await page.goto("/")
  await expect(page.getByRole("status", { name: "Cargando" })).toHaveCount(0)
  return page.evaluate((nombre) => {
    const nav = document.querySelector<HTMLElement>(".nav-inferior")
    if (!nav) throw new Error("the nav is not on Inicio")
    const sonda = document.createElement("div")
    sonda.style.height = `var(${nombre})`
    document.body.append(sonda)
    const constante = sonda.getBoundingClientRect().height
    sonda.remove()
    return { real: nav.getBoundingClientRect().height, constante }
  }, variable)
}

/** The scene, plus enough ideas that «Elegir varias» scrolls under its batch bar. */
export async function sembrarParaTabular(): Promise<void> {
  await sembrarEscena()
  for (let i = 0; i < 8; i++)
    await sembrarIdea({ gancho: `Una idea más para la lista, número ${i + 1}.`, numero: 30 + i })
}

/** The screens of the spec: Inicio, Ideas (one at a time), Ajustes, and Ideas with the batch bar showing. */
export const PANTALLAS: readonly { nombre: string; abrir: (page: Page) => Promise<void> }[] = [
  {
    nombre: "inicio",
    abrir: async (page) => {
      await page.goto("/")
      await expect(page.getByRole("status", { name: "Cargando" })).toHaveCount(0)
    },
  },
  {
    nombre: "ideas",
    abrir: async (page) => {
      await page.goto("/ideas")
      await expect(page.getByRole("button", { name: "Usar esta" })).toBeVisible()
    },
  },
  {
    nombre: "ajustes",
    abrir: async (page) => {
      await page.goto("/ajustes")
      await expect(page.getByRole("heading", { level: 1, name: "Ajustes" })).toBeVisible()
      await expect(page.getByRole("status", { name: "Cargando" })).toHaveCount(0)
    },
  },
  {
    nombre: "barra de lote",
    abrir: async (page) => {
      await page.goto("/ideas")
      await page.getByRole("button", { name: "Elegir varias" }).click()
      await page.getByRole("checkbox").first().check()
      await expect(page.getByRole("region", { name: "Ideas elegidas" })).toBeVisible()
    },
  },
]
