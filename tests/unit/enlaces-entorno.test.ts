// @vitest-environment node
import { HttpResponse, http } from "msw"
import { describe, expect, it } from "vitest"
import { enlacesDeLaApp } from "@/lib/acciones/enlaces-entorno"
import { FallaDeConfiguracion } from "@/lib/dominio/falla"
import { resolverDns } from "@/lib/ingesta/red-segura"
import { servidor } from "../msw"

describe("how the app looks at a link", () => {
  it("uses the real internet and its address check by default", () => {
    expect(enlacesDeLaApp({}).podcasts.resolver).toBe(resolverDns)
  })

  it("refuses the fake internet on a deployed app", () => {
    const entorno = { ENLACES_BASE_URL: "http://127.0.0.1:1", VERCEL: "1" }
    expect(() => enlacesDeLaApp(entorno)).toThrow(FallaDeConfiguracion)
  })

  it("asks only the fake one in the local E2E", async () => {
    const pedidos: (string | null)[] = []
    servidor.use(
      http.get("http://falso.test/internet", ({ request }) => {
        pedidos.push(new URL(request.url).searchParams.get("url"))
        return new HttpResponse("abc", { headers: { "Content-Type": "audio/mpeg; x=1", "Content-Length": "3" } })
      }),
    )
    const { mirar } = enlacesDeLaApp({ ENLACES_BASE_URL: "http://falso.test" })
    expect(await mirar("https://a.test/x.mp3?k=1")).toEqual({ estado: 200, tipo: "audio/mpeg", bytes: 3, nombre: null })
    expect(pedidos).toEqual(["https://a.test/x.mp3?k=1"])
  })
})
