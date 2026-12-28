import { createSHA256 } from "hash-wasm"

/** Reads the file in pieces (its stream) so a 2 GB video never sits in memory, away from the page's own thread. */
self.onmessage = async ({ data }: MessageEvent<{ id: number; archivo: Blob }>) => {
  try {
    const sha = await createSHA256()
    sha.init()
    const lector = data.archivo.stream().getReader()
    for (let trozo = await lector.read(); !trozo.done; trozo = await lector.read()) sha.update(trozo.value)
    self.postMessage({ id: data.id, huella: sha.digest() })
  } catch (error) {
    self.postMessage({ id: data.id, error: error instanceof Error ? error.message : String(error) })
  }
}
