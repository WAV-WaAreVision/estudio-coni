import { describe, expect, it } from "vitest"
import { agrupar } from "@/lib/dominio/material-de-lote/agrupar"
import { clasificarArchivo, DEL_SISTEMA, MUY_PESADO, NO_LO_LEO, VACIO } from "@/lib/dominio/material-de-lote/clasificar"
import { enlaceNormalizado } from "@/lib/dominio/material-de-lote/enlace-normalizado"
import { estimarLote, type Medida, maximoDeLeerPantalla, type Tarifas } from "@/lib/dominio/material-de-lote/estimar"
import {
  hastaDolares,
  textoDeFotosRepetidas,
  textoDeRango,
  textoDeRepetido,
  textoDeVideoSinVoz,
} from "@/lib/dominio/material-de-lote/palabras"
import {
  rutValido,
  senalEnNombre,
  senalEnTexto,
  textoDeSenal,
} from "@/lib/dominio/material-de-lote/senales-de-paciente"

describe("enlaceNormalizado", () => {
  it.each([
    ["https://www.youtube.com/watch?v=abcdefghij1&t=30s", "youtube:abcdefghij1"],
    ["https://youtu.be/abcdefghij1?si=xyz", "youtube:abcdefghij1"],
    ["https://open.spotify.com/intl-es/episode/4rOoJ6Egrf8K2IrywzwOMk?si=1", "spotify:4rOoJ6Egrf8K2IrywzwOMk"],
    ["https://podcasts.apple.com/cl/podcast/x/id123?i=1000456", "apple:1000456"],
    ["https://WWW.Ejemplo.cl/nota/?utm_source=x&b=2&a=1#fin", "ejemplo.cl/nota?a=1&b=2"],
  ])("writes %s as %s", (direccion, esperado) => {
    expect(enlaceNormalizado(direccion)).toBe(esperado)
  })
  // The backfill of migration 20261230000100 writes the same for these.
  it.each([
    "https://www.youtu.be/abcdefghij1",
    "https://m.youtube.com/watch?feature=x&v=abcdefghij1",
    "https://www.youtube.com/shorts/abcdefghij1",
    "https://www.youtube-nocookie.com/embed/abcdefghij1",
    "https://youtube.com/live/abcdefghij1?si=x",
  ])("reads %s as that video", (direccion) => {
    expect(enlaceNormalizado(direccion)).toBe("youtube:abcdefghij1")
  })
  it.each([
    ["https://youtu.be/abcdefghij12", "youtu.be/abcdefghij12"],
    ["https://ejemplo.cl:8080/a", "ejemplo.cl:8080/a"],
    ["https://ejemplo.cl:443/a", "ejemplo.cl/a"],
    ["https://ejemplo.cl/#/nota/2", "ejemplo.cl#/nota/2"],
    ["https://ejemplo.cl/app?x=1#/nota/3", "ejemplo.cl/app?x=1#/nota/3"],
    ["https://ejemplo.cl/a#seccion", "ejemplo.cl/a"],
  ])("writes %s as %s too", (direccion, esperado) => {
    expect(enlaceNormalizado(direccion)).toBe(esperado)
  })
  it("answers null for a text that is no web address", () => {
    expect(enlaceNormalizado("hola")).toBeNull()
    expect(enlaceNormalizado("ftp://ejemplo.cl/a")).toBeNull()
  })
})

describe("clasificarArchivo", () => {
  it.each([
    [{ ruta: "charla/.DS_Store", tamano: 9 }, DEL_SISTEMA],
    [{ ruta: "charla/.git/a.pdf", tamano: 9 }, DEL_SISTEMA],
    [{ ruta: "Thumbs.db", tamano: 9 }, DEL_SISTEMA],
    [{ ruta: "a.pdf", tamano: 0 }, VACIO],
    [{ ruta: "a.key", tamano: 9 }, NO_LO_LEO],
    [{ ruta: "a.mov", tamano: 3 * 1024 ** 3 }, MUY_PESADO],
  ])("leaves out %o", (archivo, razon) => {
    expect(clasificarArchivo(archivo)).toEqual({ entra: false, razon })
  })
  it("reads the type from the extension in any case", () => {
    expect(clasificarArchivo({ ruta: "x/IMG_1.HEIC", tamano: 9 })).toEqual({ entra: true, tipo: "imagen" })
  })
})

describe("agrupar", () => {
  const foto = (ruta: string) => ({ ruta, tamano: 1, tipo: "imagen" as const })
  it("joins the images of one subfolder in natural order and keeps the rest apart", () => {
    const grupos = agrupar([
      foto("charla/fotos/10.jpg"),
      foto("charla/fotos/2.jpg"),
      foto("charla/otras/1.jpg"),
      { ruta: "charla/video.final.mp4", tamano: 1, tipo: "video" as const },
    ])
    expect(grupos.map((g) => [g.titulo, g.archivos.map((a) => a.ruta)])).toEqual([
      ["fotos", ["charla/fotos/2.jpg", "charla/fotos/10.jpg"]],
      ["otras", ["charla/otras/1.jpg"]],
      ["video.final", ["charla/video.final.mp4"]],
    ])
  })
  it("names the parent only of the subfolders whose name repeats", () => {
    const grupos = agrupar([
      foto("charla/2024/fotos/1.jpg"),
      foto("charla/2025/fotos/1.jpg"),
      foto("charla/afiches/1.jpg"),
    ])
    expect(grupos.map((g) => g.titulo)).toEqual(["2024 / fotos", "2025 / fotos", "afiches"])
  })
  it("splits more than 200 images in parts", () => {
    const grupos = agrupar(Array.from({ length: 201 }, (_, i) => foto(`f/${i}.jpg`)))
    expect(grupos.map((g) => [g.titulo, g.archivos.length])).toEqual([
      ["f (parte 1 de 2)", 200],
      ["f (parte 2 de 2)", 1],
    ])
  })
})

describe("señales de paciente", () => {
  const hoja = (texto: string) => [{ pagina: 3, texto }]
  it("checks the digit of a RUT", () => {
    expect(rutValido("12.345.678", "5")).toBe(true)
    expect(rutValido("12.345.678", "6")).toBe(false)
    expect(rutValido("10000013", "K")).toBe(true)
  })
  it("holds a document with a valid RUT and says only where", () => {
    const senal = senalEnTexto(hoja("Rut: 12.345.678-5"))
    expect(senal).toEqual({ tipo: "rut", pagina: 3 })
    expect(senal && textoDeSenal(senal)).toBe("Tiene un RUT en la página 3.")
  })
  it("does not hold a range of pages or a number with a wrong digit", () => {
    expect(senalEnTexto(hoja("Revista 1234567-8, pp. 12345678-9"))).toBeNull()
  })
  it("does not hold a book that explains what an anamnesis is", () => {
    expect(
      senalEnTexto(hoja("La anamnesis es la primera etapa. En la ficha clínica se anota el nombre: siempre.")),
    ).toBeNull()
  })
  it("holds a clinical record: the term next to a person's data", () => {
    const senal = senalEnTexto(hoja("FICHA CLÍNICA\nNombre: Juana Pérez\nEdad: 34"))
    expect(senal).toEqual({ tipo: "termino", termino: "ficha clinica", pagina: 3 })
    expect(senal && textoDeSenal(senal)).toBe("Dice «ficha clínica» junto a los datos de una persona en la página 3.")
  })
  it("does not join a term with data that is far away", () => {
    expect(senalEnTexto(hoja(`Anamnesis.${" x".repeat(400)} Nombre: Juana Pérez`))).toBeNull()
  })
  it.each(["NFC", "NFD"] as const)("holds a record whose accents are written as %s", (forma) => {
    expect(senalEnTexto(hoja("FICHA CLÍNICA\nNombre: José Pérez".normalize(forma)))).toEqual({
      tipo: "termino",
      termino: "ficha clinica",
      pagina: 3,
    })
  })
  it.each(["Motivo de\nconsulta", "MOTIVO  DE \r\n CONSULTA", "Motivo\u00a0de consulta"])(
    "finds a term split as %j",
    (termino) => {
      expect(senalEnTexto(hoja(`${termino}\nNombre: Juana Soto`))).toEqual({
        tipo: "termino",
        termino: "motivo de consulta",
        pagina: 3,
      })
    },
  )
  it("finds a person's data whose label is split by a line break", () => {
    expect(senalEnTexto(hoja("Epicrisis. Fecha de\nnacimiento: 3/4/1990"))).toMatchObject({ termino: "epicrisis" })
  })
  it("finds a term written without accents", () => {
    expect(senalEnTexto(hoja("ficha clinica\nPaciente: Juana Soto"))).toMatchObject({ termino: "ficha clinica" })
  })
  it("does not hold a split term without a person's data next to it", () => {
    expect(senalEnTexto(hoja("La anamnesis y el motivo de\nconsulta son la primera etapa."))).toBeNull()
  })
  it("measures the window from where a split term ends", () => {
    const hasta = (relleno: number) => senalEnTexto(hoja(`ficha \n clinica${"x".repeat(relleno)} 9 8765 4321`))
    expect(hasta(288)).toMatchObject({ termino: "ficha clinica" })
    expect(hasta(289)).toBeNull()
  })
  it("reads about 1 MB of text quickly", () => {
    const libro = "La anamnesis y la ficha \n clínica.   ".repeat(27_000)
    const inicio = performance.now()
    expect(senalEnTexto(hoja(`${libro}${" ".repeat(100_000)}`))).toBeNull()
    expect(performance.now() - inicio).toBeLessThan(5_000)
  })
  it.each([
    "ficha_clinica_juana.pdf",
    "Ficha-Clínica.pdf",
    "ficha  clinica.pdf",
    "ficha - clinica.pdf",
    "motivo__de_-_consulta.docx",
    "informe psicologico.pdf".normalize("NFD"),
  ])("holds the file name %j", (nombre) => {
    expect(senalEnNombre(nombre)).toEqual({ tipo: "nombre_de_archivo" })
  })
  describe("a RUT however it is written", () => {
    it.each([
      "Juana_12345678-5.pdf",
      "12345678-5_informe.pdf",
      "RUT12.345.678-5",
      "12.345.678-5Nombre",
      "ficha.12345678-5.pdf",
      "juana.12.345.678-5.pdf",
    ])("is found in %j, as a name and as text", (nombre) => {
      expect(senalEnNombre(nombre)).toEqual({ tipo: "nombre_de_archivo" })
      if (!nombre.startsWith("ficha.") && !nombre.startsWith("juana.")) {
        expect(senalEnTexto(hoja(nombre))).toEqual({ tipo: "rut", pagina: 3 })
      }
    })
    it.each(["\u2010", "\u2011", "\u2012", "\u2013", "\u2014", "\u2015", "\u2212"])(
      "is found with the hyphen %j",
      (guion) => {
        expect(senalEnTexto(hoja(`12.345.678${guion}5`))).toEqual({ tipo: "rut", pagina: 3 })
        expect(senalEnNombre(`12345678${guion}5.pdf`)).toEqual({ tipo: "nombre_de_archivo" })
      },
    )
    it.each(["ISBN 978-956-7654-12-3", "ISBN 9789561234567-8", "12345678-90", "112345678-5"])(
      "is not seen in %j",
      (texto) => {
        expect(senalEnTexto(hoja(texto))).toBeNull()
        expect(senalEnNombre(`${texto}.pdf`)).toBeNull()
      },
    )
  })

  it.each([
    "9 8765 4321",
    "Teléfono: 987654321",
    "Fono 987654321",
    "Celular: 987654321",
    "Cel. 987654321",
    "TEL.: 987654321",
    "Teléfono de contacto: 22345678",
    "+56-9-8765-4321",
    "(56) 9 8765 4321",
    "+56 2 2345 6789",
    "+56987654321",
    "Fecha de nacimiento: 12 de marzo de 1985",
    "Fecha nacimiento: 12/03/1985",
    "Fecha Nac.: 12-03-85",
    "F. Nac 12.03.1985",
    "Nombre: Juana",
    "Nombres: Juana",
    "Nombre y apellido: Juana Soto",
    "NOMBRE Y APELLIDOS: JUANA SOTO",
    "Nombres y apellidos:\nJuana Soto",
    "Nombre completo: María de los Ángeles",
    "Nombre: de la Fuente, Juana",
    "Paciente: J. Pérez",
    "Paciente: J.P.",
    "Nombre: Juana Edad: 34",
    "Nombre:\nJuana Pérez Edad: 34",
    "Nombre:\nJuana Pérez RUT: 1",
    "Nombre: Rut Soto",
    "Nombre:\nRut Soto",
    "Nombre:\nJuana Pérez\nInstitución: Colegio Sur",
    "E-mail: ana@example.com",
    "Correo electrónico:\nana@example.com",
    "Mail ana@example.com",
  ])("holds a term next to %j", (dato) => {
    expect(senalEnTexto(hoja(`Anamnesis\n${dato}`))).toMatchObject({ termino: "anamnesis" })
  })

  it.each([
    "ana@example.com",
    "987654321",
    "ISBN 9569 8765 4321",
    "ISBN 978569 87654321",
    "12 de marzo de 1985",
    "Nombre: ______\nEdad: ____",
    "Nombre:\nEdad: 34",
    "Nombre:\nFecha de nacimiento:",
    "Nombre:\nDirección particular:",
    "Nombre:\nRUT:",
    "Nombre:\nRut Edad:",
    "Nombre: RUT: Edad:",
    "Nombre:\nN° de ficha:",
    "Nombre:   Edad:   Sexo:",
    "Nombre:\nInstitución:",
    "Nombre:\nCargo:",
    "Nombre:\nFirma:",
    "Nombre:\nObservaciones:",
    "Nombre:\nTítulo:",
    "Nombre:\nCédula de identidad:",
    "Nombre:\nPsicóloga tratante:",
    "Nombre: el nombre del autor",
    "Paciente: No sé qué me pasa.",
    "Paciente: Me siento mal.",
  ])("does not hold a term next to %j", (dato) => {
    expect(senalEnTexto(hoja(`Anamnesis\n${dato}`))).toBeNull()
  })

  it("holds a file whose name separates the words with dots", () => {
    expect(senalEnNombre("ficha.clinica.juana.pdf")).toEqual({ tipo: "nombre_de_archivo" })
  })
  it("holds a file by its name", () => {
    expect(senalEnNombre("Informe_Psicológico_JP.pdf")).toEqual({ tipo: "nombre_de_archivo" })
    expect(senalEnNombre("sesion paciente 3.m4a")).toEqual({ tipo: "nombre_de_archivo" })
    expect(senalEnNombre("charla-adolescencia.mp4")).toBeNull()
  })
})

describe("estimarLote", () => {
  const tarifas: Tarifas = {
    transcripcionPorHora: 0.22,
    porGrupoDeImagenes: 0.13,
    porTramo: { min: 0.01, max: 0.07 },
    ficha: { min: 0.02, max: 0.27 },
    vocesMaximo: 0.05,
  }
  const medida = (cambios: Partial<Medida>): Medida => ({
    tipo: "documento",
    rol: "referente",
    caracteres: null,
    segundos: null,
    bytes: 1_000_000,
    imagenes: 0,
    leerPantalla: false,
    ...cambios,
  })
  it("prices a document by its chunks", () => {
    const { min, max } = estimarLote(tarifas, [medida({ caracteres: 24_001 })])
    expect(min).toBeCloseTo(0.03)
    expect(max).toBeCloseTo(0.21)
  })
  it("prices 45 images as three groups", () => {
    const { desglose } = estimarLote(tarifas, [medida({ tipo: "imagen", imagenes: 45 })])
    expect(desglose.imagenes.min).toBeCloseTo(0.4)
    expect(desglose.imagenes.max).toBeCloseTo(0.39 + 4 * 0.07)
  })
  it("adds the screen of a video to its speech only when she asked for it", () => {
    const hora = { tipo: "video" as const, segundos: 3600 }
    const sin = estimarLote(tarifas, [medida(hora)])
    const con = estimarLote(tarifas, [medida({ ...hora, leerPantalla: true })])
    expect(sin.min).toBeCloseTo(0.22 + 5 * 0.01)
    expect(sin.max).toBeCloseTo(0.22 + 0.05 + 5 * 0.07)
    expect(sin.pantallaSiNoHabla).toBeCloseTo(10 * 0.13 + 17 * 0.07)
    expect(con.max).toBeCloseTo(0.22 + 0.05 + 22 * 0.07 + 10 * 0.13)
    expect(con.pantallaSiNoHabla).toBe(0)
    const reel = estimarLote(tarifas, [medida({ ...hora, segundos: 30, leerPantalla: true })])
    // 30 screens: two groups, and 30,500 characters are 3 chunks.
    expect(reel.max).toBeCloseTo((0.22 * 30) / 3600 + 0.05 + 3 * 0.07 + 2 * 0.13)
  })
  it("charges the ideas of what the screen of a video says", () => {
    const hora = { tipo: "video" as const, segundos: 3600 }
    // 60,000 characters of speech are 5 chunks; 200 screens add 200,000, up to 22 chunks.
    const con = estimarLote(tarifas, [medida({ ...hora, leerPantalla: true })])
    expect(con.max).toBeCloseTo(0.22 + 0.05 + 22 * 0.07 + 10 * 0.13)
    expect(con.min).toBeCloseTo(0.22 + 5 * 0.01 + 0.13)
    expect(estimarLote(tarifas, [medida(hora)]).pantallaSiNoHabla).toBeCloseTo(10 * 0.13 + 17 * 0.07)
  })
  it("does not add screen text to the card of a strategy video", () => {
    const video = { tipo: "video" as const, segundos: 3600, rol: "estrategia" as const }
    expect(estimarLote(tarifas, [medida({ ...video, leerPantalla: true })]).max).toBeCloseTo(0.22 + 0.05 + 0.27 + 1.3)
    expect(estimarLote(tarifas, [medida(video)]).pantallaSiNoHabla).toBeCloseTo(1.3)
  })
  it("gives the most that reading the screen of a finished video can cost", () => {
    // 200 screens: 10 groups, and up to 200,000 characters more for the ideas (17 chunks).
    expect(maximoDeLeerPantalla(tarifas, 0.35)).toBeCloseTo(0.35 + 10 * 0.13 + 17 * 0.07)
  })
  it("widens the range of an audio without duration and counts it", () => {
    const { min, max, sinDuracion } = estimarLote(tarifas, [medida({ tipo: "audio", bytes: 28_800_000 })])
    expect(sinDuracion).toBe(1)
    expect(min).toBeLessThan(0.02)
    expect(max).toBeGreaterThan(0.22)
  })
  it("prices strategy by its card", () => {
    expect(estimarLote(tarifas, [medida({ rol: "estrategia", caracteres: 90_000 })])).toMatchObject({
      min: 0.02,
      max: 0.27,
    })
  })
})

describe("palabras", () => {
  it.each([
    [0.07, 0.07, "Cerca de US$ 0,07"],
    [0.29, 0.29, "Cerca de US$ 0,29"],
    [1.1, 1.1, "Cerca de US$ 1,10"],
    [0.011, 0.074, "Entre US$ 0,01 y US$ 0,08"],
    [0, 0.001, "Entre US$ 0,00 y US$ 0,01"],
  ])("writes the range %s to %s", (min, max, texto) => {
    expect(textoDeRango({ min, max })).toBe(texto)
  })
  it("does not round a whole cent up", () => {
    expect(textoDeVideoSinVoz(1.1)).toContain("hasta US$ 1,10.")
    expect(textoDeVideoSinVoz(0.07)).toContain("hasta US$ 0,07.")
  })
  const repetido = {
    huella: null,
    enlace: null,
    material_id: "11111111-2222-4333-8444-555555555555",
    titulo: "Charla",
    estado: "listo",
    subido_en: "2026-12-28T15:00:00Z",
  }
  it("rounds a maximum up to the cent", () => {
    expect(hastaDolares(2.841)).toBe("hasta US$ 2,85")
  })
  it("says when she uploaded it, without the year while it is this one", () => {
    expect(textoDeRepetido(repetido, new Date("2026-12-31T12:00:00Z"))).toBe(
      "Ya lo subiste el 28 de diciembre como «Charla».",
    )
  })
  it("adds the year once it is another one, counted in Chile", () => {
    // 1 January in UTC is still 31 December in Santiago.
    expect(textoDeRepetido(repetido, new Date("2027-01-01T02:00:00Z"))).not.toContain("2026")
    expect(textoDeRepetido(repetido, new Date("2027-01-05T12:00:00Z"))).toContain("el 28 de diciembre de 2026 como")
  })
  it("names the photos that were already there, up to ten", () => {
    expect(textoDeFotosRepetidas(["a.jpg", "b.jpg"], 5)).toBe("Ya subiste 2 de estas 5 fotos: a.jpg y b.jpg.")
    const doce = Array.from({ length: 12 }, (_, i) => `${i + 1}.jpg`)
    expect(textoDeFotosRepetidas(doce, 20)).toMatch(/^Ya subiste 12 de estas 20 fotos: 1\.jpg, .*, 10\.jpg y 2 más\.$/)
    expect(textoDeFotosRepetidas(["a.jpg", "b.jpg"], 2)).toBe("Ya subiste estas 2 fotos.")
  })
})
