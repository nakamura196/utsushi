'use client'

// React hook that drives client-side OCR for the editor.
//
// It owns engine selection (persisted to localStorage), run status, and
// progress, and exposes two operations:
//   - recognizeZone: crop one zone and OCR it (per-zone "fill the line" flow)
//   - recognizePage: OCR the whole page, with detections scaled back to the
//     declared graphic pixel space (full-page "create zones+lines" flow)
// The hook never mutates the TEI document — callers apply the results.

import { useCallback, useMemo, useRef, useState } from 'react'
import { useTranslations } from 'use-intl'
import type { TEIZone } from '@tei-iiif-editor/shared-types'
import { listEngines, getEngine } from './registry'
import './engines' // side-effect: register built-in engines
import {
  cropZone,
  loadPageImage,
  loadRegionImage,
  regionBoxToDeclared,
  scaleBoxToDeclared,
  resolveTargetSpace,
  fetchIIIFFullSize,
  type CropContext,
} from './crop'
import { OcrError } from './types'
import type {
  OcrEngineMeta,
  OcrProgress,
  OcrResult,
  RecognizeOptions,
} from './types'

const STORAGE_KEY = 'ocr.engineId'

export type OcrStatus = 'idle' | 'initializing' | 'running' | 'error'

export interface UseOcr {
  engines: OcrEngineMeta[]
  engineId: string
  setEngineId: (id: string) => void
  status: OcrStatus
  progress?: OcrProgress
  /** The last failure, already in the user's language. */
  error?: string
  /** Same wording for callers that show the failure themselves (the per-zone
   *  flow puts it in a snackbar). */
  describeError: (e: unknown) => string
  recognizeZone: (
    zone: TEIZone,
    ctx: CropContext,
    opts?: RecognizeOptions,
  ) => Promise<OcrResult>
  /** OCR the whole page, or only `range` (a zone the user drew around the
   *  text) when given. Detections come back in the zone space either way. */
  recognizePage: (
    ctx: CropContext,
    opts?: RecognizeOptions,
    range?: TEIZone | null,
  ) => Promise<OcrResult>
  cancel: () => void
}

function readStoredEngineId(fallback: string): string {
  if (typeof window === 'undefined') return fallback
  try {
    return window.localStorage.getItem(STORAGE_KEY) || fallback
  } catch {
    return fallback
  }
}

export function useOcr(): UseOcr {
  const t = useTranslations('Ocr')
  const engines = useMemo(() => listEngines(), [])
  const defaultId = engines[0]?.id ?? ''
  const [engineId, setEngineIdState] = useState<string>(() =>
    readStoredEngineId(defaultId),
  )
  const [status, setStatus] = useState<OcrStatus>('idle')
  const [progress, setProgress] = useState<OcrProgress | undefined>()
  const [error, setError] = useState<string | undefined>()
  const abortRef = useRef<AbortController | null>(null)

  const setEngineId = useCallback((id: string) => {
    setEngineIdState(id)
    try {
      window.localStorage.setItem(STORAGE_KEY, id)
    } catch {
      /* ignore storage failures */
    }
  }, [])

  /** Engines raise `OcrError` for anything the user can act on (the local OCR
   *  server is not started, say); those carry a message key we translate here.
   *  Anything else is a developer-facing fault and is shown as-is. */
  const describeError = useCallback(
    (e: unknown): string => {
      if (e instanceof OcrError) return t(`errors.${e.key}`, e.values)
      return e instanceof Error ? e.message : String(e)
    },
    [t],
  )

  const cancel = useCallback(() => {
    abortRef.current?.abort()
    abortRef.current = null
    setStatus('idle')
    setProgress(undefined)
  }, [])

  const begin = useCallback((opts?: RecognizeOptions) => {
    const controller = new AbortController()
    abortRef.current = controller
    setError(undefined)
    setStatus('initializing')
    const onProgress = (p: OcrProgress) => {
      if (abortRef.current !== controller) return
      setProgress(p)
      setStatus(p.phase === 'init' ? 'initializing' : 'running')
      opts?.onProgress?.(p)
    }
    return { controller, onProgress }
  }, [])

  const recognizeZone = useCallback(
    async (zone: TEIZone, ctx: CropContext, opts?: RecognizeOptions) => {
      const engine = getEngine(engineId)
      const { controller, onProgress } = begin(opts)
      try {
        const { canvas } = await cropZone(zone, ctx)
        setStatus('running')
        const result = await engine.recognizeRegion(canvas, {
          ...opts,
          signal: controller.signal,
          onProgress,
        })
        setStatus('idle')
        setProgress(undefined)
        return result
      } catch (e) {
        // A cancelled run may settle after the next one has started.
        if (abortRef.current === controller) {
          setStatus('error')
          setError(describeError(e))
        }
        throw e
      }
    },
    [engineId, begin, describeError],
  )

  const recognizePage = useCallback(
    async (ctx: CropContext, opts?: RecognizeOptions, range?: TEIZone | null) => {
      const engine = getEngine(engineId)
      const { controller, onProgress } = begin(opts)
      try {
        if (range) {
          const { input, region } = await loadRegionImage(range, ctx)
          setStatus('running')
          const result = await engine.recognizeImage(input, {
            ...opts,
            range: true,
            signal: controller.signal,
            onProgress,
          })
          const size =
            'naturalWidth' in input
              ? { width: input.naturalWidth || input.width, height: input.naturalHeight || input.height }
              : { width: input.width, height: input.height }
          const detections = result.detections.map((d) => ({
            ...d,
            box: d.box && regionBoxToDeclared(d.box, size, region),
          }))
          setStatus('idle')
          setProgress(undefined)
          return { ...result, detections }
        }
        const img = await loadPageImage(ctx)
        setStatus('running')
        const result = await engine.recognizeImage(img, {
          ...opts,
          signal: controller.signal,
          onProgress,
        })
        const natural = {
          width: img.naturalWidth,
          height: img.naturalHeight,
        }
        // Scale detections into the zone space. When the graphic has no declared
        // size (common for IIIF), fall back to the IIIF info.json full size —
        // NOT the loaded raster, which the server may have downscaled (e.g.
        // capped `full/full` at 8000px), which would shrink detections.
        const iiifFull =
          !ctx.graphicWidth || !ctx.graphicHeight
            ? await fetchIIIFFullSize(ctx.graphicUrl, ctx.imageSources)
            : null
        const declared = resolveTargetSpace(ctx, natural, iiifFull)
        const detections = result.detections.map((d) => ({
          ...d,
          box: d.box && scaleBoxToDeclared(d.box, natural, declared),
        }))
        setStatus('idle')
        setProgress(undefined)
        return { ...result, detections }
      } catch (e) {
        // A cancelled run may settle after the next one has started.
        if (abortRef.current === controller) {
          setStatus('error')
          setError(describeError(e))
        }
        throw e
      }
    },
    [engineId, begin, describeError],
  )

  return {
    engines,
    engineId,
    setEngineId,
    status,
    progress,
    error,
    describeError,
    recognizeZone,
    recognizePage,
    cancel,
  }
}
