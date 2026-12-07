// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

const RAIZ = join(__dirname, "..", "..")

function archivos(carpeta: string): string[] {
  const salida: string[] = []
  for (const nombre of readdirSync(join(RAIZ, carpeta))) {
    const ruta = join(carpeta, nombre)
    if (statSync(join(RAIZ, ruta)).isDirectory()) salida.push(...archivos(ruta))
    else if (nombre.endsWith(".tsx") || nombre.endsWith(".ts")) salida.push(ruta)
  }
  return salida
}

const leer = (ruta: string) => readFileSync(join(RAIZ, ruta), "utf-8")

// Spec 28a, section 3: the screens reached from several places. Every other screen keeps its fixed parent.
const INTELIGENTES = [
  "app/(app)/guion/[id]/pantalla-guion.tsx",
  "app/(app)/guion/[id]/pantalla-carrusel.tsx",
  "app/(app)/guion/[id]/puerta-2-carrusel.tsx",
  "app/(app)/video/[id]/pantalla-video.tsx",
  "components/estado-sencillo.tsx",
  "app/(app)/calendario/page.tsx",
  "app/(app)/ideas/banco-de-ideas.tsx",
]

describe("where the smart «Volver» goes (change 28a)", () => {
  it("is on the piece screens, Calendario and the ideas bank, instead of a fixed Inicio", () => {
    for (const ruta of INTELIGENTES) {
      expect(leer(ruta), ruta).toContain("<VolverInteligente />")
      expect(leer(ruta), ruta).not.toMatch(/<Volver\b/)
    }
  })

  it("is nowhere else", () => {
    const otros = [...archivos("app"), ...archivos("components")]
      .filter((ruta) => !INTELIGENTES.includes(ruta) && ruta !== "components/ui/volver-inteligente.tsx")
      .filter((ruta) => leer(ruta).includes("VolverInteligente"))
    expect(otros).toEqual([])
  })
})
