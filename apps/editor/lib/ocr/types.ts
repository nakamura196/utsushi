// Shared types for the pluggable client-side OCR layer.
//
// Every OCR engine (NDL古典籍OCR, Tesseract, …) implements `OcrEngine` and is
// registered in `registry.ts`. The editor talks only to this interface, so
// adding an engine never touches the UI or the document-mutation code.

/** Image input an engine can OCR. All are in their own pixel space. */
export type OcrInput = HTMLImageElement | HTMLCanvasElement | ImageBitmap

/** One recognised text region, in the SOURCE-image pixel space of the input
 *  passed to the engine. `box` is `[x, y, width, height]`, or `null` for a
 *  line the engine read but could not place (PaddleOCR-VL's Spotting now and
 *  then returns text without a position). Such lines are kept in reading order
 *  so nothing read is silently lost; they become lines without a zone. */
export interface OcrDetection {
  box: [number, number, number, number] | null
  text: string
  score?: number
}

/** Local OCR's self-check of a positioned reading (`mode: "lines"`, 0.1.6+):
 *  it also reads the image without positions and compares the two.
 *  `problems` may hold `runaway` (stopped; the lines are the plain reading,
 *  unplaced), `repeat` (the same glyph or line over and over) and
 *  `stopped_early` (far fewer characters than the plain reading). */
export interface OcrCheck {
  placed: number
  unplaced: number
  plainLines: number
  plainChars: number
  problems: string[]
}

/** Engine output. `text` is the reading-ordered concatenation; `detections`
 *  drive zone/line creation for full-page OCR. `raw` keeps the engine-native
 *  payload for debugging/export. */
export interface OcrResult {
  text: string
  detections: OcrDetection[]
  /** Only from engines that check their own reading (PaddleOCR-VL via Local OCR). */
  check?: OcrCheck
  /** Lines a second reading of the same image has and this one does not: possibly
   *  text the engine skipped (TongGuOCR now and then leaves out whole columns). */
  missed?: string[]
  raw?: unknown
}

export type OcrPhase = 'init' | 'recognize'

export interface OcrProgress {
  phase: OcrPhase
  /** 0–1 when known. */
  ratio?: number
  message?: string
}

export type OcrProgressCallback = (progress: OcrProgress) => void

/** Where an engine's model/runtime comes from — surfaced in the UI so the user
 *  knows a download may happen. */
export type ModelLoadStrategy =
  | { kind: 'public-assets'; basePath: string } // e.g. NDL: /models/ (+ ort via CDN)
  | { kind: 'cdn-worker' } // e.g. tesseract.js: wasm + traineddata from CDN
  // e.g. PaddleOCR-VL on 127.0.0.1. `app` is the page of the desktop app that
  // serves it (the recommended way); `launcher` is the older script bundle the
  // user can download instead. The engine picker links to both.
  | { kind: 'local-server'; endpoint: string; app?: string; launcher?: string }
  | { kind: 'none' }

export interface OcrEngineMeta {
  /** Stable key, e.g. 'ndl-koten' | 'tesseract'. */
  id: string
  /** i18n key resolved at the UI layer, e.g. 'Ocr.engines.ndlKoten'. */
  labelKey: string
  /** Scripts/languages the engine targets, e.g. ['ja-classical'] or ['ja','en']. */
  scripts: string[]
  /** Default languages passed to the engine when applicable. */
  defaultLanguages?: string[]
  /** Mark engines that are not production-ready. */
  experimental?: boolean
  /** Its lines can be cut at single glosses and empty spaces (`layout.ts`). */
  refinesLayout?: boolean
  modelLoad: ModelLoadStrategy
}

export interface RecognizeOptions {
  languages?: string[]
  imageName?: string
  signal?: AbortSignal
  onProgress?: OcrProgressCallback
  /** The input is a range the user drew, not a whole page. Engines that care
   *  (PaddleOCR-VL pads a long thin range before reading) may use it. */
  range?: boolean
}

/** An engine failure the UI should show in the user's language. `key` is
 *  resolved under the `Ocr.errors` message namespace with `values` filled in;
 *  `message` stays English for the console and for callers with no translator.
 *  Engines throw plain `Error` for faults only a developer can act on. */
export class OcrError extends Error {
  constructor(
    readonly key: string,
    message: string,
    readonly values?: Record<string, string | number>,
  ) {
    super(message)
    this.name = 'OcrError'
  }
}

export interface OcrEngine {
  readonly meta: OcrEngineMeta
  /** Lazily load models/runtime. Idempotent — safe to call repeatedly. */
  init(opts?: { onProgress?: OcrProgressCallback; signal?: AbortSignal }): Promise<void>
  /** OCR a single pre-cropped region (per-zone flow). Boxes, if any, are
   *  relative to the region; callers usually only use `text`. */
  recognizeRegion(input: OcrInput, opts?: RecognizeOptions): Promise<OcrResult>
  /** OCR a whole page image (full-page flow). Detections are in the input's
   *  pixel space. */
  recognizeImage(input: OcrInput, opts?: RecognizeOptions): Promise<OcrResult>
  /** Release workers/sessions. */
  dispose?(): Promise<void>
}
