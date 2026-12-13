import { expect, test } from "@playwright/test"
import { pool } from "../integration/db"
import { bloquearRedExterna, revisarConAxe } from "./ayudas"
import { AUTORA, CREDENCIAL, ORADORA, sembrarBiblioteca, sembrarVoces, vaciarBiblioteca } from "./biblioteca-escena"

// Runs only in the `escritorio` project: a computer, 1280 x 900. Change 5b-2: who speaks in a recording, confirmed or changed from the material's detail.

let materialId = ""

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await bloquearRedExterna(page)
  materialId = (await sembrarBiblioteca()).listo
  await sembrarVoces(materialId)
})

test.afterAll(async () => {
  // The materials go first (their voices and claims with them), then the author a confirmation created.
  await vaciarBiblioteca()
})

async function laVozPropuesta() {
  const { rows } = await pool.query<{ estado: string; rol: string; autor: string | null; autores: (string | null)[] }>(
    `select v.estado, v.rol, a.nombre as autor,
            (select array_agg(au.nombre order by f.tramo) from public.afirmaciones f
               left join public.autores au on au.id = f.autor_id where f.voz_id = v.id) as autores
     from public.voces v left join public.autores a on a.id = v.autor_id
     where v.material_id = $1 and v.etiqueta = 'speaker_1'`,
    [materialId],
  )
  return rows[0]
}

test("Coni sees the three voices and confirms the proposed one in one tap", async ({ page }) => {
  await page.goto("/biblioteca")
  await expect(page.getByText("1 voz por confirmar").filter({ visible: true })).toHaveCount(1)

  await page.goto(`/biblioteca/materiales/${materialId}`)
  const voces = page.getByRole("region", { name: "Voces" })
  await expect(voces.getByRole("listitem")).toHaveCount(3)
  await expect(voces.getByText("1 voz por confirmar")).toBeVisible()
  await expect(voces.getByText("«Le damos la palabra a Ana.» · 01:15")).toBeVisible()
  // Change 5c: the moderator's name was read on screen; the link opens the video where her voice starts.
  const video = voces.getByRole("link", { name: "escúchala en el video (21:30)" })
  await expect(video).toBeVisible()
  await expect(voces.getByText("Nombre tomado del video ·")).toBeVisible()
  await expect(video).toHaveAttribute("href", "https://www.youtube.com/watch?v=z2TSHNK8fY8&t=1290s")
  await expect(video).toHaveAttribute("target", "_blank")
  await expect(video).toHaveAttribute("rel", "noopener noreferrer")
  expect(await revisarConAxe(page, "voces del material")).toEqual([])

  await voces.getByRole("button", { name: `Confirmar ${ORADORA}` }).click()
  await expect(voces.getByText("1 voz por confirmar")).toHaveCount(0)
  await expect
    .poll(laVozPropuesta)
    .toEqual({ estado: "confirmada", rol: "expositor", autor: ORADORA, autores: [ORADORA, ORADORA] })
})

test("Coni changes who speaks in a voice and its role", async ({ page }) => {
  await page.goto(`/biblioteca/materiales/${materialId}`)
  const voces = page.getByRole("region", { name: "Voces" })
  await voces.getByRole("button", { name: `Cambiar ${ORADORA}` }).click()
  const editor = voces.getByRole("group", { name: "Quién habla en esta voz" })
  await expect(editor).toBeFocused()
  await editor.getByRole("radio", { name: "Modera" }).check()
  await editor.getByLabel("Autor", { exact: true }).fill("Daniela")
  await editor.getByRole("button", { name: `${AUTORA}, ${CREDENCIAL}` }).click()
  expect(await revisarConAxe(page, "cambiar voz")).toEqual([])
  await editor.getByRole("button", { name: "Guardar voz" }).click()
  await expect(editor).toHaveCount(0)
  await expect(voces.getByRole("button", { name: `Cambiar ${AUTORA}` }).first()).toBeVisible()
  await expect
    .poll(laVozPropuesta)
    .toEqual({ estado: "confirmada", rol: "moderador", autor: AUTORA, autores: [AUTORA, AUTORA] })
})
