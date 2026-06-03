// Manual mock for @nakamura196/ndl-koten-ocr-web.
//
// Avoids loading the real ONNX runtime in jsdom. `process()` returns a canned
// ProcessResult shaped like the real one (detections + json.document.image.text
// + text). Tests can override the next result via __setProcessResult.

let nextResult = {
  detections: [{ box: [10, 20, 40, 50], confidence: 0.9, class: 0, text: 'あ' }],
  xml: '<xml/>',
  json: {
    document: {
      image: {
        name: 'mock',
        width: 100,
        height: 200,
        text: [
          { id: 1, x: 10, y: 20, width: 30, height: 30, text: 'あ', confidence: 0.9 },
          { id: 2, x: 12, y: 60, width: 28, height: 30, text: 'い', confidence: 0.8 },
        ],
      },
    },
  },
  text: 'あ\nい',
}

class NDLKotenOCR {
  constructor() {
    this.initialized = false
  }
  async init(options) {
    this.initialized = true
    if (options && options.progressCallback) options.progressCallback(1, 'ready')
  }
  async process(_imageData, options) {
    if (options && options.onProgress) options.onProgress(1, 'done')
    return nextResult
  }
}

// Recognition-only model used by per-zone OCR. `read()` returns a canned line.
let nextReadText = 'あいう'

class PARSEQ {
  constructor(modelPath, _config, _configPath, charListPath) {
    this.modelPath = modelPath
    this.charListPath = charListPath
    this.initialized = false
  }
  async initialize(_configPath, _charListPath, progressCallback) {
    this.initialized = true
    if (progressCallback) progressCallback(1, 'ready')
  }
  async read() {
    return nextReadText
  }
}

function __setProcessResult(result) {
  nextResult = result
}

function __setReadText(text) {
  nextReadText = text
}

module.exports = { NDLKotenOCR, PARSEQ, __setProcessResult, __setReadText }
