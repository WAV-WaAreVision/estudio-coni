import {
  BookmarkSimple,
  CalendarCheck,
  FileText,
  MagnifyingGlass,
  Quotes,
  Shuffle,
  Tag,
  Users,
} from "@phosphor-icons/react/dist/ssr"
import { ICONO } from "@/components/ui/icono"
import { MenuDeSecciones } from "@/components/ui/menu-de-secciones"
import { Pestanas } from "@/components/ui/pestanas"
import { RUTA_DE_AUTORES } from "@/lib/dominio/biblioteca/autores"
import { RUTA_DE_MATERIALES } from "@/lib/dominio/biblioteca/filtros"
import { RUTA_DE_GANCHOS } from "@/lib/dominio/biblioteca/filtros-de-ganchos"
import { RUTA_DE_TEMAS } from "@/lib/dominio/biblioteca/filtros-de-temas"
import { RUTA_DE_SEMANA } from "@/lib/dominio/biblioteca/semana"
import { RUTA_DE_BUSCAR } from "@/lib/dominio/buscador"
import { RUTA_DE_COLECCIONES } from "@/lib/dominio/colecciones"
import { RUTA_DEL_TALLER } from "@/lib/dominio/taller/seleccion"

// The Biblioteca's sections in Conidolly (batches 3 and 5, change 6b's hooks library, change 21a's Taller and change
// 1-A's search and change 1-C's collections).
const SECCIONES = [
  { valor: "materiales", etiqueta: "Materiales", href: RUTA_DE_MATERIALES, Icono: FileText },
  { valor: "autores", etiqueta: "Autores", href: RUTA_DE_AUTORES, Icono: Users },
  { valor: "temas", etiqueta: "Temas", href: RUTA_DE_TEMAS, Icono: Tag },
  { valor: "buscar", etiqueta: "Buscar", href: RUTA_DE_BUSCAR, Icono: MagnifyingGlass },
  { valor: "colecciones", etiqueta: "Colecciones", href: RUTA_DE_COLECCIONES, Icono: BookmarkSimple },
  { valor: "taller", etiqueta: "Taller", href: RUTA_DEL_TALLER, Icono: Shuffle },
  { valor: "semana", etiqueta: "Semana", href: RUTA_DE_SEMANA, Icono: CalendarCheck },
  { valor: "ganchos", etiqueta: "Ganchos", href: RUTA_DE_GANCHOS, Icono: Quotes },
] as const

type Seccion = (typeof SECCIONES)[number]["valor"]

const ETIQUETA = "Secciones de la Biblioteca"

/**
 * Tabs from md up; below it the sections do not fit one row, so the phone gets a section
 * menu (eight of them). Both are drawn and CSS hides one, so only one is ever in the accessibility tree.
 */
export function NavDeBiblioteca({ actual }: { actual: Seccion }) {
  const opciones = SECCIONES.map(({ Icono, ...seccion }) => ({
    ...seccion,
    icono: <Icono aria-hidden="true" size={ICONO.medio} />,
  }))
  return (
    <>
      <MenuDeSecciones
        etiqueta={ETIQUETA}
        nombreDelBoton="Sección de la Biblioteca"
        actual={actual}
        opciones={opciones}
        className="md:hidden"
      />
      <Pestanas etiqueta={ETIQUETA} actual={actual} compacta opciones={opciones} className="hidden md:block" />
    </>
  )
}
