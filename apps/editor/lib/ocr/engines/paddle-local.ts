// PaddleOCR-VL engine adapter, talking to a llama.cpp server on the user's own
// machine (http://127.0.0.1:8080 by default).
//
// Unlike the other engines this one does not run in the browser: the model is a
// ~0.9B vision-language model that needs a GPU. The proofreader serves it from
// the Local OCR desktop app (Settings → "Let other tools use this", which
// already allows this editor's origin), or with the older launcher in the
// project's data repository (scripts/paddle/local/). Both run llama-server on the
// same port, and this adapter POSTs one cropped line to its OpenAI-compatible endpoint. Nothing
// leaves the machine. llama-server allows all origins by default, so no proxy
// or server-side change is involved.
//
// Verified from the deployed https site on Chrome 153 (2026-09-20): mixed
// content is not an issue (127.0.0.1 counts as trustworthy) and llama-server
// needs no Access-Control-Allow-Private-Network header. What it does need is
// the user answering Chrome's Local Network Access prompt once — see init().
//
// Measured on the 卯連歌 ground truth (352 lines): CER 2.34% vs 4.18% for
// NDL古典籍OCR, at ~0.43 s per line on an Apple M4 Max.
//
// Full-page OCR goes through the Local OCR app's own endpoint, `POST /v1/ocr`,
// not llama-server: the app asks the model with "Spotting:", which returns each
// line with its four corners. llama-server's chat endpoint strips those
// location tokens, which is why this file used to say the model gives no boxes.
// The older launcher (scripts/paddle/local/) has no `/v1/ocr`, so full-page OCR
// needs the app; per-zone OCR works with either.
//
// Since Local OCR 0.1.6 the call says `mode: "lines"`: the app sorts the lines
// into vertical reading order (Spotting lists 割注 left-first), also reads the
// image without positions, and reports what it found in `check` — lines it
// could not place (kept, with `box: null`), and signs the reading broke down.
// A range is sent with `region` covering the whole image so the app pads a
// long thin range before reading (thin crops shrink the y coordinates and leave
// the left column unplaced). 0.1.5 ignores both fields and answers as before.

import { OcrError } from '../types'
import type {
  OcrCheck,
  OcrDetection,
  OcrEngine,
  OcrEngineMeta,
  OcrInput,
  OcrProgressCallback,
  OcrResult,
  RecognizeOptions,
} from '../types'

export const PADDLE_LOCAL_ENDPOINT_KEY = 'ocr.paddleLocal.endpoint'
export const DEFAULT_PADDLE_ENDPOINT = 'http://127.0.0.1:8080'

/** The desktop app that serves PaddleOCR-VL to this editor — the recommended
 *  way. Its settings screen opens the endpoint with this editor's origin
 *  already on the allowed list (local-ocr `core/bridge.py` DEFAULT_ORIGINS). */
export const LOCAL_OCR_APP_URL = 'https://lo.ldas.jp/'

/** The older way: the launcher the proofreader downloads to start that server. Published from
 *  `public/`, so it is served from the same origin as the editor and needs no
 *  GitHub account — the launchers also live in a
 *  private data repository. Rebuild this zip from `scripts/paddle/local/` when those change. */
export const PADDLE_LAUNCHER_PATH = '/downloads/paddle-ocr-launcher.zip'

/** Pixel budget per line, matching the reference implementation used to measure
 *  accuracy (320 vision tokens of 28x28). Larger crops are downscaled. */
const MAX_PIXELS = 320 * 28 * 28
const PROMPT = 'OCR:'

/** How long to wait for the local server to answer `/health`.
 *
 *  This is not about a slow machine — the server answers in tens of
 *  milliseconds once it is up. It is about Chrome's Local Network Access
 *  permission: while the "allow this site to reach other apps on your device"
 *  prompt is on screen, the request stays PENDING, and without a deadline the
 *  OCR button spins forever with nothing on screen to explain it. */
const HEALTH_TIMEOUT_MS = 8000

/** The user's own cancellation, with our deadline folded in. Older engines and
 *  the jsdom test environment may lack either static, so both are optional. */
export function healthSignal(userSignal?: AbortSignal): AbortSignal | undefined {
  if (typeof AbortSignal === 'undefined' || typeof AbortSignal.timeout !== 'function') {
    return userSignal
  }
  const deadline = AbortSignal.timeout(HEALTH_TIMEOUT_MS)
  if (!userSignal) return deadline
  return typeof AbortSignal.any === 'function'
    ? AbortSignal.any([userSignal, deadline])
    : userSignal
}

/** Chrome gates requests from a public https page to 127.0.0.1 behind the
 *  Local Network Access permission, so "no answer" can mean the request never
 *  left the browser. Asking the permission layer tells the two apart.
 *  `undefined` where the browser does not implement it (Safari, Firefox), in
 *  which case a failure really is the server being down. */
async function localNetworkPermission(): Promise<PermissionState | undefined> {
  try {
    const status = await navigator.permissions.query({
      name: 'local-network-access' as PermissionName,
    })
    return status.state
  } catch {
    return undefined
  }
}

/** Throw the error that fits when the browser, not the app, is what kept a
 *  request to `endpoint` from being answered. Returns when it was not. */
export async function throwIfPermissionMissing(endpoint: string): Promise<void> {
  const permission = await localNetworkPermission()
  if (permission === 'denied') {
    throw new OcrError(
      'paddlePermissionBlocked',
      `The browser is blocking this page from reaching ${endpoint} ` +
        '(Local Network Access is set to Block).',
      { endpoint },
    )
  }
  if (permission === 'prompt') {
    throw new OcrError(
      'paddlePermissionPrompt',
      `The browser is asking whether this page may reach ${endpoint}. ` +
        'Answer Allow and try again.',
      { endpoint },
    )
  }
}

export const PADDLE_LOCAL_META: OcrEngineMeta = {
  id: 'paddle-local',
  labelKey: 'engines.paddleLocal',
  scripts: ['ja-classical', 'zh'],
  experimental: true,
  modelLoad: {
    kind: 'local-server',
    endpoint: DEFAULT_PADDLE_ENDPOINT,
    app: LOCAL_OCR_APP_URL,
    launcher: PADDLE_LAUNCHER_PATH,
  },
}

/** The endpoint to talk to. Overridable per browser via localStorage so the
 *  port can be changed without a rebuild. */
export function resolveEndpoint(): string {
  if (typeof window === 'undefined') return DEFAULT_PADDLE_ENDPOINT
  try {
    const stored = window.localStorage.getItem(PADDLE_LOCAL_ENDPOINT_KEY)
    return (stored || DEFAULT_PADDLE_ENDPOINT).replace(/\/+$/, '')
  } catch {
    return DEFAULT_PADDLE_ENDPOINT
  }
}

/** Pixel budget for a whole page sent to `/v1/ocr`. The app downsamples again
 *  for the model; this only keeps the request small. */
export const PAGE_MAX_PIXELS = 2400 * 2400

/** Draw the input into a canvas, shrinking it to `maxPixels`, and return a JPEG
 *  data URL. Exported for tests. */
/** The size `toJpegDataUrl` shrinks the input to. */
function shrunkSize(input: OcrInput, maxPixels: number): { width: number; height: number } {
  const w = 'naturalWidth' in input ? input.naturalWidth || input.width : input.width
  const h = 'naturalHeight' in input ? input.naturalHeight || input.height : input.height
  if (!w || !h) throw new Error('Cannot OCR an empty image')
  const ratio = w * h > maxPixels ? Math.sqrt(maxPixels / (w * h)) : 1
  return { width: Math.max(1, Math.round(w * ratio)), height: Math.max(1, Math.round(h * ratio)) }
}

export function toJpegDataUrl(input: OcrInput, maxPixels = MAX_PIXELS): string {
  const { width, height } = shrunkSize(input, maxPixels)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Cannot OCR: 2D canvas is unavailable')
  ctx.drawImage(input as CanvasImageSource, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.92)
}

/** Strip the whitespace the model sometimes inserts between glyphs. */
export function normalizeText(raw: unknown): string {
  return typeof raw === 'string' ? raw.split(/\s+/).join('') : ''
}

export class PaddleLocalOcrEngine implements OcrEngine {
  readonly meta = PADDLE_LOCAL_META

  /** Check that the local server is up, so the user gets a useful message
   *  instead of a network error in the middle of a recognition.
   *
   *  Three failures look alike from here and need different wording:
   *  - llama-server answers `/health` with 503 "Loading model" while it reads
   *    the weights (a few seconds after the launcher starts). That is "still
   *    starting", not "not started".
   *  - Chrome holds the request while its Local Network Access prompt is
   *    unanswered, and drops it if the user chose Block. The launcher is
   *    running in both cases; telling the user to start it would be wrong.
   *  - Nothing is listening — the launcher really was not started. */
  async init(opts?: { onProgress?: OcrProgressCallback; signal?: AbortSignal }): Promise<void> {
    const endpoint = resolveEndpoint()
    opts?.onProgress?.({ phase: 'init', message: endpoint })
    let state: 'ready' | 'loading' | 'unanswered' = 'unanswered'
    try {
      const res = await fetch(`${endpoint}/health`, { signal: healthSignal(opts?.signal) })
      state = res.ok ? 'ready' : res.status === 503 ? 'loading' : 'unanswered'
    } catch (e) {
      // Our own deadline arrives as TimeoutError; the user's cancel as
      // AbortError, which is theirs to handle, not ours to explain away.
      if (e instanceof Error && e.name === 'AbortError') throw e
    }
    if (state === 'ready') return
    if (state === 'loading') {
      throw new OcrError(
        'paddleLoading',
        `PaddleOCR-VL at ${endpoint} is still loading its model.`,
        { endpoint },
      )
    }

    await throwIfPermissionMissing(endpoint)
    throw new OcrError(
      'paddleUnreachable',
      `PaddleOCR-VL is not reachable at ${endpoint}. ` +
        'Start it by double-clicking start-ocr-mac.command / start-ocr-windows.bat.',
      { endpoint },
    )
  }

  async recognizeRegion(input: OcrInput, opts?: RecognizeOptions): Promise<OcrResult> {
    await this.init({ onProgress: opts?.onProgress, signal: opts?.signal })
    const endpoint = resolveEndpoint()
    opts?.onProgress?.({ phase: 'recognize', message: 'recognizing' })

    const res = await fetch(`${endpoint}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: opts?.signal,
      body: JSON.stringify({
        model: 'paddleocr-vl',
        temperature: 0,
        max_tokens: 96,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'image_url', image_url: { url: toJpegDataUrl(input) } },
              { type: 'text', text: PROMPT },
            ],
          },
        ],
      }),
    })
    if (!res.ok) {
      throw new OcrError(
        'paddleHttp',
        `PaddleOCR-VL returned ${res.status} ${res.statusText}`,
        { status: res.status, statusText: res.statusText || '' },
      )
    }
    const payload = await res.json()
    return {
      text: normalizeText(payload?.choices?.[0]?.message?.content),
      detections: [],
      raw: payload,
    }
  }

  /** Read a whole page into lines with boxes, via the Local OCR app. */
  async recognizeImage(input: OcrInput, opts?: RecognizeOptions): Promise<OcrResult> {
    await this.init({ onProgress: opts?.onProgress, signal: opts?.signal })
    const endpoint = resolveEndpoint()
    opts?.onProgress?.({ phase: 'recognize', message: 'recognizing' })

    const res = await fetch(`${endpoint}/v1/ocr`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: opts?.signal,
      body: JSON.stringify(pageRequest(input, opts?.range === true)),
    })
    const payload = await res.json().catch(() => null)
    if (!res.ok) {
      const error = payload?.error
      // The older launcher is llama-server itself, which has no such route.
      if (res.status === 404 && error !== 'unknown_engine') {
        throw new OcrError(
          'paddleFullPageNeedsApp',
          `${endpoint} has no /v1/ocr. Full-page OCR with PaddleOCR-VL needs a recent ` +
            'Local OCR app.',
          { endpoint },
        )
      }
      // The app stops the model once it keeps emitting lines without a
      // position — a ruler or a patterned margin read as text. Reading a
      // smaller range that leaves those out is what gets the page through.
      if (res.status === 422 && error === 'runaway') {
        throw new OcrError(
          'paddleRunaway',
          'PaddleOCR-VL lost its place on this image and was stopped. ' +
            'Draw a region around the text and read only that range.',
        )
      }
      if (error === 'not_fetched') {
        throw new OcrError(
          'paddleNotFetched',
          'PaddleOCR-VL has not been downloaded in the Local OCR app yet.',
        )
      }
      throw new OcrError(
        'paddleHttp',
        `PaddleOCR-VL returned ${res.status} ${res.statusText}`,
        { status: res.status, statusText: res.statusText || '' },
      )
    }
    return toPageResult(input, payload)
  }
}

/** The `/v1/ocr` body. The image is shrunk to `maxPixels`, so a range's
 *  `region` is given in the pixels of that JPEG, i.e. the whole of it.
 *  `lines: true` is what 0.1.5 reads; 0.1.6 reads `mode` instead. Exported for
 *  tests. */
export function pageRequest(
  input: OcrInput,
  range: boolean,
  maxPixels = PAGE_MAX_PIXELS,
): Record<string, unknown> {
  const image = toJpegDataUrl(input, maxPixels)
  const body: Record<string, unknown> = { engine: 'paddle-vl', image, lines: true, mode: 'lines' }
  if (range) {
    const { width, height } = shrunkSize(input, maxPixels)
    body.region = { x: 0, y: 0, w: width, h: height }
  }
  return body
}

interface LocalOcrLine {
  text?: unknown
  box?: { x: number; y: number; w: number; h: number } | null
}

interface LocalOcrCheck {
  placed?: number
  unplaced?: number
  plain_lines?: number
  plain_chars?: number
  problems?: unknown
}

/** Turn a `/v1/ocr` reply into detections in the INPUT's pixel space. The app
 *  reports boxes in the pixels of the JPEG we sent, which may have been
 *  shrunk; its `width`/`height` tell us by how much. Lines keep the app's
 *  order — 0.1.6 has already sorted them into vertical reading order. A line
 *  without a position is kept with `box: null` rather than dropped, so the
 *  proofreader sees everything that was read. Exported for tests. */
export function toPageResult(input: OcrInput, payload: unknown): OcrResult {
  const p = (payload ?? {}) as {
    width?: number
    height?: number
    lines?: LocalOcrLine[]
    check?: LocalOcrCheck
  }
  const w = 'naturalWidth' in input ? input.naturalWidth || input.width : input.width
  const h = 'naturalHeight' in input ? input.naturalHeight || input.height : input.height
  const sx = p.width ? w / p.width : 1
  const sy = p.height ? h / p.height : 1
  const detections: OcrDetection[] = []
  for (const line of Array.isArray(p.lines) ? p.lines : []) {
    const text = normalizeText(line?.text)
    if (!text) continue
    const b = line?.box
    detections.push({ box: b ? [b.x * sx, b.y * sy, b.w * sx, b.h * sy] : null, text })
  }
  const c = p.check
  const check: OcrCheck | undefined = c
    ? {
        placed: Number(c.placed) || 0,
        unplaced: Number(c.unplaced) || 0,
        plainLines: Number(c.plain_lines) || 0,
        plainChars: Number(c.plain_chars) || 0,
        problems: Array.isArray(c.problems) ? c.problems.map(String) : [],
      }
    : undefined
  return {
    text: detections.map((d) => d.text).join('\n'),
    detections,
    ...(check ? { check } : {}),
    raw: payload,
  }
}
