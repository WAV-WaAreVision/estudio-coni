import { expect, type Page, test } from "@playwright/test"
import { pool } from "../integration/db"
import { bloquearRedExterna, capturar } from "./ayudas"
import {
  cambiarComoConi,
  FRASE_QUE_NO_CALZA,
  limpiarListas,
  revisarSinBarraEncima,
  sembrarListas,
} from "./listas-escena"
import { cajaDe, controlesBajos, ladoALado, sobraDeAncho } from "./medidas-de-escritorio"

// Runs only in the `escritorio` project; each describe sets its width.
const PANTALLAS = [
  { nombre: "listas", ruta: "/ajustes/listas", titulo: "Listas de etiquetas" },
  { nombre: "listas-borrador", ruta: "/ajustes/listas/dolor-linkedin", titulo: "Dolor en LinkedIn" },
  { nombre: "listas-historial", ruta: "/ajustes/listas/gancho/historial", titulo: "Historial de Tipo de gancho" },
  { nombre: "listas-no-calzo", ruta: "/ajustes/listas/no-calzo", titulo: "Lo que no calzó" },
] as const

const CAPTURAR = process.env.CAPTURAS_DE_LISTAS === "1"

// Long words and phrases, as Coni and the extraction write them: they wrap, never push the page sideways.
const VALOR_LARGO =
  "Salud mental en el trabajo cuando el equipo no tiene tiempo ni espacio para hablar de lo que le pasa"
const FRASE_LARGA =
  "Volver al trabajo después del posnatal con la sensación de que todo el equipo espera que rindas igual que antes, sin red de apoyo"

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  const escena = await sembrarListas()
  await pool.query(
    `insert into public.afirmacion_marcas (afirmacion_id, marca, red, valor, frase, certeza, por_que, version_id, origen)
     select $1, 'publico', 'linkedin', 'otro', $2, 'media', $3, v.id, 'extraccion'
       from public.versiones_de_vocabulario v
      where v.lista = 'publico' and v.red = 'linkedin' and v.estado = 'vigente'`,
    [
      escena.antiguo,
      FRASE_LARGA,
      "habla de madres que vuelven del posnatal y ninguna audiencia de LinkedIn las nombra",
    ],
  )
  await cambiarComoConi(
    "gancho",
    "todas",
    (valores) => ({
      valores: valores.map((v) => (v.valor === "detras_de_escena" ? { ...v, retirado: true } : v)),
      cambios: [{ accion: "retira", valor: "detras_de_escena", destino: null }],
    }),
    { motivo: "Casi no sale" },
  )
  await cambiarComoConi(
    "dolor",
    "linkedin",
    (valores) => ({
      valores: [
        ...valores.map((v) => (v.valor === "rrhh_tarde" ? { ...v, retirado: true } : v)),
        {
          valor: "salud_mental_en_el_trabajo",
          etiqueta: VALOR_LARGO,
          descripcion: "Ansiedad o agotamiento en los equipos.",
        },
      ],
      cambios: [
        { accion: "fusiona", valor: "rrhh_tarde", destino: "liderar_incertidumbre" },
        { accion: "agrega", valor: "salud_mental_en_el_trabajo", destino: null },
      ],
    }),
    { motivo: "Ordenar los dolores", soloBorrador: true },
  )
})

test.afterEach(limpiarListas)

async function abrir(page: Page, ruta: string, titulo: string): Promise<void> {
  await page.goto(ruta)
  await expect(page.getByRole("heading", { level: 1, name: titulo })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
}

for (const ancho of [375, 768, 1024, 1280]) {
  test.describe(`at ${ancho} px`, () => {
    test.use({ viewport: { width: ancho, height: 900 } })

    for (const pantalla of PANTALLAS) {
      test(`${pantalla.nombre} fits ${ancho} px, takes two columns from 768 and passes axe`, async ({ page }) => {
        await abrir(page, pantalla.ruta, pantalla.titulo)
        expect(await sobraDeAncho(page), `${pantalla.nombre} a ${ancho}`).toBeLessThanOrEqual(0)
        const nav = page.getByTestId("listas-nav")
        const detalle = page.getByTestId("listas-detalle")
        if (ancho >= 1280) {
          ladoALado(await cajaDe(nav), await cajaDe(detalle), `${pantalla.nombre} a ${ancho}`)
        } else if (ancho >= 768) {
          const izquierda = await cajaDe(nav)
          const derecha = await cajaDe(detalle)
          expect(derecha.left, "dos columnas").toBeGreaterThanOrEqual(izquierda.right)
          expect(Math.abs(derecha.top - izquierda.top), "misma altura").toBeLessThanOrEqual(1)
        } else if (pantalla.nombre === "listas") {
          expect((await cajaDe(detalle)).top, "una columna").toBeGreaterThanOrEqual((await cajaDe(nav)).bottom)
        } else {
          await expect(nav).toBeHidden()
        }
        expect(await controlesBajos(page), `${pantalla.nombre} a ${ancho}`).toEqual([])
        expect(await revisarSinBarraEncima(page, `${pantalla.nombre} a ${ancho}`)).toEqual([])
        if (CAPTURAR) await capturar(page, `${pantalla.nombre}-${ancho}`, { completa: true })
      })
    }

    test(`the draft banner reads first and keeps its lines, motivo and Publicar together at ${ancho} px`, async ({
      page,
    }) => {
      await abrir(page, "/ajustes/listas/dolor-linkedin", "Dolor en LinkedIn")
      const banner = page.getByRole("region", { name: "Cambios sin publicar" })
      await expect(banner).toContainText(`Agrega «${VALOR_LARGO}».`)
      const detalle = await cajaDe(page.getByTestId("listas-detalle"))
      const caja = await cajaDe(banner)
      expect(Math.abs(caja.top - detalle.top), "el banner va primero").toBeLessThanOrEqual(1)
      const motivo = await cajaDe(banner.getByLabel("Motivo"))
      const publicar = await cajaDe(banner.getByRole("button", { name: "Publicar" }))
      expect(publicar.top - motivo.bottom, "Publicar bajo el motivo").toBeLessThan(40)
      // Retired values come last.
      const retirados = await cajaDe(page.getByRole("region", { name: "Retirados" }))
      const valores = await cajaDe(page.getByRole("region", { name: "Valores" }))
      expect(retirados.top).toBeGreaterThan(valores.bottom)
      expect(await sobraDeAncho(page)).toBeLessThanOrEqual(0)
      if (CAPTURAR) await capturar(page, `listas-banner-${ancho}`)
    })

    test(`Lo que no calzó with a selection fits ${ancho} px in each of its three modes`, async ({ page }) => {
      await abrir(page, "/ajustes/listas/no-calzo", "Lo que no calzó")
      await page.waitForLoadState("networkidle")
      await expect(page.getByRole("region", { name: "Público en LinkedIn" })).toContainText(FRASE_LARGA)
      const grupo = page.getByRole("region", { name: "Dolor en Instagram" })
      await grupo.getByRole("checkbox", { name: FRASE_QUE_NO_CALZA }).check()
      const modos = [
        { boton: "Crear valor", nombre: "crear" },
        { boton: "Asignar a…", nombre: "asignar" },
        { boton: "Otro está bien", nombre: "otro" },
      ]
      for (const modo of modos) {
        await grupo.getByRole("button", { name: modo.boton }).click()
        expect(await sobraDeAncho(page), `${modo.nombre} a ${ancho}`).toBeLessThanOrEqual(0)
        expect(await revisarSinBarraEncima(page, `no calzó, ${modo.nombre}, a ${ancho}`)).toEqual([])
        if (CAPTURAR) await capturar(page, `listas-no-calzo-${modo.nombre}-${ancho}`, { completa: true })
        await grupo.getByRole("button", { name: /^(Cerrar|Volver)$/ }).click()
      }
    })
  })
}
