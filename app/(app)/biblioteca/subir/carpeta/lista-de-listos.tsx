"use client"

import Link from "next/link"
import type { Ref } from "react"
import { Casilla } from "@/components/ui/casilla"
import type { AutorDeLista } from "@/lib/dominio/biblioteca/autores"
import { ETIQUETA_DE_ROL, ETIQUETA_DE_TIPO } from "@/lib/dominio/biblioteca/modelo"
import { textoDeFotosEnParte } from "@/lib/dominio/material-de-lote/palabras"
import type { MaterialListo } from "@/lib/dominio/material-de-lote/propuesta"
import type { ArchivoRevisado } from "@/lib/navegador/revisar-carpeta"
import type { EstadoDeSubida, MarcaDeSubida } from "@/lib/navegador/subir-lote"

const TEXTO_DE_ESTADO: Record<Exclude<EstadoDeSubida, "en_parte">, string> = {
  espera: "En espera",
  subiendo: "Subiendo",
  listo: "Subido, lo estoy procesando",
  repetido: "Ya estaba en tu Biblioteca",
  sin_iniciar: "Guardado, falta procesarlo",
  fallo: "No se pudo subir",
}

function textoDeMarca(marca: MarcaDeSubida, fotos: number): string {
  if (marca.estado === "en_parte") return textoDeFotosEnParte(marca.yaEstaban.length, fotos)
  const texto = TEXTO_DE_ESTADO[marca.estado]
  return marca.estado === "fallo" ? `${texto}. ${marca.razon}` : texto
}

interface PropiedadesDeEstado {
  titulo: string
  fotos: number
  marca?: MarcaDeSubida
}

function Estado({ titulo, fotos, marca = { estado: "espera" } }: PropiedadesDeEstado) {
  return (
    <div className="grid gap-0.5 py-3">
      <p className="text-cuerpo font-semibold break-words">{titulo}</p>
      <p className="text-meta text-apagado">{textoDeMarca(marca, fotos)}</p>
      {marca.estado === "sin_iniciar" ? (
        <Link
          href={`/biblioteca/materiales/${marca.materialId}`}
          // «Reintentar» is there; here the rest of the folder is still going up.
          target="_blank"
          aria-label={`Ver el material ${titulo} para reintentarlo`}
          className="inline-flex min-h-objetivo w-fit items-center text-cuerpo font-semibold underline"
        >
          Ver el material para reintentarlo
        </Link>
      ) : null}
    </div>
  )
}

interface Propiedades {
  materiales: MaterialListo<ArchivoRevisado>[]
  autores: AutorDeLista[]
  conRol: (id: string) => boolean
  marcas: ReadonlyMap<string, MarcaDeSubida>
  bloqueada: boolean
  marcados: ReadonlySet<string>
  alMarcar: (marcados: ReadonlySet<string>) => void
  tituloRef: Ref<HTMLHeadingElement>
}

export function ListaDeListos(propiedades: Propiedades) {
  const { materiales, autores, conRol, marcas, bloqueada, marcados, alMarcar, tituloRef } = propiedades
  const nombreDeAutor = new Map(autores.map((autor) => [autor.id, autor.nombre]))
  const todos = materiales.length > 0 && materiales.every(({ id }) => marcados.has(id))

  const detalle = (material: MaterialListo<ArchivoRevisado>) => {
    const cuantas = material.archivos.length
    const tipo = material.tipo === "imagen" && cuantas > 1 ? `${cuantas} imágenes` : ETIQUETA_DE_TIPO[material.tipo]
    return [
      tipo,
      nombreDeAutor.get(material.autorId) ?? "Falta el autor",
      ...(conRol(material.id) ? [ETIQUETA_DE_ROL[material.rol]] : []),
      ...(material.leerPantalla ? ["con lectura de pantalla"] : []),
    ].join(" · ")
  }

  return (
    <section className="grid gap-3">
      <h2 ref={tituloRef} tabIndex={-1} className="text-cuerpo font-semibold">
        Listos para subir ({materiales.length})
      </h2>
      {materiales.length === 0 ? <p className="text-cuerpo">No queda nada listo para subir.</p> : null}
      {materiales.length > 1 && !bloqueada ? (
        <Casilla
          etiqueta="Marcar todos"
          detalle="Marca los que quieras cambiar: autor, evento o quién es para ti."
          marcada={todos}
          alCambiar={(marcada) => alMarcar(new Set(marcada ? materiales.map(({ id }) => id) : []))}
        />
      ) : null}
      <ul className="grid gap-2 xl:grid-cols-2">
        {materiales.map((material) => (
          <li key={material.id} className="rounded-bloque bg-piedra-honda px-3">
            {bloqueada ? (
              <Estado titulo={material.titulo} fotos={material.archivos.length} marca={marcas.get(material.id)} />
            ) : (
              <Casilla
                etiqueta={material.titulo}
                detalle={detalle(material)}
                marcada={marcados.has(material.id)}
                alCambiar={(marcada) => {
                  const copia = new Set(marcados)
                  if (marcada) copia.add(material.id)
                  else copia.delete(material.id)
                  alMarcar(copia)
                }}
              />
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
