import '@testing-library/jest-dom/vitest'
import 'fake-indexeddb/auto'
import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'

// Web Storage for tests.
// Newer Node versions ship an experimental global `localStorage` that is unusable without --localstorage-file and
// shadows jsdom's implementation (symptom: "Cannot read properties of undefined (reading 'clear')"). Installing our own
// in-memory Storage makes the tests independent of the Node/jsdom combination.
function memoryStorage() {
  const m = new Map()
  return {
    get length() { return m.size },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(String(k)) ? m.get(String(k)) : null),
    setItem: (k, v) => { m.set(String(k), String(v)) },
    removeItem: (k) => { m.delete(String(k)) },
    clear: () => m.clear(),
  }
}
for (const name of ['localStorage', 'sessionStorage']) {
  const store = memoryStorage()
  for (const target of new Set([globalThis, typeof window !== 'undefined' ? window : globalThis])) {
    Object.defineProperty(target, name, { value: store, configurable: true, writable: true })
  }
}

// jsdom gaps
window.scrollTo = () => {}
afterEach(() => { cleanup() })
