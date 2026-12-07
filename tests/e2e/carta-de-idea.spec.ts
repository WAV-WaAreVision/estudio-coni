import { expect, type Page, test } from "@playwright/test"
import { pool } from "../integration/db"
import { vaciarPiezasEIdeas } from "../integration/siembra"
import { bloquearRedExterna, configurarServicios } from "./ayudas"
import { sembrarEscena } from "./escena"
import { type Caja, cajaDe } from "./medidas-de-escritorio"

// Change 28a, item 9: «Hoy los botones de la carta de idea quedan cortados por la barra inferior». On a phone, while
// the card is on screen, «Después» and «Usar esta» are never under the bottom nav.
const MEDIR = process.env.MEDIR_CARTA === "1"

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  await configurarServicios()
  await sembrarEscena()
})

test.afterAll(vaciarPiezasEIdeas)

/** Each action of the card that is, even in part, under the bottom nav at this scroll; empty when none is. */
async function botonesBajoLaNav(page: Page): Promise<string[]> {
  const nav = await cajaDe(page.getByRole("navigation", { name: "Secciones" }))
  const carta = page.getByTestId("idea-actual")
  const bajo: string[] = []
  for (const nombre of ["Después", "Usar esta"]) {
    const boton = await cajaDe(carta.getByRole("button", { name: nombre }))
    const yaPaso = boton.bottom <= 0
    if (!yaPaso && boton.bottom > nav.top + 0.5) {
      bajo.push(`${nombre}: ${Math.round(boton.top)}..${Math.round(boton.bottom)}, nav at ${Math.round(nav.top)}`)
    }
  }
  return bajo
}

/** Every idea of the scene carries an angle, so the card is as tall as it gets (the angle row above the format). */
async function conAngulo(): Promise<void> {
  await pool.query(
    `update public.ideas set pilar = 'psicologia-en-la-mesa',
            angulo_id = (select id from public.pilar_angulos where slug = 'lo-que-construyo')`,
  )
}

function seCruzan(a: Caja, b: Caja): boolean {
  return a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5
}

/** What the chosen row runs into (its radio covers the whole row): the floating pair, the nav, the window's end. */
async function loQueTapaLaEleccion(page: Page, nombre: string): Promise<string[]> {
  const radio = page.getByRole("radio", { name: nombre })
  await expect(radio).toBeChecked()
  const fila = await cajaDe(radio)
  const tapan: string[] = []
  const obstaculos = [
    ["el par", page.getByTestId("idea-actual").locator("[data-barra-flotante]")],
    ["la nav", page.getByRole("navigation", { name: "Secciones" })],
  ] as const
  for (const [que, obstaculo] of obstaculos) {
    const caja = await cajaDe(obstaculo)
    if (seCruzan(fila, caja)) tapan.push(`${que} ${Math.round(caja.top)}..${Math.round(caja.bottom)}`)
  }
  const alto = page.viewportSize()?.height ?? 0
  if (fila.top < -0.5 || fila.bottom > alto + 0.5) tapan.push(`fuera de la ventana (${alto})`)
  return tapan.map((tapa) => `${nombre} ${Math.round(fila.top)}..${Math.round(fila.bottom)}: ${tapa}`)
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 375, height: 667 },
]) {
  test.describe(`at ${viewport.width} x ${viewport.height}`, () => {
    test.use({ viewport })

    test("the idea's two actions are never under the bottom nav while the card is on screen", async ({ page }) => {
      await page.goto("/ideas")
      await expect(page.getByRole("button", { name: "Usar esta" })).toBeVisible()
      const carta = page.getByTestId("idea-actual")
      for (const desplazamiento of [0, 120, 240, 360, Number.MAX_SAFE_INTEGER]) {
        await page.evaluate(
          (y) => window.scrollTo(0, Math.min(y, document.documentElement.scrollHeight)),
          desplazamiento,
        )
        if ((await cajaDe(carta)).bottom <= 0) break
        expect(await botonesBajoLaNav(page), `scroll ${desplazamiento}`).toEqual([])
      }
    })

    test("with an angle, «Carrusel de LinkedIn» chosen with the arrow keys is never under the pair or the nav", async ({
      page,
    }) => {
      await conAngulo()
      await page.goto("/ideas")
      await expect(page.getByRole("button", { name: "Usar esta" })).toBeVisible()
      await page.getByRole("radio", { name: "Reel" }).focus()
      await page.keyboard.press("ArrowDown")
      await expect(page.getByRole("button", { name: "Hacer el carrusel" })).toBeVisible()
      await expect(page.getByRole("radio", { name: "Carrusel de LinkedIn" })).toBeFocused()
      await expect.poll(() => loQueTapaLaEleccion(page, "Carrusel de LinkedIn")).toEqual([])
    })

    test("with an angle, «Carrusel de LinkedIn» chosen with a tap is never under the pair or the nav", async ({
      page,
    }) => {
      await conAngulo()
      await page.goto("/ideas")
      await expect(page.getByRole("button", { name: "Usar esta" })).toBeVisible()
      await page.getByRole("radio", { name: "Carrusel de LinkedIn" }).click()
      await expect(page.getByRole("button", { name: "Hacer el carrusel" })).toBeVisible()
      await expect.poll(() => loQueTapaLaEleccion(page, "Carrusel de LinkedIn")).toEqual([])
    })

    test("with an angle, the toast after «Usar esta» clears the pair, pinned or not", async ({ page }) => {
      await conAngulo()
      await page.goto("/ideas")
      const carta = page.getByTestId("idea-actual")
      await expect(carta.getByRole("button", { name: "Usar esta" })).toBeVisible()
      const par = carta.locator("[data-barra-flotante]")
      const nav = page.getByRole("navigation", { name: "Secciones" })
      // The card is taller than the window with its angle: at the top of the page the pair is pinned above the nav.
      expect((await cajaDe(par)).bottom).toBeCloseTo((await cajaDe(nav)).top - 8, 0)
      await carta.getByRole("button", { name: "Usar esta" }).click()
      const aviso = page.locator('.aviso[data-lugar="nav"]')
      await expect(aviso).toContainText("La sumé a las ideas de la semana.")
      await expect(carta.getByRole("button", { name: "Usar esta" })).toBeVisible()
      // The next card may be short enough that its pair sits in the card: the toast clears the pair where it is and
      // the place where it floats when pinned, 8 px over the nav.
      const [caja, delPar, delaNav] = [await cajaDe(aviso), await cajaDe(par), await cajaDe(nav)]
      const fijado = { ...delPar, bottom: delaNav.top - 8, top: delaNav.top - 8 - delPar.height }
      for (const [donde, lugar] of [
        ["el par", delPar],
        ["el par fijado", fijado],
      ] as const) {
        expect(
          seCruzan(caja, lugar),
          `toast ${Math.round(caja.top)}..${Math.round(caja.bottom)}, ${donde} ${Math.round(lugar.top)}..${Math.round(lugar.bottom)}`,
        ).toBe(false)
      }
    })

    test("measure the card against the bottom nav (diagnostic, MEDIR_CARTA=1)", async ({ page }) => {
      test.skip(!MEDIR, "diagnostic only")
      await page.goto("/ideas")
      await expect(page.getByRole("button", { name: "Usar esta" })).toBeVisible()
      const informe = await page.evaluate(() => {
        const nav = document.querySelector<HTMLElement>(".nav-inferior")
        const main = document.querySelector("main")
        const carta = document.querySelector('[data-testid="idea-actual"] article')
        const caja = (nodo: Element) => {
          const r = nodo.getBoundingClientRect()
          return { arriba: Math.round(r.top), abajo: Math.round(r.bottom), alto: Math.round(r.height) }
        }
        return {
          ventana: { ancho: window.innerWidth, alto: window.innerHeight },
          raiz: getComputedStyle(document.documentElement).fontSize,
          nav: nav ? { ...caja(nav), posicion: getComputedStyle(nav).position } : null,
          main: main ? { ...caja(main), rellenoFinal: getComputedStyle(main).paddingBottom } : null,
          filasDeLaCarta: carta
            ? [...carta.children].map((hijo) => ({
                que: `${hijo.tagName.toLowerCase()} ${(hijo.textContent ?? "").trim().slice(0, 30)}`,
                ...caja(hijo),
              }))
            : [],
        }
      })
      console.log(JSON.stringify(informe, null, 2))
    })
  })
}
