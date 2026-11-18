import '@testing-library/jest-dom/vitest'

// Mock window.matchMedia
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation(query => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(), // deprecated
    removeListener: vi.fn(), // deprecated
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
})

// Mock scrollIntoView
Element.prototype.scrollIntoView = vi.fn()

// The NDL OCR engine lazily injects the ONNX runtime as `window.ort`; provide a
// stub so `ensureOrt()` resolves without a real CDN load in tests.
if (typeof window !== 'undefined' && !window.ort) {
  window.ort = {}
}

// jsdom has no 2D canvas — provide a minimal context so OCR cropping code runs.
if (typeof HTMLCanvasElement !== 'undefined') {
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({
    drawImage: vi.fn(),
    getImageData: vi.fn(() => ({ data: new Uint8ClampedArray(4) })),
    putImageData: vi.fn(),
    clearRect: vi.fn(),
  }))
}

// jsdom does not implement object URLs — stub them globally.
if (!global.URL.createObjectURL) {
  let objectUrlCounter = 0
  global.URL.createObjectURL = vi.fn(() => `blob:mock/${objectUrlCounter++}`)
  global.URL.revokeObjectURL = vi.fn()
}

// Mock crypto.randomUUID
Object.defineProperty(global, 'crypto', {
  value: {
    randomUUID: () => 'test-uuid-' + Math.random().toString(36).substr(2, 9)
  }
})

// Mock Next.js Request/Response for API route tests
global.Request = class Request {
  constructor(input, init) {
    this.url = input
    this.method = init?.method || 'GET'
    this.headers = new Map(Object.entries(init?.headers || {}))
    this.nextUrl = new URL(input)
  }
}

global.Response = class Response {
  constructor(body, init) {
    this.body = body
    this.status = init?.status || 200
    this.statusText = init?.statusText || 'OK'
    this.headers = new Map(Object.entries(init?.headers || {}))
  }
  
  async json() {
    return JSON.parse(this.body)
  }
}