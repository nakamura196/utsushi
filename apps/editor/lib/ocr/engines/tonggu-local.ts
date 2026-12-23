// TongGuOCR engine adapter, served by the Local OCR desktop app (0.1.14+) on the
// user's own machine. It shares the app's endpoint with PaddleOCR-VL
// (`paddle-local.ts`) and is always called through `POST /v1/ocr`; the older
// launcher scripts do not have it.
//
// Versions after 0.1.15 can find the lines themselves (mode "lines", a detector made
// for this model) and return text and boxes together. A whole page is read that
// way when the app says the mode is ready. Otherwise the rest of this applies.
//
// The model returns text only, so where the lines are has to come from
// elsewhere. Measured on 酉蓮社 pages against the proofread TEI (2026-12-18;
// two body pages of 20 lines, one 音釋 page full of 割注):
//   - the whole page at once: 20 of 20 lines in the right order, CER 4.5-5.5 %
//   - crops one by one, 音釋 page: CER 52 %, or 6.3 % with a margin around the
//     crop and large glyphs scaled down (`REGION_MAX_PIXELS`)
// So a page is read in one go, and each line then takes the box of the most
// similar line in a positioned reading of the same image (`../align.ts`).
// PaddleOCR-VL placed 67 of 76 lines of the 音釋 page, NDL古典籍OCR 33; on the
// body pages both placed all. Hence PaddleOCR-VL first, NDL when the app does
// not have it or it fails.

import { placeLines } from '../align'
import { isLoop } from '../loop'
import { getEngine } from '../registry'
import { OcrError } from '../types'
import type {
  OcrDetection,
  OcrEngine,
  OcrEngineMeta,
  OcrInput,
  OcrProgressCallback,
  OcrResult,
  RecognizeOptions,
} from '../types'
import {
  DEFAULT_PADDLE_ENDPOINT,
  LOCAL_OCR_APP_URL,
  PAGE_MAX_PIXELS,
  healthSignal,
  normalizeText,
  pageRequest,
  resolveEndpoint,
  throwIfPermissionMissing,
  toJpegDataUrl,
  toPageResult,
} from './paddle-local'

const ENGINE = 'tonggu-ocr'

/** Pixel budgets, margin included. The model misreads glyphs that are too large:
 *  the same 音釋 crops gave CER 6.3 % at 120k pixels, 10.1 % at 250k and 33.1 %
 *  at 500k. A drawn range holds more text; at 500k, 19 of 20 ranges of 2 to 26
 *  lines came out at 10 % or less (250k sent two full pages into a loop). */
const REGION_MAX_PIXELS = 120_000
const RANGE_MAX_PIXELS = 500_000

/** Side length of the second try at positions. Smaller is not safer: of four
 *  pages at two JPEG qualities, all eight images 2200 px wide were read, while
 *  one page ran away at 2000 and 1600 whatever the quality. */
const RETRY_SCALE = 2200 / 2400

export const TONGGU_LOCAL_META: OcrEngineMeta = {
  id: 'tonggu-local',
  labelKey: 'engines.tongguLocal',
  scripts: ['zh', 'ja-classical'],
  experimental: true,
  refinesLayout: true,
  modelLoad: {
    kind: 'local-server',
    endpoint: DEFAULT_PADDLE_ENDPOINT,
    app: LOCAL_OCR_APP_URL,
  },
}

/** The lines of a reply, top of the reading order first. TongGuOCR marks how one
 *  block relates to the next with `<right|down>`, `<left>` and the like. The app
 *  turns the two-part marks into line breaks, but 0.1.14 leaves the one-part
 *  ones in the text. Exported for tests. */
export function toLines(text: unknown): string[] {
  if (typeof text !== 'string') return []
  return text
    .replace(/<[a-z_]+(?:\|[a-z_]+)?>/g, '\n')
    .split('\n')
    .map(normalizeText)
    .filter(Boolean)
}

/** The input with a margin as wide as its short side, in the colour of the
 *  paper (the median pixel). Tight crops of small glosses are misread without. */
function withMargin(input: OcrInput): OcrInput {
  const width = 'naturalWidth' in input ? input.naturalWidth || input.width : input.width
  const height = 'naturalHeight' in input ? input.naturalHeight || input.height : input.height
  if (!width || !height) throw new Error('Cannot OCR an empty image')
  const context = (w: number, h: number) => {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Cannot OCR: 2D canvas is unavailable')
    return { canvas, ctx }
  }

  const sample = context(32, 32)
  sample.ctx.drawImage(input as CanvasImageSource, 0, 0, 32, 32)
  const { data } = sample.ctx.getImageData(0, 0, 32, 32)
  const median = (channel: number) => {
    const values: number[] = []
    for (let i = channel; i < data.length; i += 4) values.push(data[i])
    return values.sort((a, b) => a - b)[values.length >> 1]
  }

  const margin = Math.min(width, height)
  const { canvas, ctx } = context(width + 2 * margin, height + 2 * margin)
  ctx.fillStyle = `rgb(${median(0)}, ${median(1)}, ${median(2)})`
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(input as CanvasImageSource, margin, margin, width, height)
  return canvas
}

/** Pixels the input is sent with at most (it is never enlarged). */
function pixelsOf(input: OcrInput): number {
  const width = 'naturalWidth' in input ? input.naturalWidth || input.width : input.width
  const height = 'naturalHeight' in input ? input.naturalHeight || input.height : input.height
  return Math.min(width * height, PAGE_MAX_PIXELS)
}

function isAbort(e: unknown): boolean {
  return e instanceof Error && e.name === 'AbortError'
}

export class TongguLocalOcrEngine implements OcrEngine {
  readonly meta = TONGGU_LOCAL_META
  /** Whether the app can read with positions right now. Set by `init`. */
  private findsLines = false

  /** Check that the app is open and has the model. `/health` would not do: it
   *  reports on PaddleOCR-VL, which the user may not have downloaded. */
  async init(opts?: { onProgress?: OcrProgressCallback; signal?: AbortSignal }): Promise<void> {
    const endpoint = resolveEndpoint()
    opts?.onProgress?.({ phase: 'init', message: endpoint })
    let res: Response
    try {
      res = await fetch(`${endpoint}/v1/engines`, { signal: healthSignal(opts?.signal) })
    } catch (e) {
      if (isAbort(e)) throw e
      await throwIfPermissionMissing(endpoint)
      // A page that is not on the app's allowed list ends up here too: the
      // refusal carries no CORS header, so the browser hides it.
      throw new OcrError('tongguUnreachable', `Local OCR is not reachable at ${endpoint}.`, {
        endpoint,
        origin: window.location.origin,
      })
    }
    const payload = res.ok ? await res.json().catch(() => null) : null
    const engines: { id?: unknown; ready?: unknown; modes_ready?: unknown }[] = Array.isArray(payload?.engines)
      ? payload.engines
      : []
    const engine = engines.find((e) => e.id === ENGINE)
    if (!engine) {
      throw new OcrError('tongguNeedsApp', `${endpoint} does not offer TongGuOCR.`, { endpoint })
    }
    if (!engine.ready) {
      throw new OcrError('tongguNotFetched', 'TongGuOCR has not been downloaded in Local OCR yet.')
    }
    this.findsLines = Array.isArray(engine.modes_ready) && engine.modes_ready.includes('lines')
  }

  async recognizeRegion(input: OcrInput, opts?: RecognizeOptions): Promise<OcrResult> {
    await this.init({ onProgress: opts?.onProgress, signal: opts?.signal })
    opts?.onProgress?.({ phase: 'recognize', message: 'recognizing' })
    const payload = await this.read(withMargin(input), REGION_MAX_PIXELS, opts?.signal)
    return { text: toLines(payload?.text).join(''), detections: [], raw: payload }
  }

  async recognizeImage(input: OcrInput, opts?: RecognizeOptions): Promise<OcrResult> {
    await this.init({ onProgress: opts?.onProgress, signal: opts?.signal })
    opts?.onProgress?.({ phase: 'recognize', message: 'recognizing' })
    // Only pages were measured this way, so a drawn range keeps the older one.
    if (this.findsLines && !opts?.range) {
      const reply = await this.read(input, PAGE_MAX_PIXELS, opts?.signal, 'lines')
      const { text, detections, raw } = toPageResult(input, reply)
      return { text, detections, raw }
    }
    // A range can be as small as one gloss, so it gets the margin as well.
    const payload = opts?.range
      ? await this.read(withMargin(input), RANGE_MAX_PIXELS, opts?.signal)
      : await this.read(input, PAGE_MAX_PIXELS, opts?.signal)
    const lines = toLines(payload?.text)
    if (!lines.length) return { text: '', detections: [], raw: payload }
    const placed = placeLines(lines, await this.positions(input, opts))
    // Without a Chinese character it is the ruler or a stain, not a skipped line.
    const missed = placed.unused.map((d) => d.text).filter((text) => /\p{Script=Han}/u.test(text))
    return {
      text: lines.join('\n'),
      detections: placed.lines,
      ...(missed.length ? { missed } : {}),
      raw: payload,
    }
  }

  private async read(
    input: OcrInput,
    maxPixels: number,
    signal?: AbortSignal,
    mode?: 'lines',
  ): Promise<{ text?: unknown } | null> {
    const res = await fetch(`${resolveEndpoint()}/v1/ocr`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        engine: ENGINE,
        image: toJpegDataUrl(input, maxPixels),
        ...(mode ? { mode } : {}),
      }),
    })
    if (!res.ok) {
      throw new OcrError('tongguHttp', `TongGuOCR returned ${res.status} ${res.statusText}`, {
        status: res.status,
        statusText: res.statusText || '',
      })
    }
    return res.json()
  }

  /** A reading of the same image that has positions. Failing to get one is not
   *  an error: the text is still good, its lines just come without a region. */
  private async positions(input: OcrInput, opts?: RecognizeOptions): Promise<OcrDetection[]> {
    // Whether PaddleOCR-VL runs away (422) on a page hangs on tiny differences in
    // the JPEG, so a page that fails is read once more, a little smaller. It can also
    // run away and still answer 200 (039-03 p. 36: 三 up to the limit).
    for (const scale of [1, RETRY_SCALE]) {
      try {
        // Without `mode` the app skips its second, position-less reading, which
        // is only there to check the text we are not going to use.
        const body = pageRequest(input, opts?.range === true, pixelsOf(input) * scale ** 2)
        delete body.mode
        const res = await fetch(`${resolveEndpoint()}/v1/ocr`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: opts?.signal,
          body: JSON.stringify(body),
        })
        if (res.ok) {
          const { detections } = toPageResult(input, await res.json())
          if (detections.some((d) => isLoop(d.text))) continue
          if (detections.some((d) => d.box)) return detections
        } else if (res.status !== 422) break
      } catch (e) {
        if (isAbort(e)) throw e
        break
      }
    }
    try {
      return (await getEngine('ndl-koten').recognizeImage(input, opts)).detections
    } catch (e) {
      if (isAbort(e)) throw e
      console.warn('TongGuOCR: no positions for this page', e)
      return []
    }
  }
}
