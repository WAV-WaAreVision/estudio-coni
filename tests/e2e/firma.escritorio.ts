import { expect, test } from "@playwright/test"
import { ajustarPieza, leerFila, vaciarPiezasEIdeas } from "../integration/siembra"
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

// The same signatures at 1280 x 900: the block sits in the sign column and the post-signature view in the page.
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

const armados = () => disparosRegistrados().filter((disparo) => disparo.tarea === "armar")

for (const puerta of PUERTAS) {
  test(`${puerta.nombre} lands on the post-signature view on a computer`, async ({ page }) => {
    const id = await puerta.sembrar()
    const otra = await otroCarruselEsperando()
    const vista = (await leerFila(id)).version
    await page.goto(puerta.ruta(id))
    await puerta.preparar(page)
    await firmar(page, puerta)

    await expect(page).toHaveURL(conFirmada(vista + 1))
    await expect(page.getByText(puerta.confirmacion).first()).toBeVisible()
    await expect(siguienteA(page)).toHaveAttribute("href", `/guion/${otra}`)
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

test("the dropped block and the post-signature view on a computer", async ({ page }) => {
  const id = await CARRUSEL_1.sembrar()
  const otra = await otroCarruselEsperando()
  const vista = (await leerFila(id)).version
  let caida = true
  await page.route(
    (url) => url.pathname === `/guion/${id}`,
    (ruta) => (ruta.request().method() === "POST" && caida ? ruta.abort("internetdisconnected") : ruta.fallback()),
  )
  await page.goto(`/guion/${id}`)
  const barra = page.getByRole("region", { name: "Firma" })
  await expect(barra.getByTestId("anuncio-de-firma")).toHaveAttribute("aria-live", "polite")
  await firmar(page)

  await expect(barra.getByText("Reintentando solo · 1 de 3")).toBeVisible()
  await expect(barra.getByText(TEXTO_CAIDA)).toBeVisible({ timeout: 15_000 })
  await expect(barra.getByRole("button", { name: "Reintentar ahora" })).toBeVisible()
  expect(await revisarConAxe(page, "firma caída en el computador")).toEqual([])

  caida = false
  await barra.getByRole("button", { name: "Reintentar ahora" }).click()
  await expect(page).toHaveURL(conFirmada(vista + 1))
  await expect(page.getByRole("link", { name: /^Siguiente: carrusel de LinkedIn/ })).toHaveAttribute(
    "href",
    `/guion/${otra}`,
  )
  expect(await revisarConAxe(page, "después de firmar en el computador")).toEqual([])
  expect(armados()).toHaveLength(1)
})

test("every answer lost after the signature committed: «Reintentar ahora» shows it signed on a computer", async ({
  page,
}) => {
  const id = await CARRUSEL_1.sembrar()
  const vista = (await leerFila(id)).version
  let sinRespuesta = true
  await page.route(
    (url) => url.pathname === `/guion/${id}`,
    async (ruta) => {
      if (ruta.request().method() !== "POST" || !sinRespuesta) return ruta.fallback()
      await ruta.fetch()
      return ruta.abort("internetdisconnected")
    },
  )
  await page.goto(`/guion/${id}`)
  await firmar(page)
  await expect(page.getByText(TEXTO_CAIDA)).toBeVisible({ timeout: 15_000 })

  sinRespuesta = false
  await page.getByRole("button", { name: "Reintentar ahora" }).click()
  await expect(page).toHaveURL(conFirmada(vista + 1))
  await expect(page.getByText(ARMANDO)).toBeVisible()
  await expect(page.getByText(ESTO_CAMBIO)).toHaveCount(0)
  expect(armados()).toHaveLength(1)
})

test("nothing left to sign on a computer: one «Ir a Inicio», no «Siguiente»", async ({ page }) => {
  const id = await CARRUSEL_1.sembrar()
  await page.goto(`/guion/${id}`)
  await firmar(page)
  await expect(page.getByText("No queda nada por firmar.")).toBeVisible()
  await expect(page.getByRole("link", { name: "Ir a Inicio", exact: true })).toHaveCount(1)
  await expect(siguienteA(page)).toHaveCount(0)
  expect(await revisarConAxe(page, "nada por firmar en el computador")).toEqual([])
})

test("while the slides are built on a computer the focus is taken once and «Siguiente» survives the build", async ({
  page,
}) => {
  const id = await CARRUSEL_1.sembrar()
  await otroCarruselEsperando()
  await page.goto(`/guion/${id}`)
  await firmar(page)
  await focoEn(page, new RegExp(`^${ARMANDO}`))

  const listo = page.getByRole("link", { name: "Listo por ahora", exact: true })
  await listo.focus()
  await ajustarPieza(id, {})
  await esperarRedibujos(page)
  await expect(listo).toBeFocused()
  await expect(siguienteA(page)).toBeVisible()
})

test("reel gate 1 on a computer: «Deshacer» keeps the focus, undoes, and the window hands the focus on", async ({
  page,
}) => {
  const id = await GUION.sembrar()
  await otroCarruselEsperando()
  await page.goto(GUION.ruta(id))
  await GUION.preparar(page)
  await firmar(page, GUION)

  const deshacer = page.getByRole("button", { name: "Deshacer" })
  await expect(deshacer).toBeFocused()
  await expect(siguienteA(page)).toBeVisible()
  await esperarRedibujos(page, 1)
  await expect(deshacer).toBeFocused()
  await expect(deshacer).toHaveCount(0, { timeout: 10_000 })
  await focoEn(page, new RegExp(GRABANDO))
  await expect(siguienteA(page)).toBeVisible()

  // A second signature of another script, undone inside its window under «Siguiente».
  const otro = await GUION.sembrar()
  await page.goto(GUION.ruta(otro))
  await GUION.preparar(page)
  await firmar(page, GUION)
  await page.getByRole("button", { name: "Deshacer" }).click()
  await expect(page.getByText("Listo, no grabé nada. Puedes seguir revisando.")).toBeVisible()
  expect((await leerFila(otro)).estado).toBe("guion_por_aprobar")
})
