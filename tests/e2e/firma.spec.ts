import { expect, type Page, test } from "@playwright/test"
import { diaCorto } from "@/lib/dominio/fechas"
import { ajustarPieza, leerFila, proponerFecha, vaciarPiezasEIdeas } from "../integration/siembra"
import {
  bloquearRedExterna,
  configurarServicios,
  disparosRegistrados,
  limpiarDisparos,
  revisarConAxe,
  simularMedios,
} from "./ayudas"
import { avatarYaVisto } from "./escena"
import {
  ARMANDO,
  CARRUSEL_1,
  conFirmada,
  conProduccion,
  ESTO_CAMBIO,
  esperarRedibujos,
  firmar,
  focoEn,
  GRABANDO,
  GUION,
  otroCarruselEsperando,
  PUERTAS,
  siguienteA,
  soltarProduccion,
  TEXTO_CAIDA,
} from "./firma-puertas"

// Change 28b on the phone: the signature that retries, the dropped block, and the post-signature view of every gate.

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  await simularMedios(page)
  await vaciarPiezasEIdeas()
  limpiarDisparos()
  await configurarServicios()
  await conProduccion()
  await avatarYaVisto()
})

test.afterAll(async () => {
  await soltarProduccion()
  await vaciarPiezasEIdeas()
})

/** Only the Server Action's POST to this screen; the page itself and its redraws go through. */
const esLaFirma = (id: string) => (url: URL) => url.pathname === `/guion/${id}`

const armados = () => disparosRegistrados().filter((disparo) => disparo.tarea === "armar")

for (const puerta of PUERTAS) {
  test(`${puerta.nombre} lands on the post-signature view and stays there through the redraws`, async ({ page }) => {
    const id = await puerta.sembrar()
    const otra = await otroCarruselEsperando()
    const vista = (await leerFila(id)).version
    await page.goto(puerta.ruta(id))
    await puerta.preparar(page)
    await firmar(page, puerta)

    await expect(page).toHaveURL(conFirmada(vista + 1))
    await expect(page.getByText(puerta.confirmacion).first()).toBeVisible()
    await expect(siguienteA(page)).toHaveAttribute("href", `/guion/${otra}`)
    await expect(page.getByRole("link", { name: "Listo por ahora", exact: true })).toHaveAttribute("href", "/")
    if (puerta.deshacer) await expect(page.getByRole("button", { name: "Deshacer" })).toBeFocused()
    else await focoEn(page, puerta.confirmacion)
    expect(await leerFila(id)).toMatchObject({ estado: puerta.estado, version: vista + 1 })

    // A screen that polls redraws on its own address with `?v=`: the signed address and the view stay. A scheduled
    // piece's screen does not poll, so there is no redraw to wait for.
    if (puerta.sondea) {
      await esperarRedibujos(page, 1)
      await expect(page).toHaveURL(conFirmada(vista + 1))
      await expect(siguienteA(page)).toBeVisible()
    }
  })
}

test("a signature with no network says each retry, drops calmly, and signs once when the network is back", async ({
  page,
}) => {
  const id = await CARRUSEL_1.sembrar()
  const vista = (await leerFila(id)).version
  let caida = true
  await page.route(esLaFirma(id), (ruta) =>
    ruta.request().method() === "POST" && caida ? ruta.abort("internetdisconnected") : ruta.fallback(),
  )
  await page.goto(`/guion/${id}`)

  // The live region is already in the accessibility tree, empty, before anything is said into it.
  const anuncio = page.getByTestId("anuncio-de-firma")
  await expect(anuncio).toHaveAttribute("aria-live", "polite")
  await expect(anuncio).toBeEmpty()
  expect(await anuncio.evaluate((nodo) => getComputedStyle(nodo).display)).not.toBe("none")
  expect(await anuncio.evaluate((nodo) => getComputedStyle(nodo).visibility)).toBe("visible")

  await firmar(page)
  for (const n of [1, 2, 3]) await expect(anuncio).toHaveText(`Reintentando solo · ${n} de 3`)
  await expect(page.getByText(TEXTO_CAIDA)).toBeVisible({ timeout: 15_000 })
  await expect(anuncio).toBeEmpty()
  expect(await revisarConAxe(page, "firma caída")).toEqual([])
  expect((await leerFila(id)).version).toBe(vista)
  expect(armados()).toHaveLength(0)

  caida = false
  await page.getByRole("button", { name: "Reintentar ahora" }).click()

  await expect(page).toHaveURL(conFirmada(vista + 1))
  await expect(page.getByText(ARMANDO)).toBeVisible()
  expect(await leerFila(id)).toMatchObject({ estado: "armando_carrusel", version: vista + 1 })
  expect(armados()).toHaveLength(1)
})

test("«Volver a la pieza» closes the dropped block and sliding again signs", async ({ page }) => {
  const id = await CARRUSEL_1.sembrar()
  const vista = (await leerFila(id)).version
  let caida = true
  await page.route(esLaFirma(id), (ruta) =>
    ruta.request().method() === "POST" && caida ? ruta.abort("internetdisconnected") : ruta.fallback(),
  )
  await page.goto(`/guion/${id}`)
  await firmar(page)
  await page.getByRole("button", { name: "Volver a la pieza" }).click({ timeout: 15_000 })

  await expect(page.getByText(TEXTO_CAIDA)).toHaveCount(0)
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused()
  caida = false
  await firmar(page)
  await expect(page.getByText(ARMANDO)).toBeVisible()
  // Signed exactly once: one version step and one build started.
  expect(await leerFila(id)).toMatchObject({ estado: "armando_carrusel", version: vista + 1 })
  expect(armados()).toHaveLength(1)
})

test("an answer lost after the signature committed is retried and signs only once", async ({ page }) => {
  const id = await CARRUSEL_1.sembrar()
  const vista = (await leerFila(id)).version
  let primera = true
  await page.route(esLaFirma(id), async (ruta) => {
    if (ruta.request().method() !== "POST" || !primera) return ruta.fallback()
    primera = false
    // The server signs; the answer never reaches the phone.
    await ruta.fetch()
    return ruta.abort("internetdisconnected")
  })
  await page.goto(`/guion/${id}`)
  await firmar(page)

  await expect(page.getByText("Reintentando solo · 1 de 3")).toBeVisible()
  await expect(page).toHaveURL(conFirmada(vista + 1))
  await expect(page.getByText(TEXTO_CAIDA)).toHaveCount(0)
  await expect(page.getByText(ESTO_CAMBIO)).toHaveCount(0)
  expect(await leerFila(id)).toMatchObject({ estado: "armando_carrusel", version: vista + 1 })
  expect(armados()).toHaveLength(1)
})

test("every answer lost after the signature committed: «Reintentar ahora» shows it signed, never «Esto cambió»", async ({
  page,
}) => {
  const id = await CARRUSEL_1.sembrar()
  const vista = (await leerFila(id)).version
  let sinRespuesta = true
  let llegaron = 0
  await page.route(esLaFirma(id), async (ruta) => {
    if (ruta.request().method() !== "POST" || !sinRespuesta) return ruta.fallback()
    // Every try reaches the server (the first one signs, the retries find it signed); no answer reaches the phone.
    await ruta.fetch()
    llegaron += 1
    return ruta.abort("internetdisconnected")
  })
  await page.goto(`/guion/${id}`)
  await firmar(page)

  await expect(page.getByText(TEXTO_CAIDA)).toBeVisible({ timeout: 15_000 })
  expect(llegaron).toBe(4)
  expect(await leerFila(id)).toMatchObject({ estado: "armando_carrusel", version: vista + 1 })

  sinRespuesta = false
  await page.getByRole("button", { name: "Reintentar ahora" }).click()
  await expect(page).toHaveURL(conFirmada(vista + 1))
  await expect(page.getByText(ARMANDO)).toBeVisible()
  await expect(page.getByText(ESTO_CAMBIO)).toHaveCount(0)
  expect(await leerFila(id)).toMatchObject({ estado: "armando_carrusel", version: vista + 1 })
  expect(armados()).toHaveLength(1)
})

test("after signing, one tap goes to the piece that goes out first", async ({ page }) => {
  const firmada = await CARRUSEL_1.sembrar()
  const tarde = await otroCarruselEsperando("Cuando la pareja deja de conversar")
  const pronto = await otroCarruselEsperando()
  await proponerFecha(tarde, "2099-12-10T22:00:00.000Z")
  await proponerFecha(pronto, "2099-12-08T22:00:00.000Z")
  await page.goto(`/guion/${firmada}`)
  await firmar(page)

  const siguiente = page.getByRole("link", {
    name: `Siguiente: carrusel de LinkedIn · ${diaCorto("2099-12-08T22:00:00.000Z", "America/Santiago")}`,
  })
  await expect(siguiente).toBeVisible()
  await expect(page.getByRole("link", { name: "Listo por ahora", exact: true })).toHaveAttribute("href", "/")
  expect(await revisarConAxe(page, "después de firmar")).toEqual([])

  await siguiente.click()
  await expect(page).toHaveURL(new RegExp(`/guion/${pronto}$`))
  await expect(page.getByRole("slider", { name: "Desliza para firmar" })).toBeVisible()
})

test("after signing the last piece it says nothing is left and only offers Inicio", async ({ page }) => {
  const id = await CARRUSEL_1.sembrar()
  await page.goto(`/guion/${id}`)
  await firmar(page)

  await expect(page.getByText("No queda nada por firmar.")).toBeVisible()
  await expect(page.getByRole("link", { name: "Ir a Inicio", exact: true })).toHaveCount(1)
  await expect(page.getByRole("link", { name: "Ir a Inicio", exact: true })).toHaveAttribute("href", "/")
  await expect(page.getByRole("link", { name: /^Siguiente:/ })).toHaveCount(0)
  await expect(page.getByRole("link", { name: "Listo por ahora", exact: true })).toHaveCount(0)
  expect(await revisarConAxe(page, "nada por firmar")).toEqual([])
})

test("a stale or foreign ?firmada= shows the screen as usual", async ({ page }) => {
  const id = await CARRUSEL_1.sembrar()
  const { version } = await leerFila(id)
  await page.goto(`/guion/${id}?firmada=${version + 5}`)
  await expect(page.getByRole("slider", { name: "Desliza para firmar" })).toBeVisible()
  await expect(page.getByText("No queda nada por firmar.")).toHaveCount(0)
})

test("while the slides are built the confirmation took the focus once, and «Siguiente» survives the build's version", async ({
  page,
}) => {
  const id = await CARRUSEL_1.sembrar()
  await otroCarruselEsperando()
  await page.goto(`/guion/${id}`)
  await firmar(page)
  await expect(siguienteA(page)).toBeVisible()
  await focoEn(page, new RegExp(`^${ARMANDO}`))

  // She moves on (a reader's cursor, no tap): the refreshes every 4 s must not pull the focus back.
  const listo = page.getByRole("link", { name: "Listo por ahora", exact: true })
  await listo.focus()
  // The build claims the piece: the version moves on while it stays in armando_carrusel.
  await ajustarPieza(id, {})
  await esperarRedibujos(page)
  await expect(listo).toBeFocused()
  await expect(siguienteA(page)).toBeVisible()
  expect((await leerFila(id)).estado).toBe("armando_carrusel")
})

async function firmarElGuion(page: Page): Promise<string> {
  const id = await GUION.sembrar()
  await otroCarruselEsperando()
  await page.goto(GUION.ruta(id))
  await GUION.preparar(page)
  await firmar(page, GUION)
  await expect(page.getByText("Firmaste", { exact: true })).toBeVisible()
  return id
}

test("reel gate 1: «Deshacer» keeps the focus through a refresh, and the focus moves to the recording when it closes", async ({
  page,
}) => {
  await firmarElGuion(page)
  const deshacer = page.getByRole("button", { name: "Deshacer" })
  await expect(deshacer).toBeFocused()
  await expect(siguienteA(page)).toBeVisible()
  await esperarRedibujos(page, 1)
  await expect(deshacer).toBeFocused()

  await expect(deshacer).toHaveCount(0, { timeout: 10_000 })
  await focoEn(page, new RegExp(GRABANDO))
  await expect(siguienteA(page)).toBeVisible()
})

test("reel gate 1: «Deshacer» under «Siguiente» still undoes the signature", async ({ page }) => {
  const id = await firmarElGuion(page)
  await expect(siguienteA(page)).toBeVisible()
  await page.getByRole("button", { name: "Deshacer" }).click()
  await expect(page.getByText("Listo, no grabé nada. Puedes seguir revisando.")).toBeVisible()
  await expect(page.getByRole("slider", { name: "Desliza para firmar" })).toBeVisible()
  expect(await leerFila(id)).toMatchObject({ estado: "guion_por_aprobar", puerta1_hash: null })
})
