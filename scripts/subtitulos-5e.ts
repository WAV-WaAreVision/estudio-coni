// Maintainer tool (change 5e): turns YouTube json3 captions into the compact files the attribution task reads.
//   yt-dlp --skip-download --write-auto-subs --sub-langs en-orig --sub-format json3 -o "%(id)s" <url>
//   pnpm tsx scripts/subtitulos-5e.ts <videoId>.en-orig.json3 [...]
// Run it from the repo root: it writes lib/atribucion/subtitulos/<videoId>.json relative to the current folder. A new
// video also needs its import in lib/atribucion/subtitulos.ts. Commit the files; Trigger never fetches captions
// (YouTube blocks it).
import { readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { lineasDeJson3 } from "@/lib/atribucion/json3"

const archivos = process.argv.slice(2)
if (archivos.length === 0) throw new Error("Uso: pnpm tsx scripts/subtitulos-5e.ts <videoId>.en-orig.json3 [...]")
for (const archivo of archivos) {
  const idVideo = path.basename(archivo).split(".")[0]
  if (!idVideo) throw new Error(`No sé el id del video de ${archivo}`)
  const lineas = lineasDeJson3(JSON.parse(readFileSync(archivo, "utf8")))
  const destino = path.join("lib/atribucion/subtitulos", `${idVideo}.json`)
  writeFileSync(destino, `${JSON.stringify({ idVideo, lineas })}\n`)
  console.log(`${destino}: ${lineas.length} líneas`)
}
