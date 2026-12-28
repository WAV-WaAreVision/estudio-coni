type Respuesta = { id: number; huella: string } | { id: number; error: string }

export interface Huellas {
  /** SHA-256 in hexadecimal. */
  de(archivo: Blob): Promise<string>
  cerrar(): void
}

/** One worker for the whole folder; the files wait their turn in it. */
export function abrirHuellas(
  crear: () => Worker = () => new Worker(new URL("./huella.worker.ts", import.meta.url), { type: "module" }),
): Huellas {
  const worker = crear()
  const pendientes = new Map<number, { cumplir: (huella: string) => void; fallar: (error: Error) => void }>()
  let siguiente = 0
  // A worker that broke or was closed never answers again: whoever asks later must not wait for it.
  let terminado: Error | null = null
  const terminar = (error: Error) => {
    terminado ??= error
    for (const { fallar } of pendientes.values()) fallar(error)
    pendientes.clear()
  }
  worker.onmessage = ({ data }: MessageEvent<Respuesta>) => {
    const pendiente = pendientes.get(data.id)
    pendientes.delete(data.id)
    if ("huella" in data) pendiente?.cumplir(data.huella)
    else pendiente?.fallar(new Error(data.error))
  }
  worker.onerror = (evento) => terminar(new Error(evento.message || "No pude leer los archivos."))
  return {
    de: (archivo) =>
      new Promise((cumplir, fallar) => {
        if (terminado !== null) return fallar(terminado)
        const id = siguiente++
        pendientes.set(id, { cumplir, fallar })
        worker.postMessage({ id, archivo })
      }),
    cerrar: () => {
      worker.terminate()
      terminar(new Error("Se cerró la revisión."))
    },
  }
}
