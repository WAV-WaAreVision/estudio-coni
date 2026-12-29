// @vitest-environment node
import { expect, it } from "vitest"
import { z } from "zod"
import { avisosDeTramo } from "@/lib/ingesta/afirmar"
import { leerJson } from "@/lib/ingesta/gasto-material"
import { detalleTecnico } from "@/lib/produccion/fallas"
import { almacenEnMemoria } from "@/lib/proveedores/almacen"

it("counts what Claude classified outside the lists without copying it to the logs", () => {
  const avisos = avisosDeTramo(3, {
    tiposCorregidos: ["Marcela"],
    evidenciasCorregidas: [],
    valoresFueraDeLista: ["problema: lo que contó Marcela", "caso: su expareja"],
  })
  expect(avisos).toEqual([
    "Tramo 3: 1 con un tipo desconocido, tratados como sin clasificar",
    "Tramo 3: 2 con una marca fuera de la lista, guardados como otro u otra",
  ])
})

it("names the stored file that is not JSON and copies nothing of it", async () => {
  const almacen = almacenEnMemoria()
  await almacen.subir(
    "materiales/m1/voces.json",
    new TextEncoder().encode("Marcela contó en sesión"),
    "application/json",
  )
  const error = await leerJson(almacen, "materiales/m1/voces.json", z.unknown()).catch((causa: unknown) => causa)
  expect(detalleTecnico(error)).toBe("Error: El archivo materiales/m1/voces.json no es JSON")
})
