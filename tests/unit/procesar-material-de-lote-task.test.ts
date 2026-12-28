// @vitest-environment node
import { describe, expect, it } from "vitest"
import { COLA_DE_LOTES, procesarMaterialDeLoteTask } from "../../trigger/procesar-material-de-lote"

describe("procesarMaterialDeLoteTask", () => {
  it("loads with the id the app triggers and its own queue, so a single upload never waits behind a folder", () => {
    expect(procesarMaterialDeLoteTask.id).toBe("procesar-material-de-lote")
    expect(COLA_DE_LOTES).toMatchObject({ name: "material-de-lote", concurrencyLimit: 2 })
  })
})
