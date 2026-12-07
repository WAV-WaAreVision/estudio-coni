import { readFileSync } from "node:fs"
import { join } from "node:path"
import { render } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { HuecoFlotante, huecoDeBarra, tapaAlFoco } from "@/components/ui/hueco-flotante"

const CSS = readFileSync(join(process.cwd(), "app/globals.css"), "utf-8")

afterEach(() => {
  document.documentElement.style.removeProperty("--hueco-flotante")
  vi.restoreAllMocks()
})

describe("huecoDeBarra", () => {
  it("is the bar's offset from the bottom plus its height while it is pinned", () => {
    expect(huecoDeBarra({ position: "sticky", bottom: "100.5px" }, 60.2)).toBe(161)
    expect(huecoDeBarra({ position: "fixed", bottom: "16px" }, 80)).toBe(96)
  })

  it("is 0 in the flow (a computer for the idea's actions, large text for both)", () => {
    expect(huecoDeBarra({ position: "static", bottom: "100px" }, 60)).toBe(0)
    expect(huecoDeBarra({ position: "sticky", bottom: "auto" }, 60)).toBe(0)
  })
})

describe("HuecoFlotante", () => {
  it("keeps the floating bar's room on the page and gives it back when the bar goes", () => {
    const { unmount } = render(
      <section data-barra-flotante>
        <HuecoFlotante />
      </section>,
    )
    // jsdom has no layout: a static bar of 0 px leaves 0 px of room.
    expect(document.documentElement.style.getPropertyValue("--hueco-flotante")).toBe("0px")
    unmount()
    expect(document.documentElement.style.getPropertyValue("--hueco-flotante")).toBe("")
  })

  it("keeps the room of the bar still on the page when another one goes", () => {
    // jsdom has no layout: each bar says its height in data-alto.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      return new DOMRect(0, 0, 100, Number(this.dataset.alto ?? 0))
    })
    function Pagina({ conLote }: { conLote: boolean }) {
      return (
        <>
          <div data-barra-flotante data-alto="60" style={{ position: "sticky", bottom: "100px" }}>
            <HuecoFlotante />
          </div>
          {conLote ? (
            <section data-barra-flotante data-alto="120" style={{ position: "sticky", bottom: "100px" }}>
              <HuecoFlotante />
            </section>
          ) : null}
        </>
      )
    }
    const { rerender, unmount } = render(<Pagina conLote />)
    const hueco = () => document.documentElement.style.getPropertyValue("--hueco-flotante")
    expect(hueco()).toBe("220px")
    rerender(<Pagina conLote={false} />)
    expect(hueco()).toBe("160px")
    unmount()
    expect(hueco()).toBe("")
  })
})

describe("tapaAlFoco", () => {
  const caja = (arriba: number, abajo: number) => new DOMRect(0, arriba, 300, abajo - arriba)

  it("says a focused control that a pinned bar covers, even in part", () => {
    expect(tapaAlFoco(caja(500, 560), [caja(540, 640)])).toBe(true)
  })

  it("leaves a focused control clear of every bar", () => {
    expect(tapaAlFoco(caja(400, 460), [caja(540, 640)])).toBe(false)
    expect(tapaAlFoco(caja(400, 460), [])).toBe(false)
  })
})

describe("the pinned bars' room in globals.css (change 28a)", () => {
  it("knows the nav's height from its tab: the icon over its label line, never shorter than the 3.5rem floor", () => {
    expect(CSS).toMatch(
      /--alto-pestana:\s*max\(3\.5rem, calc\(var\(--t-meta\) \* \(1\.45 \+ var\(--i-meta\)\) \+ 18px\)\);/,
    )
    expect(CSS).toMatch(/--alto-nav:\s*calc\(var\(--alto-pestana\) \+ 32px \+ env\(safe-area-inset-bottom\)\);/)
    expect(CSS).toMatch(/--alto-nav-arriba:\s*calc\(var\(--alto-pestana\) \+ 16px\);/)
  })

  it("keeps the bottom nav and the floating bar's room below md, where the nav is shown and pinned", () => {
    expect(CSS).toMatch(
      /@media \(max-width: 767\.98px\)\s*\{\s*html:not\(\[data-letra="grande"\]\):has\(\.nav-inferior\):not\(:has\(\[data-barra-de-firma\]\)\)\s*\{\s*scroll-padding-bottom:\s*max\(calc\(var\(--alto-nav\) \+ 8px\), calc\(var\(--hueco-flotante, 0px\) \+ 8px\)\);/,
    )
  })

  it("keeps the top nav's room from md, and the floating bar's at the bottom", () => {
    expect(CSS).toMatch(
      /@media \(min-width: 768px\)\s*\{\s*html:not\(\[data-letra="grande"\]\):has\(\.nav-inferior\):not\(:has\(\[data-barra-de-firma\]\)\)\s*\{\s*scroll-padding-top:\s*calc\(var\(--alto-nav-arriba\) \+ 8px\);\s*scroll-padding-bottom:\s*calc\(var\(--hueco-flotante, 0px\) \+ 8px\);/,
    )
  })

  it("never applies on a signing screen, so the sign bar's rule wins whatever the order or the specificity", () => {
    const reglas = CSS.match(/html:not\(\[data-letra="grande"\]\):has\(\.nav-inferior\)[^{]*\{/g) ?? []
    expect(reglas).toHaveLength(2)
    for (const regla of reglas) expect(regla).toContain(":not(:has([data-barra-de-firma]))")
  })
})

describe("the idea's actions in globals.css (change 28a)", () => {
  it("float 8 px above the bottom nav below md, and stay in the card at large text", () => {
    expect(CSS).toMatch(
      /@media \(max-width: 767\.98px\)\s*\{\s*\.acciones-de-idea\s*\{\s*position:\s*sticky;\s*bottom:\s*calc\(var\(--alto-nav\) \+ 8px\);\s*z-index:\s*var\(--capa-barra\);/,
    )
    expect(CSS).toMatch(/html\[data-letra="grande"\] \.acciones-de-idea\s*\{\s*position:\s*static;/)
  })
})

describe("the toast above a floating bar in globals.css (change 28a)", () => {
  it("rises over the floating bar's room on a phone, never lower than above the nav", () => {
    expect(CSS).toMatch(
      /\.aviso\[data-lugar="nav"\]\s*\{\s*bottom:\s*max\(calc\(var\(--alto-nav\) \+ 12px\), calc\(var\(--hueco-flotante, 0px\) \+ 8px\)\);/,
    )
  })

  it("rises over the floating bar's room from md too, never lower than 16 px from the bottom", () => {
    expect(CSS).toMatch(
      /@media \(min-width: 768px\)\s*\{\s*\.aviso\[data-lugar="nav"\]\s*\{\s*bottom:\s*max\(calc\(16px \+ env\(safe-area-inset-bottom\)\), calc\(var\(--hueco-flotante, 0px\) \+ 8px\)\);/,
    )
  })
})
