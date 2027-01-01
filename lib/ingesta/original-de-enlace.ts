import { open } from "node:fs/promises"
import { join } from "node:path"
import type { SupabaseClient } from "@supabase/supabase-js"
import { tipoDeContenido } from "@/lib/dominio/biblioteca/subir"
import { type bajarAudio, ESPERA_DE_DESCARGA_MS } from "@/lib/ingesta/bajar-audio"
import { MaterialNoProcesable } from "@/lib/ingesta/falla-material"
import { BYTES_DE_CABECERA, extensionDeMedio } from "@/lib/ingesta/formato-de-medio"
import { exigirMaterial, MaterialBorrado } from "@/lib/ingesta/gasto-material"
import { exigirTiempo, TRANSCRIPCION_MS } from "@/lib/ingesta/presupuesto-de-corrida"
import { type Almacen, claveMaterial } from "@/lib/proveedores/almacen"
import type { Database } from "@/lib/supabase/database.types"

type Material = Database["public"]["Tables"]["materiales"]["Row"]

export const NO_SE_PUDO_BAJAR =
  "El enlace ya no deja bajar el audio. Revisa que siga publicado, o bórralo y sube el archivo."
export const NO_ES_UN_AUDIO =
  "Ese enlace no trae un audio o video que pueda leer. Bórralo y sube un mp3, m4a, wav, mp4 o mov."
export const MISMO_AUDIO =
  "Ya tienes ese mismo audio en tu Biblioteca, así que no gasté en leerlo. Puedes borrar este. Si lo quieres igual, pega el enlace otra vez antes de borrarlo y elige «Subir igual»."

const UNICO_VIOLADO = "23505"

interface Contexto {
  deps: {
    db: SupabaseClient<Database>
    almacen: Almacen
    ahora: () => string
    bajarAudio: typeof bajarAudio
  }
  material: Material
}

async function cabeceraDe(archivo: string): Promise<Uint8Array> {
  const abierto = await open(archivo)
  try {
    const { buffer, bytesRead } = await abierto.read(new Uint8Array(BYTES_DE_CABECERA), 0, BYTES_DE_CABECERA, 0)
    return buffer.subarray(0, bytesRead)
  } finally {
    await abierto.close()
  }
}

/** True when another material she keeps has these very bytes. */
async function yaEsta({ deps, material }: Contexto, huella: string): Promise<boolean> {
  const { data, error } = await deps.db
    .from("materiales")
    .select("id")
    .eq("huella", huella)
    .neq("id", material.id)
    .not("confirmado_en", "is", null)
    .is("borrar_desde", null)
    .limit(1)
  if (error) throw new Error(`No pude buscar si el audio ya estaba: ${error.message}`, { cause: error })
  return data.length > 0
}

/**
 * Change 8b: the original of a material that came from a link, into `carpeta` and then the store, as if she had
 * uploaded it. Nothing is paid before this ends. From here on the row has its `archivo_clave`, so no other run comes.
 */
export async function bajarOriginal<C extends Contexto & Parameters<typeof exigirTiempo>[0]>(
  ctx: C,
  audioUrl: string,
  carpeta: string,
): Promise<string> {
  const { deps, material } = ctx
  exigirTiempo(ctx, ESPERA_DE_DESCARGA_MS)
  const destino = join(carpeta, "bajado")
  const { estado, huella } = await deps.bajarAudio({ url: audioUrl, destino })
  if (huella === null) {
    if (estado >= 500 || estado === 408 || estado === 429) throw new Error(`El audio respondió HTTP ${estado}.`)
    throw new MaterialNoProcesable(NO_SE_PUDO_BAJAR)
  }
  const extension = extensionDeMedio(await cabeceraDe(destino), material.tipo === "video" ? "video" : "audio")
  if (!extension) throw new MaterialNoProcesable(NO_ES_UN_AUDIO)
  if (material.repetido_aceptado_en === null && (await yaEsta(ctx, huella))) throw new MaterialNoProcesable(MISMO_AUDIO)
  // She may have deleted it during the download: what is stored now would belong to nobody.
  await exigirMaterial(deps.db, material.id)
  const clave = claveMaterial(material.id, extension)
  await deps.almacen.subirArchivo(clave, destino, tipoDeContenido(extension))
  const { data: guardado, error } = await deps.db
    .from("materiales")
    .update({ archivo_clave: clave, huella })
    .eq("id", material.id)
    .select("id")
  // Another run stored the same audio since the question above.
  if (error?.code === UNICO_VIOLADO) throw new MaterialNoProcesable(MISMO_AUDIO)
  if (error) throw new Error(`No pude guardar el audio del material ${material.id}: ${error.message}`, { cause: error })
  if (guardado.length === 0) {
    await deps.almacen.borrarCarpeta(material.id)
    throw new MaterialBorrado()
  }
  material.archivo_clave = clave
  // A slow download leaves no room for a transcription this run would pay and lose: the next one starts from the store.
  exigirTiempo(ctx, TRANSCRIPCION_MS)
  return destino
}
