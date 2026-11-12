// NDL古典籍OCR engine adapter (wraps @nakamura196/ndl-koten-ocr-web).
//
// The package runs RTMDet (layout) + PARSeq (recognition) + XY-cut reading
// order entirely in the browser via onnxruntime-web. Models are served from
// `/models/` (copied there by the `prebuild` script). The ONNX runtime is
// externalised to the global `window.ort` (see next.config.js) and loaded from
// a CDN on demand, so it never weighs on pages that don't run OCR.

import type {
  OcrDetection,
  OcrEngine,
  OcrEngineMeta,
  OcrInput,
  OcrProgressCallback,
  OcrResult,
  RecognizeOptions,
} from '../types'

type NDLKotenOCRInstance = import('@nakamura196/ndl-koten-ocr-web').NDLKotenOCR
type NDLParseqInstance = InstanceType<typeof import('@nakamura196/ndl-koten-ocr-web')['PARSEQ']>

const ORT_CDN = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/ort.min.js'

export const NDL_KOTEN_META: OcrEngineMeta = {
  id: 'ndl-koten',
  labelKey: 'engines.ndlKoten',
  scripts: ['ja-classical'],
  modelLoad: { kind: 'public-assets', basePath: process.env.NEXT_PUBLIC_OCR_MODEL_BASE || '/models/' },
}

/** Normalise the package's 0–1 or 0–100 progress to a 0–1 ratio. */
function toRatio(progress: number): number | undefined {
  if (typeof progress !== 'number' || Number.isNaN(progress)) return undefined
  return progress > 1 ? progress / 100 : progress
}

let ortPromise: Promise<void> | null = null

/** Ensure `window.ort` exists (the NDL package expects the ONNX runtime as a
 *  global; onnxruntime-web is externalised to `ort` in next.config.js). */
function ensureOrt(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve()
  if ((window as unknown as { ort?: unknown }).ort) return Promise.resolve()
  if (!ortPromise) {
    ortPromise = new Promise<void>((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>(`script[src="${ORT_CDN}"]`)
      if (existing) {
        existing.addEventListener('load', () => resolve())
        existing.addEventListener('error', () => reject(new Error('Failed to load onnxruntime-web')))
        return
      }
      const script = document.createElement('script')
      script.src = ORT_CDN
      script.async = false
      script.onload = () => resolve()
      script.onerror = () => reject(new Error('Failed to load onnxruntime-web'))
      document.head.appendChild(script)
    })
  }
  return ortPromise
}

interface NdlTextElement {
  x: number
  y: number
  width: number
  height: number
  text: string
  confidence?: number
}

/** Map a ProcessResult into our engine-neutral OcrResult. Prefers the typed
 *  `json.document.image.text` shape, falling back to the raw detections. */
export function extractDetections(result: {
  detections?: Array<{ box?: number[]; text?: string; confidence?: number }>
  json?: { document?: { image?: { text?: NdlTextElement[] } } }
  text?: string
}): OcrResult {
  const detections: OcrDetection[] = []

  const items = result.json?.document?.image?.text
  if (Array.isArray(items) && items.length > 0) {
    for (const it of items) {
      detections.push({
        box: [it.x, it.y, it.width, it.height],
        text: it.text ?? '',
        score: it.confidence,
      })
    }
  } else if (Array.isArray(result.detections)) {
    for (const det of result.detections) {
      const b = det.box ?? []
      if (b.length >= 4) {
        detections.push({
          box: [b[0], b[1], b[2], b[3]],
          text: det.text ?? '',
          score: det.confidence,
        })
      }
    }
  }

  const text =
    result.text ?? detections.map((d) => d.text).filter(Boolean).join('\n')
  return { text, detections, raw: result }
}

export class NdlKotenOcrEngine implements OcrEngine {
  readonly meta = NDL_KOTEN_META
  private ocr: NDLKotenOCRInstance | null = null
  private initPromise: Promise<void> | null = null
  // Recognition-only model, used for per-zone OCR (see recognizeRegion).
  private parseq: NDLParseqInstance | null = null
  private parseqInit: Promise<void> | null = null

  private get modelBase(): string {
    return this.meta.modelLoad.kind === 'public-assets'
      ? this.meta.modelLoad.basePath
      : '/models/'
  }

  async init(opts?: { onProgress?: OcrProgressCallback }): Promise<void> {
    if (!this.initPromise) {
      this.initPromise = (async () => {
        await ensureOrt()
        const { NDLKotenOCR } = await import('@nakamura196/ndl-koten-ocr-web')
        const ocr = new NDLKotenOCR()
        this.ocr = ocr
        await ocr.init({
          modelPath: this.modelBase,
          progressCallback: (progress: number, message: string) =>
            opts?.onProgress?.({ phase: 'init', ratio: toRatio(progress), message }),
        })
      })()
    }
    return this.initPromise
  }

  /** Lazily load ONLY the PARSeq recognizer (no layout detector) — used for
   *  per-zone OCR. Mirrors how the package wires PARSEQ inside `init()`. */
  private ensureRecognizer(opts?: { onProgress?: OcrProgressCallback }): Promise<void> {
    if (!this.parseqInit) {
      this.parseqInit = (async () => {
        await ensureOrt()
        const { PARSEQ } = await import('@nakamura196/ndl-koten-ocr-web')
        const base = this.modelBase
        const parseq = new PARSEQ(
          `${base}parseq-ndl-32x384-tiny-10.onnx`,
          {},
          null,
          `${base}NDLmoji.yaml`,
        )
        await parseq.initialize(null, null, (progress: number, message: string) =>
          opts?.onProgress?.({ phase: 'init', ratio: toRatio(progress), message }),
        )
        this.parseq = parseq
      })()
    }
    return this.parseqInit
  }

  private async run(input: OcrInput, opts?: RecognizeOptions): Promise<OcrResult> {
    await this.init({ onProgress: opts?.onProgress })
    if (!this.ocr) throw new Error('NDL OCR engine failed to initialise')
    const result = await this.ocr.process(
      input as HTMLImageElement | HTMLCanvasElement,
      {
        imageName: opts?.imageName,
        onProgress: (progress: number, message: string) =>
          opts?.onProgress?.({ phase: 'recognize', ratio: toRatio(progress), message }),
      },
    )
    return extractDetections(result)
  }

  /** Full-page OCR: run the whole pipeline (layout detection + recognition). */
  recognizeImage(input: OcrInput, opts?: RecognizeOptions): Promise<OcrResult> {
    return this.run(input, opts)
  }

  /** Per-zone OCR: recognise the crop as a SINGLE line with PARSeq, skipping
   *  layout detection. RTMDet is tuned for full pages — running it on a small
   *  single-line crop mis-detects (empty or wrong results), which is why the
   *  full-page pipeline reads better. The crop is one line, so we don't need it.
   *  (A zone holding multiple lines, e.g. 割注, should be split per line or run
   *  through full-page OCR.) */
  async recognizeRegion(input: OcrInput, opts?: RecognizeOptions): Promise<OcrResult> {
    await this.ensureRecognizer({ onProgress: opts?.onProgress })
    if (!this.parseq) throw new Error('NDL recognizer failed to initialise')
    opts?.onProgress?.({ phase: 'recognize', message: 'recognizing' })
    const text = (await this.parseq.read(input as HTMLImageElement | HTMLCanvasElement)).trim()
    return { text, detections: [] }
  }
}
