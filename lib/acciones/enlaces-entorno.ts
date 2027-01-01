import { mirarEnlace } from "@/lib/ingesta/bajar-audio"
import { resolverDns } from "@/lib/ingesta/red-segura"
import { baseDe } from "@/lib/proveedores/bases"
import type { DepsPodcasts } from "@/lib/proveedores/podcasts"

interface EnlacesDeLaApp {
  podcasts: DepsPodcasts
  mirar: (url: string) => ReturnType<typeof mirarEnlace>
}

const REALES: EnlacesDeLaApp = {
  podcasts: { fetch: (entrada, init) => fetch(entrada, init), resolver: resolverDns },
  mirar: (url) => mirarEnlace({ url }),
}

/** How the app looks at a link she pastes. The local E2E asks a fake internet instead, which a deployed app refuses. */
export function enlacesDeLaApp(entorno: Record<string, string | undefined> = process.env): EnlacesDeLaApp {
  const base = baseDe(entorno, "ENLACES_BASE_URL", "")
  if (base === "") return REALES
  const pedir = (url: string) => fetch(`${base}/internet?${new URLSearchParams({ url })}`)
  return {
    podcasts: {
      fetch: (entrada) => pedir(entrada instanceof Request ? entrada.url : String(entrada)),
      resolver: async () => ["93.184.216.34"],
    },
    mirar: async (url) => {
      const { status, headers } = await pedir(url)
      const largo = headers.get("content-length")
      return {
        estado: status,
        tipo: (headers.get("content-type") ?? "").split(";")[0] ?? "",
        bytes: largo ? Number(largo) : null,
        nombre: null,
      }
    },
  }
}
