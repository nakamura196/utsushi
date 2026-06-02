import '@testing-library/jest-dom'

// Mock window.matchMedia
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: jest.fn().mockImplementation(query => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: jest.fn(), // deprecated
    removeListener: jest.fn(), // deprecated
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    dispatchEvent: jest.fn(),
  })),
})

// Mock scrollIntoView
Element.prototype.scrollIntoView = jest.fn()

// The NDL OCR engine lazily injects the ONNX runtime as `window.ort`; provide a
// stub so `ensureOrt()` resolves without a real CDN load in tests.
if (typeof window !== 'undefined' && !window.ort) {
  window.ort = {}
}

// jsdom has no 2D canvas — provide a minimal context so OCR cropping code runs.
if (typeof HTMLCanvasElement !== 'undefined') {
  HTMLCanvasElement.prototype.getContext = jest.fn(() => ({
    drawImage: jest.fn(),
    getImageData: jest.fn(() => ({ data: new Uint8ClampedArray(4) })),
    putImageData: jest.fn(),
    clearRect: jest.fn(),
  }))
}

// jsdom does not implement object URLs — stub them globally.
if (!global.URL.createObjectURL) {
  let objectUrlCounter = 0
  global.URL.createObjectURL = jest.fn(() => `blob:mock/${objectUrlCounter++}`)
  global.URL.revokeObjectURL = jest.fn()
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