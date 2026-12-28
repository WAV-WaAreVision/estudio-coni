import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, type Page } from "@playwright/test"
import { pool } from "../integration/db"
import { AUTORA, CREDENCIAL } from "./biblioteca-escena"

/** A folder on disk with these files; the content of each one is its own path unless given. */
export function carpetaCon(archivos: Record<string, string | null>): string {
  const raiz = join(mkdtempSync(join(tmpdir(), "carpeta-8a-")), "Material de Coni")
  for (const [ruta, contenido] of Object.entries(archivos)) {
    const destino = join(raiz, ruta)
    mkdirSync(join(destino, ".."), { recursive: true })
    writeFileSync(destino, contenido ?? `${raiz}/${ruta}`)
  }
  return raiz
}

/** Coni's own example: 45 images and 3 videos. */
export const EJEMPLO_DE_CONI = (): string =>
  carpetaCon({
    ...Object.fromEntries(Array.from({ length: 45 }, (_, i) => [`Láminas/${i + 1}.png`, null])),
    ...Object.fromEntries(["Apego", "Deseo", "Límites"].map((nombre) => [`${nombre}.mp4`, null])),
  })

export async function elegirCarpeta(page: Page, carpeta: string): Promise<void> {
  await page.getByLabel("Carpeta", { exact: true }).setInputFiles(carpeta)
  await expect(page.getByRole("heading", { name: /^Listos para subir/ })).toBeVisible({ timeout: 30_000 })
}

export async function responder(page: Page): Promise<void> {
  await page.getByLabel("Autor", { exact: true }).fill("Daniela")
  await page.getByRole("button", { name: `${AUTORA}, ${CREDENCIAL}` }).click()
  await page.getByRole("radio", { name: "Referente" }).check()
  await page.getByRole("checkbox", { name: "Nada de esta carpeta contiene datos de pacientes" }).check()
}

/** The screens a person looks at before approving the change (never compared by the run). */
export async function capturar(page: Page, nombre: string): Promise<void> {
  const capturas = join(__dirname, "../../test-results/capturas-8a")
  mkdirSync(capturas, { recursive: true })
  // From the top, or the fixed bar is drawn in the middle of the page.
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: join(capturas, `${nombre}.png`), fullPage: true })
}

export async function materialesDeLotes(): Promise<{ id: string; tipo: string; titulo: string; imagenes: number }[]> {
  const { rows } = await pool.query<{ id: string; tipo: string; titulo: string; imagenes: number }>(
    `select m.id, m.tipo, m.titulo, count(a.*)::int as imagenes
       from public.materiales m left join public.materiales_archivos a on a.material_id = m.id
      where m.lote_id is not null and m.confirmado_en is not null group by m.id order by m.titulo`,
  )
  return rows
}
