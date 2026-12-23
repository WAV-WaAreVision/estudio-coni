import { expect, type Locator, type Page, test } from "@playwright/test"
import { pool } from "../integration/db"
import { bloquearRedExterna, capturar, revisarConAxe } from "./ayudas"
import { DATO, sembrarBuscar, VISIBLE, vaciarBuscar } from "./buscar-escena"
import { type Caja, cajaDe, ladoALado, sobraDeAncho } from "./medidas-de-escritorio"

// Change 1-C on a computer. Runs only in the `escritorio` project. The desktop rule: measured at 768, 1024 and 1280.
const ANCHOS = [768, 1024, 1280] as const

let coleccion: string

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  const { visible } = await sembrarBuscar()
  // Two collections so the list has more than one tile; «Para el lunes» changed last, so it comes first.
  await pool.query(
    "insert into public.colecciones (nombre, actualizada_en) values ('Ideas sueltas', now() - interval '1 day')",
  )
  const { rows } = await pool.query<{ id: string }>(
    "insert into public.colecciones (nombre) values ('Para el lunes') returning id",
  )
  coleccion = rows[0]?.id ?? ""
  await pool.query("insert into public.coleccion_afirmaciones (coleccion_id, afirmacion_id) values ($1, $2)", [
    coleccion,
    visible,
  ])
  const { rows: dato } = await pool.query<{ id: string }>("select id from public.afirmaciones where texto = $1", [DATO])
  await pool.query("insert into public.coleccion_afirmaciones (coleccion_id, afirmacion_id) values ($1, $2)", [
    coleccion,
    dato[0]?.id,
  ])
})

test.afterEach(() => vaciarBuscar())

const pestanas = (page: Page) =>
  page.getByRole("navigation", { name: "Secciones de la Biblioteca" }).filter({ visible: true })

/** The tab track's own width and what its eight tabs need; it slides only when they need more than it has. */
function pistaDe(navegacion: Locator): Promise<{ ancho: number; necesita: number; hay: number }> {
  return navegacion.locator("ul").evaluate((pista) => ({
    ancho: pista.clientWidth,
    necesita: pista.scrollWidth,
    hay: pista.parentElement?.clientWidth ?? 0,
  }))
}

function columnasDe(lista: Locator): Promise<number> {
  return lista.evaluate((nodo) => getComputedStyle(nodo).gridTemplateColumns.split(" ").filter(Boolean).length)
}

function dentro(hijo: Caja, padre: Caja, nombre: string): void {
  expect(hijo.left, `${nombre}: izquierda`).toBeGreaterThanOrEqual(padre.left - 0.5)
  expect(hijo.right, `${nombre}: derecha`).toBeLessThanOrEqual(padre.right + 0.5)
}

test("the eight tabs fit one row from 1024 and slide at 768; the list of collections fills the width in tiles; nothing scrolls sideways", async ({
  page,
}) => {
  const hallazgos: string[] = []
  for (const ancho of ANCHOS) {
    await page.setViewportSize({ width: ancho, height: 900 })
    await page.goto("/biblioteca/colecciones")
    const lista = page.getByRole("list").filter({ has: page.getByRole("link", { name: /Para el lunes/ }) })
    await expect(lista.getByRole("link", { name: /Ideas sueltas/ })).toBeVisible()
    const navegacion = pestanas(page)
    await expect(navegacion.getByRole("link", { name: "Colecciones" })).toHaveAttribute("aria-current", "page")
    await expect(navegacion.getByRole("link")).toHaveCount(8)
    const pista = await pistaDe(navegacion)
    test.info().annotations.push({
      type: "pestañas",
      description: `${ancho}: pista ${pista.ancho} px, necesita ${pista.necesita} px, hay ${pista.hay} px`,
    })
    if (ancho >= 1024) {
      // All eight in one row: the track does not slide, and the first and last tabs are whole in the window.
      expect(pista.necesita, `pestañas a ${ancho}`).toBeLessThanOrEqual(pista.ancho)
      for (const nombre of ["Materiales", "Ganchos"]) {
        await expect(navegacion.getByRole("link", { name: nombre }), `${nombre} a ${ancho}`).toBeInViewport({
          ratio: 1,
        })
      }
      expect(await columnasDe(lista), `columnas a ${ancho}`).toBeGreaterThanOrEqual(2)
    } else {
      // At 768 they slide inside their track (Pestanas `compacta`), which never pushes the page sideways.
      expect(pista.necesita, `pestañas a ${ancho}`).toBeGreaterThan(pista.ancho)
    }
    expect(await sobraDeAncho(page), `sobra a ${ancho}`).toBe(0)
    if (ancho >= 1024) await capturar(page, `1c-colecciones-lista-${ancho}`, { completa: true })
    hallazgos.push(...(await revisarConAxe(page, `colecciones a ${ancho}`)))
  }
  expect(hallazgos).toEqual([])
})

test("from 1024 the list sits beside the collection; below it the collection is alone with a way back; nothing scrolls sideways", async ({
  page,
}) => {
  const hallazgos: string[] = []
  for (const ancho of ANCHOS) {
    await page.setViewportSize({ width: ancho, height: 900 })
    await page.goto(`/biblioteca/colecciones/${coleccion}`)
    await expect(page.getByRole("link", { name: VISIBLE })).toBeVisible()
    const detalle = await cajaDe(page.getByRole("heading", { name: "Para el lunes" }).locator(".."))
    const primera = await cajaDe(page.getByRole("article").filter({ hasText: VISIBLE }))
    const segunda = await cajaDe(page.getByRole("article").filter({ hasText: DATO }))
    if (ancho >= 1024) {
      const lista = page.getByRole("navigation", { name: "Colecciones" })
      ladoALado(await cajaDe(lista), detalle, `lista y colección a ${ancho}`)
      // At 1024 the one visible «Colecciones» link is the section tab: the way back is lg:hidden.
      await expect(page.getByRole("link", { name: "Colecciones", exact: true }).filter({ visible: true })).toHaveCount(
        1,
      )
      // The list's scroll box (its parent) is sticky, and its padding leaves room for the open row's raised shadow
      // (--relieve: 6 px out plus 14 px of blur) and for the focus ring (2 px offset plus 2 px wide).
      const caja = lista.locator("..")
      await expect(caja).toHaveCSS("position", "sticky")
      const fila = lista.getByRole("link", { name: /Para el lunes/ })
      await expect(fila).toHaveAttribute("aria-current", "true")
      const [borde, abierta] = await Promise.all([cajaDe(caja), cajaDe(fila)])
      const holgura = Math.min(
        abierta.left - borde.left,
        borde.right - abierta.right,
        abierta.top - borde.top,
        borde.bottom - abierta.bottom,
      )
      test.info().annotations.push({ type: "holgura", description: `${ancho}: ${holgura} px` })
      expect(holgura, `holgura de la fila abierta a ${ancho}`).toBeGreaterThanOrEqual(20)
      await fila.focus()
      await expect(fila).toHaveCSS("outline-style", "solid")
    } else {
      await expect(page.getByRole("navigation", { name: "Colecciones" })).toBeHidden()
      await expect(page.getByRole("link", { name: "Colecciones", exact: true }).filter({ visible: true })).toHaveCount(
        2,
      )
    }
    if (ancho >= 1280) {
      expect(Math.abs(primera.top - segunda.top), `ideas en una fila a ${ancho}`).toBeLessThanOrEqual(1)
      // Newest first, so either may be on the left: they must not overlap.
      const [izquierda, derecha] = primera.left < segunda.left ? [primera, segunda] : [segunda, primera]
      expect(derecha.left, `dos columnas a ${ancho}`).toBeGreaterThan(izquierda.right)
    } else {
      expect(primera.left, `una columna a ${ancho}`).toBe(segunda.left)
    }
    expect(await sobraDeAncho(page), `sobra a ${ancho}`).toBe(0)
    if (ancho >= 1024) await capturar(page, `1c-colecciones-detalle-${ancho}`, { completa: true })
    hallazgos.push(...(await revisarConAxe(page, `colección a ${ancho}`)))
  }
  expect(hallazgos).toEqual([])
})

test("on Buscar the card's «Ver en el material» and «Guardar en colección», open or closed, stay inside the card", async ({
  page,
}) => {
  for (const ancho of ANCHOS) {
    await page.setViewportSize({ width: ancho, height: 900 })
    await page.goto("/biblioteca/buscar?q=soledad")
    const carta = page.getByRole("article").filter({ hasText: DATO })
    const guardar = carta.getByRole("button", { name: "Guardar en colección" })
    await expect(guardar).toBeVisible()
    const ver = carta.getByRole("link", { name: "Ver en el material" })
    dentro(await cajaDe(ver), await cajaDe(carta), `ver en el material a ${ancho}`)
    dentro(await cajaDe(guardar), await cajaDe(carta), `guardar a ${ancho}`)
    await guardar.click()
    const campo = carta.getByLabel("Nombre de la colección")
    await expect(campo).toBeVisible()
    const abierta = await cajaDe(carta)
    for (const [nombre, control] of [
      ["campo", campo],
      ["Guardar", carta.getByRole("button", { name: "Guardar", exact: true })],
      ["lista", carta.getByRole("list", { name: "Colecciones" })],
    ] as const) {
      dentro(await cajaDe(control), abierta, `${nombre} a ${ancho}`)
    }
    expect(await sobraDeAncho(page), `sobra a ${ancho}`).toBe(0)
    await capturar(page, `1c-buscar-guardar-${ancho}`)
  }
})
