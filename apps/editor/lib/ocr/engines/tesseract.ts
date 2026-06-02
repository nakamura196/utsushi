// Tesseract.js engine adapter — a general-purpose, multi-language OCR that runs
// in a web worker (wasm + traineddata fetched from a CDN). Useful for Latin /
// modern scripts and as the reference implementation for the pluggable
// interface; classical Japanese is better served by the NDL engine.

import { createWorker } from 'tesseract.js'
import type {
  OcrDetection,
  OcrEngine,
  OcrEngineMeta,
  OcrInput,
  OcrProgressCallback,
  OcrResult,
  RecognizeOptions,
} from '../types'

export const TESSERACT_META: OcrEngineMeta = {
  id: 'tesseract',
  labelKey: 'engines.tesseract',
  scripts: ['ja', 'en', 'latin'],
  defaultLanguages: ['jpn', 'eng'],
  modelLoad: { kind: 'cdn-worker' },
}

type TesseractWorker = Awaited<ReturnType<typeof createWorker>>
type TesseractImageLike = Parameters<TesseractWorker['recognize']>[0]

interface Bbox {
  x0: number
  y0: number
  x1: number
  y1: number
}
interface TLine {
  text?: string
  confidence?: number
  bbox: Bbox
}
interface TParagraph {
  lines?: TLine[]
}
interface TBlock {
  paragraphs?: TParagraph[]
}
interface TesseractPage {
  text?: string
  blocks?: TBlock[] | null
}

const toBox = (b: Bbox): [number, number, number, number] => [
  b.x0,
  b.y0,
  b.x1 - b.x0,
  b.y1 - b.y0,
]

/**
 * Map a tesseract.js `Page` to our result. tesseract.js v7 has no top-level
 * `words`; text lines live under `blocks[].paragraphs[].lines[]`. We emit one
 * detection per text LINE — the right granularity for TEI line zones.
 */
export function mapPage(data: TesseractPage): OcrResult {
  const detections: OcrDetection[] = []
  for (const block of data.blocks ?? []) {
    for (const para of block.paragraphs ?? []) {
      for (const line of para.lines ?? []) {
        const text = (line.text ?? '').trim()
        if (!text) continue
        detections.push({
          box: toBox(line.bbox),
          text,
          score: typeof line.confidence === 'number' ? line.confidence / 100 : undefined,
        })
      }
    }
  }
  return { text: data.text ?? '', detections, raw: data }
}

export class TesseractEngine implements OcrEngine {
  readonly meta = TESSERACT_META
  private worker: TesseractWorker | null = null
  private initPromise: Promise<void> | null = null
  private langs: string[]

  constructor(langs?: string[]) {
    this.langs = langs ?? this.meta.defaultLanguages ?? ['eng']
  }

  async init(opts?: { onProgress?: OcrProgressCallback }): Promise<void> {
    if (!this.initPromise) {
      this.initPromise = (async () => {
        opts?.onProgress?.({ phase: 'init', message: 'loading tesseract worker' })
        this.worker = await createWorker(this.langs)
      })()
    }
    return this.initPromise
  }

  private async run(input: OcrInput, opts?: RecognizeOptions): Promise<OcrResult> {
    await this.init({ onProgress: opts?.onProgress })
    if (!this.worker) throw new Error('Tesseract engine failed to initialise')
    opts?.onProgress?.({ phase: 'recognize', message: 'recognising' })
    // Request block output so we get per-line bounding boxes.
    const { data } = await this.worker.recognize(
      input as unknown as TesseractImageLike,
      {},
      { blocks: true },
    )
    return mapPage(data as TesseractPage)
  }

  recognizeImage(input: OcrInput, opts?: RecognizeOptions): Promise<OcrResult> {
    return this.run(input, opts)
  }

  recognizeRegion(input: OcrInput, opts?: RecognizeOptions): Promise<OcrResult> {
    return this.run(input, opts)
  }

  async dispose(): Promise<void> {
    if (this.worker) {
      await this.worker.terminate()
      this.worker = null
      this.initPromise = null
    }
  }
}
