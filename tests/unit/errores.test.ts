import { describe, expect, it } from "vitest"
import { codigoErrorHeygen, codigosDeError, mensajeErrorElevenlabs } from "@/lib/proveedores/errores"

describe("codigosDeError", () => {
  const campos = { code: "código", param: "campo", request_id: "pedido" }

  it("junta los códigos del proveedor y nunca su mensaje", () => {
    const error = { code: "invalid_parameter", param: "script", request_id: "8c4f", message: "Marcela contó en sesión" }
    expect(codigosDeError(JSON.stringify({ error }), campos)).toBe(
      "código invalid_parameter, campo script, pedido 8c4f",
    )
  })

  it("lee los códigos cuando vienen en la raíz y acepta números", () => {
    expect(codigosDeError('{"code":100,"message":"x"}', campos)).toBe("código 100")
  })

  it("no copia un campo que trae una frase en vez de un código", () => {
    expect(codigosDeError('{"error":{"code":"Marcela contó en sesión"}}', campos)).toBe("44 caracteres")
  })

  it("mide el cuerpo cuando no hay códigos que leer", () => {
    expect(codigosDeError("<html>Bad gateway</html>", campos)).toBe("24 caracteres")
    expect(codigosDeError("null", campos)).toBe("4 caracteres")
    expect(codigosDeError('{"error":[]}', campos)).toBe("12 caracteres")
    expect(codigosDeError("", campos)).toBe("0 caracteres")
  })
})

describe("mensajeErrorElevenlabs", () => {
  // Ports error_elevenlabs of coni-heygen/scripts/coni.py.
  it("une status y mensaje cuando detail es un objeto", () => {
    const cuerpo = JSON.stringify({ detail: { status: "invalid_api_key", message: "Invalid API key" } })
    expect(mensajeErrorElevenlabs(cuerpo)).toBe("invalid_api_key · Invalid API key")
  })

  it("usa solo la parte que venga cuando detail trae status o mensaje", () => {
    expect(mensajeErrorElevenlabs('{"detail":{"status":"quota_exceeded"}}')).toBe("quota_exceeded")
    expect(mensajeErrorElevenlabs('{"detail":{"message":"Sin cupo"}}')).toBe("Sin cupo")
  })

  it("devuelve el detalle cuando es texto", () => {
    expect(mensajeErrorElevenlabs('{"detail":"Not found"}')).toBe("Not found")
  })

  it("devuelve el cuerpo tal cual cuando no es JSON", () => {
    expect(mensajeErrorElevenlabs("<html>Bad gateway</html>")).toBe("<html>Bad gateway</html>")
  })

  it("mide el cuerpo, sin copiarlo, cuando el JSON no trae detail", () => {
    expect(mensajeErrorElevenlabs('{"input":"Marcela"}')).toBe("respuesta sin motivo legible (19 caracteres)")
    expect(mensajeErrorElevenlabs("[1]")).toBe("respuesta sin motivo legible (3 caracteres)")
    expect(mensajeErrorElevenlabs("null")).toBe("respuesta sin motivo legible (4 caracteres)")
  })

  it("dice el campo y el motivo de cada error de validación, sin el valor que le mandamos", () => {
    const cuerpo = JSON.stringify({
      detail: [
        { loc: ["body", "text"], msg: "field required", input: "lo que contó Marcela" },
        { loc: ["body", "speed"], msg: "too fast" },
      ],
    })
    expect(mensajeErrorElevenlabs(cuerpo)).toBe("body.text: field required · body.speed: too fast")
  })

  it("no copia una lista de validación que no sabe leer", () => {
    expect(mensajeErrorElevenlabs('{"detail":["Marcela"]}')).toBe("error de validación sin detalle legible")
  })

  it("mide el cuerpo cuando detail es un objeto sin status ni mensaje", () => {
    expect(mensajeErrorElevenlabs('{"detail":{}}')).toBe("respuesta sin motivo legible (13 caracteres)")
  })

  it("dice sin detalle cuando el cuerpo viene vacío o con espacios", () => {
    expect(mensajeErrorElevenlabs("")).toBe("sin detalle")
    expect(mensajeErrorElevenlabs("  \n")).toBe("sin detalle")
    expect(mensajeErrorElevenlabs('{"detail":""}')).toBe("sin detalle")
    expect(mensajeErrorElevenlabs('{"detail":"   "}')).toBe("sin detalle")
  })

  it("corta a 400 caracteres", () => {
    expect(mensajeErrorElevenlabs("x".repeat(1000))).toHaveLength(400)
    expect(mensajeErrorElevenlabs(JSON.stringify({ detail: "y".repeat(1000) }))).toHaveLength(400)
    expect(mensajeErrorElevenlabs(JSON.stringify({ detail: { message: "z".repeat(1000) } }))).toHaveLength(400)
  })
})

describe("codigoErrorHeygen", () => {
  it("lee el código del cuerpo de error de la API v3", () => {
    const cuerpo = '{"error":{"code":"content_policy_violation","message":"No","doc_url":"https://x"}}'
    expect(codigoErrorHeygen(cuerpo)).toBe("content_policy_violation")
  })

  it("devuelve null cuando el cuerpo no es JSON", () => {
    expect(codigoErrorHeygen("<html>Bad gateway</html>")).toBeNull()
    expect(codigoErrorHeygen("")).toBeNull()
  })

  it("devuelve null cuando el JSON no trae un código de texto", () => {
    expect(codigoErrorHeygen('{"error":{"message":"x"}}')).toBeNull()
    expect(codigoErrorHeygen('{"error":{"code":5}}')).toBeNull()
    expect(codigoErrorHeygen('{"error":"x"}')).toBeNull()
    expect(codigoErrorHeygen('{"detail":"x"}')).toBeNull()
    expect(codigoErrorHeygen("[1]")).toBeNull()
    expect(codigoErrorHeygen("null")).toBeNull()
  })
})
