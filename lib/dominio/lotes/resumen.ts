export interface IdeaDeLote {
  /** `id` null: somebody of the audience, whose name nobody knows. */
  autor: { id: string | null; nombre: string }
  /** Null until the ten-minute maintenance groups it. */
  tema: { id: string; nombre: string; creado_en: string } | null
}

interface Grupo<Id = string> {
  id: Id
  nombre: string
  ideas: number
}

export interface ResumenDeIdeas {
  total: number
  sinTema: number
  /** `nuevo`: born since the folder was uploaded. */
  temas: (Grupo & { nuevo: boolean })[]
  autores: Grupo<string | null>[]
}

const masIdeasPrimero = (a: Grupo<string | null>, b: Grupo<string | null>) =>
  b.ideas - a.ideas || a.nombre.localeCompare(b.nombre, "es")

function sumar<Id, G extends Grupo<Id>>(grupos: Map<Id, G>, nuevo: G): void {
  const grupo = grupos.get(nuevo.id)
  if (grupo) grupo.ideas++
  else grupos.set(nuevo.id, nuevo)
}

/** What the folder left, for its final summary: never stored, so a retry or a new topic is always in it. */
export function resumirIdeas(ideas: readonly IdeaDeLote[], subidaEn: string): ResumenDeIdeas {
  const temas = new Map<string, Grupo & { nuevo: boolean }>()
  const autores = new Map<string | null, Grupo<string | null>>()
  let sinTema = 0
  for (const { autor, tema } of ideas) {
    sumar(autores, { ...autor, ideas: 1 })
    if (tema === null) sinTema++
    else
      sumar(temas, {
        id: tema.id,
        nombre: tema.nombre,
        ideas: 1,
        nuevo: Date.parse(tema.creado_en) >= Date.parse(subidaEn),
      })
  }
  return {
    total: ideas.length,
    sinTema,
    temas: [...temas.values()].sort(masIdeasPrimero),
    autores: [...autores.values()].sort(masIdeasPrimero),
  }
}
