"use server"

import { randomUUID } from "node:crypto"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { z } from "zod"
import { guardarAjuste } from "@/lib/acciones/ajustes"
import {
  AsignacionDeFuente,
  AutorNuevo,
  asignarFuente,
  BusquedaDeRepetidos,
  borrarAutor,
  borrarMaterial,
  buscarRepetidos,
  CambioDeIdea,
  CambioDePilares,
  ConfirmacionDeVoz,
  cambiarPilaresDeTema,
  confirmarMaterial,
  confirmarVoz,
  crearAutor,
  crearFuente,
  crearLote,
  crearMaterial,
  type DepsBiblioteca,
  type DepsSubir,
  descartarMaterial,
  EdicionDeFuente,
  EdicionDeMaterial,
  editarFicha,
  editarFuente,
  editarMaterial,
  FuenteNueva,
  LoteNuevo,
  leerPantallaDelMaterial,
  ocultarIdea,
  recuperarAutor,
  recuperarMaterial,
  reintentarMaterial,
  reprocesarMaterial,
  SobreAutor,
  SobreMaterial,
  UnionDeAutores,
  unirAutores,
  urlDelFragmento,
} from "@/lib/acciones/biblioteca"
import { audioDelEnlace, EnlaceParaRevisar, revisarEnlace } from "@/lib/acciones/enlace-de-audio"
import {
  ConfirmacionDeEtiqueta,
  CorreccionDeEtiqueta,
  confirmarEtiqueta,
  corregirEtiqueta,
  quitarMarca,
  RetiroDeMarca,
} from "@/lib/acciones/etiquetas"
import { CambioDeFavorito, marcarFavorito } from "@/lib/acciones/ganchos"
import {
  anclarTema,
  CalificacionDeTema,
  calificarTema,
  confirmarInteres,
  soltarTema,
  TemaEnRed,
} from "@/lib/acciones/interes"
import { aResultado, type Resultado } from "@/lib/acciones/resultado"
import { conSesionDeConi, disparosDeBibliotecaDeLaApp } from "@/lib/acciones/servidor"
import { hrefDeAutor } from "@/lib/dominio/biblioteca/autores"
import { destinoTrasOcultar } from "@/lib/dominio/biblioteca/filtros-de-temas"
import { mirarEnlace } from "@/lib/ingesta/bajar-audio"
import { resolverDns } from "@/lib/ingesta/red-segura"
import { almacenReal } from "@/lib/proveedores/almacen"
import { avisosReales } from "@/lib/proveedores/avisos"
import { buscarEpisodio, buscarEpisodioElegido } from "@/lib/proveedores/podcasts"

function depsDeBiblioteca(db: DepsBiblioteca["db"]): DepsBiblioteca {
  return {
    db,
    disparar: disparosDeBibliotecaDeLaApp(),
    nuevoId: randomUUID,
    // Resolved on use: an action that signs nothing must not need the R2 variables.
    almacen: { urlDeTexto: (materialId, segundos) => almacenReal().urlDeTexto(materialId, segundos) },
  }
}

const depsDePodcasts = {
  fetch: (url: string | URL | Request, init?: RequestInit) => fetch(url, init),
  resolver: resolverDns,
}
const mirar = (url: string) => mirarEnlace({ url })

function depsDeSubir(db: DepsSubir["db"]): DepsSubir {
  return {
    db,
    disparar: disparosDeBibliotecaDeLaApp(),
    nuevoId: randomUUID,
    enlaces: {
      episodio: (elegido) => buscarEpisodioElegido(depsDePodcasts, elegido),
      audio: (url) => audioDelEnlace(mirar, url),
    },
    // Resolved on use, like depsDeBiblioteca: a link needs no R2 variable to be created.
    almacen: {
      urlDeSubida: (clave, segundos, tipo) => almacenReal().urlDeSubida(clave, segundos, tipo),
      tamano: (clave) => almacenReal().tamano(clave),
      borrarCarpeta: (materialId) => almacenReal().borrarCarpeta(materialId),
    },
  }
}

/** A change to a material changes the list, the side panel and its detail. */
async function refrescar<T extends object>(resultado: Resultado<T>): Promise<Resultado<T>> {
  if (resultado.ok) revalidatePath("/biblioteca", "layout")
  return resultado
}

export async function reintentarMaterialAccion(materialId: string) {
  return refrescar(
    await conSesionDeConi("reintentarMaterial", SobreMaterial, { materialId }, (db, d) =>
      reintentarMaterial(depsDeBiblioteca(db), d.materialId),
    ),
  )
}

export async function reprocesarMaterialAccion(materialId: string) {
  return refrescar(
    await conSesionDeConi("reprocesarMaterial", SobreMaterial, { materialId }, (db, d) =>
      reprocesarMaterial(depsDeBiblioteca(db), d.materialId),
    ),
  )
}

export async function leerPantallaAccion(materialId: string) {
  return refrescar(
    await conSesionDeConi("leerPantallaDelMaterial", SobreMaterial, { materialId }, (db, d) =>
      leerPantallaDelMaterial(depsDeBiblioteca(db), d.materialId),
    ),
  )
}

export async function buscarRepetidosAccion(busqueda: z.input<typeof BusquedaDeRepetidos>) {
  return conSesionDeConi("buscarRepetidos", BusquedaDeRepetidos, busqueda, (db, d) => buscarRepetidos({ db }, d))
}

export async function crearLoteAccion(lote: z.input<typeof LoteNuevo>) {
  return conSesionDeConi("crearLote", LoteNuevo, lote, (db, d) => crearLote({ db }, d))
}

export async function editarMaterialAccion(edicion: z.input<typeof EdicionDeMaterial>) {
  return refrescar(
    await conSesionDeConi("editarMaterial", EdicionDeMaterial, edicion, (db, d) =>
      editarMaterial(depsDeBiblioteca(db), d),
    ),
  )
}

/** The card is validated inside `editarFicha` with her words (a short card, a bad link), not here. */
export async function editarFichaAccion(edicion: unknown) {
  return refrescar(
    await conSesionDeConi("editarFicha", z.unknown(), edicion, (db, d) => editarFicha(depsDeBiblioteca(db), d)),
  )
}

export async function crearAutorAccion(nuevo: z.input<typeof AutorNuevo>) {
  return refrescar(await conSesionDeConi("crearAutor", AutorNuevo, nuevo, (db, d) => crearAutor({ db }, d)))
}

export async function crearFuenteAccion(nueva: z.input<typeof FuenteNueva>) {
  return refrescar(await conSesionDeConi("crearFuente", FuenteNueva, nueva, (db, d) => crearFuente({ db }, d)))
}

export async function editarFuenteAccion(edicion: z.input<typeof EdicionDeFuente>) {
  return refrescar(await conSesionDeConi("editarFuente", EdicionDeFuente, edicion, (db, d) => editarFuente({ db }, d)))
}

export async function asignarFuenteAccion(asignacion: z.input<typeof AsignacionDeFuente>) {
  return refrescar(
    await conSesionDeConi("asignarFuente", AsignacionDeFuente, asignacion, (db, d) => asignarFuente({ db }, d)),
  )
}

export async function confirmarVozAccion(confirmacion: z.input<typeof ConfirmacionDeVoz>) {
  return refrescar(
    await conSesionDeConi("confirmarVoz", ConfirmacionDeVoz, confirmacion, (db, d) => confirmarVoz({ db }, d)),
  )
}

/** A ten-minute link to a fragment's file (5d-1). It changes nothing, so nothing is refreshed. */
export async function urlDelFragmentoAccion(materialId: string) {
  return conSesionDeConi("urlDelFragmento", SobreMaterial, { materialId }, (db, d) =>
    urlDelFragmento(
      { db, almacen: { urlFirmada: (clave, segundos) => almacenReal().urlFirmada(clave, segundos) } },
      d.materialId,
    ),
  )
}

/** What a pasted link is and what it may cost her (change 8b): reads public pages, spends and writes nothing. */
export async function revisarEnlaceAccion(enlace: string) {
  return conSesionDeConi("revisarEnlace", EnlaceParaRevisar, { enlace }, (_db, d) =>
    aResultado("revisarEnlace", async () => ({
      revision: await revisarEnlace({ buscar: (pegado) => buscarEpisodio(depsDePodcasts, pegado), mirar }, d.enlace),
    })),
  )
}

/** The entry is validated inside `crearMaterial` with her words (leerEntrada), not here. Coni is still on the form. */
export async function crearMaterialAccion(entrada: unknown) {
  return conSesionDeConi("crearMaterial", z.unknown(), entrada, (db, d) => crearMaterial(depsDeSubir(db), d))
}

export async function confirmarMaterialAccion(materialId: string) {
  return refrescar(
    await conSesionDeConi("confirmarMaterial", SobreMaterial, { materialId }, (db, d) =>
      confirmarMaterial(depsDeSubir(db), d.materialId),
    ),
  )
}

export async function descartarMaterialAccion(materialId: string) {
  return refrescar(
    await conSesionDeConi("descartarMaterial", SobreMaterial, { materialId }, (db, d) =>
      descartarMaterial({ db, almacen: { borrarCarpeta: (id) => almacenReal().borrarCarpeta(id) } }, d.materialId),
    ),
  )
}

/**
 * Joining moves materials and ideas: the three sections' counts change. As Ocultar, the author that stayed comes in this
 * same answer: a client navigation after it could lose the race with the revalidated tree and draw the deleted author.
 */
export async function unirAutoresAccion(union: z.input<typeof UnionDeAutores>) {
  const resultado = await refrescar(
    await conSesionDeConi("unirAutores", UnionDeAutores, union, (db, d) => unirAutores({ db }, d)),
  )
  // Success means the schema passed: the destination is a uuid, so the address stays inside the Biblioteca.
  if (resultado.ok) redirect(hrefDeAutor(UnionDeAutores.parse(union).destino), "replace")
  return resultado
}

/**
 * Hiding changes a topic, its author and the materials' main topics. The new screen comes in this same answer: a client
 * navigation after it could lose the race with the revalidated tree (`useRedibujar`) and, after a topic's last idea,
 * draw the deleted topic. `redirect` throws, so it runs only after success and outside any catch.
 */
export async function ocultarIdeaAccion(cambio: z.input<typeof CambioDeIdea>, despues: string) {
  const resultado = await refrescar(
    await conSesionDeConi("ocultarIdea", CambioDeIdea, cambio, (db, d) => ocultarIdea({ db }, d)),
  )
  if (resultado.ok) redirect(destinoTrasOcultar(despues), "replace")
  return resultado
}

/** A topic's pillars show on its page and decide which pillar lists it in Temas: the whole section is refreshed. */
export async function cambiarPilaresAccion(cambio: z.input<typeof CambioDePilares>) {
  return refrescar(
    await conSesionDeConi("cambiarPilaresDeTema", CambioDePilares, cambio, (db, d) => cambiarPilaresDeTema({ db }, d)),
  )
}

// Deleting answers the list with its note and the client goes there (`useIrA`), never `redirect()` (15c, decision 21).

export async function borrarMaterialAccion(materialId: string) {
  return refrescar(
    await conSesionDeConi("borrarMaterial", SobreMaterial, { materialId }, (db, d) =>
      borrarMaterial({ db }, d.materialId),
    ),
  )
}

export async function recuperarMaterialAccion(materialId: string) {
  return refrescar(
    await conSesionDeConi("recuperarMaterial", SobreMaterial, { materialId }, (db, d) =>
      recuperarMaterial({ db }, d.materialId),
    ),
  )
}

export async function borrarAutorAccion(autorId: string) {
  return refrescar(
    await conSesionDeConi("borrarAutor", SobreAutor, { autorId }, (db, d) => borrarAutor({ db }, d.autorId)),
  )
}

export async function recuperarAutorAccion(autorId: string) {
  return refrescar(
    await conSesionDeConi("recuperarAutor", SobreAutor, { autorId }, (db, d) => recuperarAutor({ db }, d.autorId)),
  )
}

/** The star shows in the list order, the side panel and the hook's page: the whole section is refreshed. */
export async function marcarFavoritoAccion(cambio: z.input<typeof CambioDeFavorito>) {
  return refrescar(
    await conSesionDeConi("marcarFavorito", CambioDeFavorito, cambio, (db, d) => marcarFavorito({ db }, d)),
  )
}

/** A topic's interest shows in Temas' list, its panel and its page: the whole section is refreshed. */
export async function calificarTemaAccion(c: z.input<typeof CalificacionDeTema>) {
  return refrescar(await conSesionDeConi("calificarTema", CalificacionDeTema, c, (db, d) => calificarTema({ db }, d)))
}

/** Change 3c: anchors and confirmations show in Temas, the topic page and the weekly questions. */
export async function anclarTemaAccion(t: z.input<typeof TemaEnRed>) {
  return refrescar(await conSesionDeConi("anclarTema", TemaEnRed, t, (db, d) => anclarTema({ db }, d)))
}

export async function soltarTemaAccion(t: z.input<typeof TemaEnRed>) {
  return refrescar(await conSesionDeConi("soltarTema", TemaEnRed, t, (db, d) => soltarTema({ db }, d)))
}

export async function confirmarInteresAccion(t: z.input<typeof TemaEnRed>) {
  return refrescar(await conSesionDeConi("confirmarInteres", TemaEnRed, t, (db, d) => confirmarInteres({ db }, d)))
}

const MisTipos = z.object({ valores: z.array(z.string().min(1).max(60)).max(40) })

/** «Elegir mis tipos»: the settings path validates against the vigente list; the hooks screen is what changes. */
export async function guardarMisTiposAccion(valores: string[]) {
  return refrescar(
    await conSesionDeConi("guardarMisTipos", MisTipos, { valores }, (db, d) =>
      guardarAjuste(
        { db, ahora: () => new Date().toISOString(), avisos: () => avisosReales() },
        { campo: "tipos_de_gancho", valor: d.valores },
      ),
    ),
  )
}

// A tag shows on the claim's page and as a badge in the author, topic and material lists: the section is refreshed.

export async function corregirEtiquetaAccion(correccion: z.input<typeof CorreccionDeEtiqueta>) {
  return refrescar(
    await conSesionDeConi("corregirEtiqueta", CorreccionDeEtiqueta, correccion, (db, d) => corregirEtiqueta({ db }, d)),
  )
}

export async function confirmarEtiquetaAccion(confirmacion: z.input<typeof ConfirmacionDeEtiqueta>) {
  return refrescar(
    await conSesionDeConi("confirmarEtiqueta", ConfirmacionDeEtiqueta, confirmacion, (db, d) =>
      confirmarEtiqueta({ db }, d),
    ),
  )
}

export async function quitarMarcaAccion(retiro: z.input<typeof RetiroDeMarca>) {
  return refrescar(await conSesionDeConi("quitarMarca", RetiroDeMarca, retiro, (db, d) => quitarMarca({ db }, d)))
}
