import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import {
  AVISO_DE_PODCAST,
  enlaceAlSegundo,
  esPodcast,
  esYoutube,
  idDeVideo,
  PASOS_DE_YOUTUBE,
} from "@/lib/dominio/biblioteca/youtube"

describe("esYoutube", () => {
  it.each([
    "https://www.youtube.com/watch?v=abc123",
    "https://youtube.com/watch?v=abc123",
    "https://m.youtube.com/watch?v=abc123",
    "https://music.youtube.com/watch?v=abc123",
    "https://youtu.be/abc123",
    "https://www.youtube-nocookie.com/embed/abc123",
    "HTTPS://WWW.YOUTUBE.COM/watch?v=abc123",
    "  https://youtu.be/abc123  ",
  ])("recognizes %s", (url) => {
    expect(esYoutube(url)).toBe(true)
  })

  it.each([
    "https://notyoutube.com/nota",
    "https://youtube.com.evil.cl/nota",
    "https://ejemplo.cl/?u=https://youtu.be/abc",
    "https://example.com/nota",
    "youtube.com/watch?v=abc123",
    "no es un link",
    "",
  ])("does not treat %s as YouTube", (url) => {
    expect(esYoutube(url)).toBe(false)
  })

  it("says when to paste the transcript and still explains how to copy it (5c)", () => {
    expect(PASOS_DE_YOUTUBE).toContain("Si el video es privado o no se puede leer, pega la transcripción.")
    expect(PASOS_DE_YOUTUBE).toContain("Mostrar transcripción")
  })
})

describe("esPodcast", () => {
  it.each([
    "https://open.spotify.com/episode/4rOoJ6Egrf8K2IrywzwOMk",
    "https://podcasts.apple.com/cl/podcast/x/id123?i=456",
    "  HTTPS://OPEN.SPOTIFY.COM/episode/abc  ",
  ])("recognizes %s", (url) => {
    expect(esPodcast(url)).toBe(true)
  })

  it.each([
    "https://spotify.com/episode/abc",
    "https://open.spotify.com.evil.cl/episode/abc",
    "https://apple.com/podcasts",
    "https://www.youtube.com/watch?v=abc123",
    "no es un link",
  ])("does not treat %s as a podcast", (url) => {
    expect(esPodcast(url)).toBe(false)
  })

  it("says only the episode page is read for now", () => {
    expect(AVISO_DE_PODCAST).toBe("Por ahora leo solo la página del episodio; el audio llega más adelante.")
  })
})

it("writes Coni's copy without an em dash", () => {
  expect(readFileSync(join(__dirname, "../../lib/dominio/biblioteca/youtube.ts"), "utf-8")).not.toContain("\u2014")
})

describe("idDeVideo", () => {
  it.each([
    ["https://www.youtube.com/watch?v=z2TSHNK8fY8", "z2TSHNK8fY8"],
    ["https://youtube.com/watch?v=z2TSHNK8fY8&t=120s&list=PL1", "z2TSHNK8fY8"],
    ["https://www.youtube.com/watch?feature=share&v=z2TSHNK8fY8", "z2TSHNK8fY8"],
    ["https://m.youtube.com/watch?v=z2TSHNK8fY8", "z2TSHNK8fY8"],
    ["https://youtu.be/z2TSHNK8fY8", "z2TSHNK8fY8"],
    ["https://youtu.be/z2TSHNK8fY8?si=abc&t=30", "z2TSHNK8fY8"],
    ["https://www.youtube.com/shorts/z2TSHNK8fY8", "z2TSHNK8fY8"],
    ["https://www.youtube.com/embed/z2TSHNK8fY8?start=10", "z2TSHNK8fY8"],
    ["https://www.youtube-nocookie.com/embed/z2TSHNK8fY8", "z2TSHNK8fY8"],
    ["https://www.youtube.com/live/z2TSHNK8fY8?feature=shared", "z2TSHNK8fY8"],
    ["  HTTPS://WWW.YOUTUBE.COM/watch?v=z2TSHNK8fY8  ", "z2TSHNK8fY8"],
  ])("reads the id of %s", (url, id) => {
    expect(idDeVideo(url)).toBe(id)
  })

  it.each([
    "https://www.youtube.com/@CenterForBioethics",
    "https://www.youtube.com/channel/UC_x5XG1OV2P6uZZ5FSM9Ttw",
    "https://www.youtube.com/playlist?list=PL590L5WQmH8fJ54F369BLDSqIwcs-TCfs",
    "https://www.youtube.com/watch?v=corto",
    "https://www.youtube.com/watch",
    "https://vimeo.com/watch?v=z2TSHNK8fY8",
    "https://youtu.be/",
    "no es un enlace",
  ])("finds no video id in %s", (url) => {
    expect(idDeVideo(url)).toBeNull()
  })
})

describe("enlaceAlSegundo", () => {
  it("opens any link form of the video at that second", () => {
    expect(enlaceAlSegundo("https://youtu.be/z2TSHNK8fY8?si=abc", 1250)).toBe(
      "https://www.youtube.com/watch?v=z2TSHNK8fY8&t=1250s",
    )
    expect(enlaceAlSegundo("https://www.youtube.com/watch?v=z2TSHNK8fY8&t=99s", 0)).toBe(
      "https://www.youtube.com/watch?v=z2TSHNK8fY8&t=0s",
    )
  })

  it("is null for a link that is not a YouTube video", () => {
    expect(enlaceAlSegundo("https://open.spotify.com/episode/abc", 10)).toBeNull()
    expect(enlaceAlSegundo("https://www.youtube.com/@canal", 10)).toBeNull()
  })
})
