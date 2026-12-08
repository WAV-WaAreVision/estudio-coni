import { describe, expect, it } from "vitest"
import { clienteDeConi, clienteDelMantenedor } from "./sesion-coni"

// Auth allows 30 code verifications per 5 minutes on the local stack: a file signs each user in once, not per call.
describe("clienteDeUsuario", () => {
  it("signs a user in once per test file and hands every caller the same client", async () => {
    const [primero, segundo] = await Promise.all([clienteDeConi(), clienteDeConi()])
    expect(segundo).toBe(primero)
    expect(await clienteDeConi()).toBe(primero)
    expect(await clienteDelMantenedor()).not.toBe(primero)
  })

  it("signs in apart when the caller brings its own fetch", async () => {
    expect(await clienteDeConi({ fetch })).not.toBe(await clienteDeConi())
  })
})
