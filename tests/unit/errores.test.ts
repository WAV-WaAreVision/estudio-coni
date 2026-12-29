import { describe, expect, it } from "vitest"
import { codigoErrorHeygen, mensajeErrorElevenlabs, mensajeErrorHeygen } from "@/lib/proveedores/errores"

describe("mensajeErrorHeygen", () => {
  it("une mensaje y pista cuando el cuerpo es JSON", () => {
    const cuerpo = JSON.stringify({ error: { message: "Sin créditos", hint: "Recarga en HeyGen" } })
    expect(mensajeErrorHeygen(cuerpo)).toBe("Sin créditos · Recarga en HeyGen")
  })

  it("devuelve el texto tal cual cuando el cuerpo no es JSON", () => {
    expect(mensajeErrorHeygen("command not found")).toBe("command not found")
  })

  it("dice sin detalle cuando el cuerpo viene vacío", () => {
    expect(mensajeErrorHeygen("")).toBe("sin detalle")
  })

  it("dice sin detalle cuando el cuerpo trae solo espacios", () => {
    expect(mensajeErrorHeygen("   ")).toBe("sin detalle")
    expect(mensajeErrorHeygen("\n")).toBe("sin detalle")
  })

  it("dice sin detalle cuando error no trae mensaje ni pista", () => {
    expect(mensajeErrorHeygen('{"error":{}}')).toBe("sin detalle")
    expect(mensajeErrorHeygen('{"error":{"message":"","hint":"  "}}')).toBe("sin detalle")
  })

  it("usa el mensaje cuando el cuerpo es el de la API v3", () => {
    const cuerpo = '{"error":{"code":"insufficient_credit","message":"Not enough credits","doc_url":"https://x"}}'
    expect(mensajeErrorHeygen(cuerpo)).toBe("Not enough credits")
  })

  it("usa la pista cuando el mensaje no es texto", () => {
    expect(mensajeErrorHeygen('{"error":{"message":5,"hint":"h"}}')).toBe("h")
  })

  it("devuelve el cuerpo cuando el JSON no trae error", () => {
    expect(mensajeErrorHeygen('{"detail":"x"}')).toBe('{"detail":"x"}')
    expect(mensajeErrorHeygen("[1]")).toBe("[1]")
    expect(mensajeErrorHeygen("null")).toBe("null")
    expect(mensajeErrorHeygen('{"error":[]}')).toBe('{"error":[]}')
  })

  it("recorta a 400 caracteres cuando el cuerpo no es JSON", () => {
    const resultado = mensajeErrorHeygen(`<html>${"x".repeat(1000)}`)
    expect(resultado).toHaveLength(400)
    expect(resultado.startsWith("<html>")).toBe(true)
  })

  it("recorta a 400 caracteres cuando el mensaje de error es enorme", () => {
    const cuerpo = JSON.stringify({ error: { message: "y".repeat(1000), hint: "h" } })
    expect(mensajeErrorHeygen(cuerpo)).toHaveLength(400)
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
