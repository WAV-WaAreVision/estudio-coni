import { type ArchivoDeCarpeta, carpetaDe, nombreDe, type TipoEnLote } from "./clasificar"

export const IMAGENES_POR_MATERIAL = 200

export interface MaterialPropuesto<A extends ArchivoDeCarpeta> {
  /** Stable while the list does not change: the key of the row on the screen. */
  id: string
  tipo: TipoEnLote
  titulo: string
  archivos: A[]
}

const orden = new Intl.Collator("es", { numeric: true, sensitivity: "base" })
const sinExtension = (nombre: string) => nombre.replace(/\.[^.]+$/, "")
const LARGO_DE_TITULO = 200
/** Images picked one by one, where the browser cannot open a folder. */
export const SIN_CARPETA = "Imágenes"

/** What the images of a subfolder are called: its name, after its parent's when another of these has the same one. */
export function nombrarCarpetas(carpetas: ReadonlySet<string>): (carpeta: string) => string {
  const nombreDeGrupo = (carpeta: string) => (carpeta === "" ? SIN_CARPETA : nombreDe(carpeta))
  const veces = new Map<string, number>()
  for (const carpeta of carpetas) veces.set(nombreDeGrupo(carpeta), (veces.get(nombreDeGrupo(carpeta)) ?? 0) + 1)
  return (carpeta) => {
    const nombre = nombreDeGrupo(carpeta)
    const padre = nombreDe(carpetaDe(carpeta))
    return (veces.get(nombre) ?? 0) > 1 && padre !== "" ? `${padre} / ${nombre}` : nombre
  }
}

/**
 * The images of one subfolder are one material, in the natural order of their names; every other file is its own.
 * `nombrar` gives the title of a subfolder; by default it knows only the subfolders of these files.
 */
export function agrupar<A extends ArchivoDeCarpeta & { tipo: TipoEnLote }>(
  archivos: readonly A[],
  nombrar?: (carpeta: string) => string,
): MaterialPropuesto<A>[] {
  const sueltos: MaterialPropuesto<A>[] = []
  const porCarpeta = new Map<string, A[]>()
  for (const archivo of archivos) {
    if (archivo.tipo === "imagen") {
      const carpeta = carpetaDe(archivo.ruta)
      porCarpeta.set(carpeta, [...(porCarpeta.get(carpeta) ?? []), archivo])
    } else {
      const titulo = sinExtension(nombreDe(archivo.ruta)).slice(0, LARGO_DE_TITULO)
      sueltos.push({ id: archivo.ruta, tipo: archivo.tipo, titulo, archivos: [archivo] })
    }
  }
  const tituloDe = nombrar ?? nombrarCarpetas(new Set(porCarpeta.keys()))
  const imagenes = [...porCarpeta].flatMap(([carpeta, lista]) => {
    const ordenadas = [...lista].sort((a, b) => orden.compare(a.ruta, b.ruta))
    const partes = Math.ceil(ordenadas.length / IMAGENES_POR_MATERIAL)
    const base = tituloDe(carpeta).slice(0, LARGO_DE_TITULO - 20)
    return Array.from({ length: partes }, (_, parte) => ({
      id: `${carpeta}/#${parte + 1}`,
      tipo: "imagen" as const,
      titulo: partes === 1 ? base : `${base} (parte ${parte + 1} de ${partes})`,
      archivos: ordenadas.slice(parte * IMAGENES_POR_MATERIAL, (parte + 1) * IMAGENES_POR_MATERIAL),
    }))
  })
  return [...sueltos, ...imagenes].sort((a, b) => orden.compare(a.id, b.id))
}
