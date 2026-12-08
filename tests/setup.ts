import "@testing-library/jest-dom/vitest"
import { beforeEach } from "vitest"

// jsdom has no layout and no ResizeObserver: nothing it could observe ever changes size.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}

// Drafts (28d) live in localStorage, which jsdom keeps for a whole file: a draft written on one test's unmount would
// show a notice in the next. Node-environment files have no window.
beforeEach(() => {
  if (typeof window !== "undefined") window.localStorage.clear()
})
