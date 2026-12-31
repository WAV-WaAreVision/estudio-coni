import { randomUUID } from "node:crypto"
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, type Page } from "@playwright/test"
import { CONI, pool } from "../integration/db"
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

interface MaterialSembrado {
  titulo: string
  estado: "listo" | "procesando" | "fallido"
  motivo?: string
  /** A run has it now. */
  enProceso?: boolean
  /** Topics of its ideas, by name. */
  temas?: readonly string[]
}

/** A folder of the author, as the upload and the task leave it. The scene's topics are from before the upload. */
export async function sembrarCarpeta(carpeta: {
  materiales: MaterialSembrado[]
  gastado?: number
  repetidos?: number
  estado?: "procesando" | "terminado" | "coni" | "desvio"
}): Promise<string> {
  const { materiales, gastado = 0, repetidos = 0, estado = "procesando" } = carpeta
  await pool.query("update public.temas set creado_en = now() - interval '1 day'")
  const pausa = estado === "coni" || estado === "desvio" ? estado : null
  const { rows } = await pool.query<{ id: string; autor_id: string }>(
    `insert into public.lotes (autor_id, rol, archivos, repetidos, estimado_min_usd, estimado_max_usd, desglose,
       declaracion_sin_pacientes_en, creado_por, creado_en, subida_cerrada_en, terminado_en, pausado_en, motivo_pausa)
     select id, 'referente', $2, $3, 0.4, 1, '{}', now(), $4, now() - interval '1 hour', now(),
            case when $5 then now() end, case when $6::text is not null then now() end, $6
       from public.autores where nombre = $1 returning id, autor_id`,
    [AUTORA, materiales.length, repetidos, CONI, estado === "terminado", pausa],
  )
  const lote = rows[0]
  if (!lote) throw new Error("No se creó la carpeta de la escena")
  for (const [n, m] of materiales.entries()) {
    const { rows: creados } = await pool.query<{ id: string }>(
      `insert into public.materiales (titulo, tipo, autor_id, rol, texto_pegado, declaracion_sin_pacientes_en,
         subido_por, estado, motivo_fallo, lote_id, confirmado_en, corrida_desde, corrida_id, creado_en)
       values ($1, 'documento', $2, 'referente', 'texto de la escena', now(), $3, $4, $5, $6, now(),
               case when $7 then now() end, case when $7 then 'run_escena' end,
               now() - interval '1 hour' + $8 * interval '1 second') returning id`,
      [m.titulo, lote.autor_id, CONI, m.estado, m.motivo ?? null, lote.id, m.enProceso ?? false, n],
    )
    const id = creados[0]?.id
    for (const tema of m.temas ?? [])
      await pool.query(
        `insert into public.afirmaciones
           (material_id, autor_id, tramo, ubicacion, texto, cita, tipo, evidencia, tema_id)
         select $1, $2, 0, '{"pagina":1}'::jsonb, 'Idea de la escena sobre ' || $3::text, 'cita', 'dato', 'opinion',
                (select id from public.temas where nombre = $3)`,
        [id, lote.autor_id, tema],
      )
    if (n === 0 && gastado > 0) {
      const clave = `material:${id}:escena:${randomUUID()}`
      await pool.query(
        `insert into public.gastos (proveedor, paso, mes, estimado_usd, real_usd, estado, clave)
         values ('anthropic', 'afirmaciones', date_trunc('month', now())::date, $1, $1, 'confirmado', $2)`,
        [gastado, clave],
      )
      // A finished folder takes no new spend: here it was spent before it ended.
      await pool.query("update public.gastos set lote_id = $2 where clave = $1", [clave, lote.id])
    }
  }
  return lote.id
}
