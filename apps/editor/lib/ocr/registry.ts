// Registry of available OCR engines.
//
// Engines register themselves with metadata + a lazy factory. The factory is
// only invoked the first time an engine is actually used, so heavy runtimes
// (onnxruntime-web, tesseract.js) stay out of the initial bundle until needed.
// Each engine is a memoised singleton because its models are expensive to load.

import type { OcrEngine, OcrEngineMeta } from './types'

type EngineFactory = () => OcrEngine

interface EngineEntry {
  meta: OcrEngineMeta
  create: EngineFactory
}

const entries = new Map<string, EngineEntry>()
const instances = new Map<string, OcrEngine>()

/** Register an engine. Re-registering the same id replaces the entry and drops
 *  any cached instance (useful for hot-reload and tests). */
export function registerEngine(meta: OcrEngineMeta, create: EngineFactory): void {
  entries.set(meta.id, { meta, create })
  instances.delete(meta.id)
}

/** Metadata for every registered engine, in registration order. */
export function listEngines(): OcrEngineMeta[] {
  return [...entries.values()].map((e) => e.meta)
}

export function hasEngine(id: string): boolean {
  return entries.has(id)
}

/** Get the memoised singleton instance for an engine id. Throws if unknown. */
export function getEngine(id: string): OcrEngine {
  const cached = instances.get(id)
  if (cached) return cached
  const entry = entries.get(id)
  if (!entry) throw new Error(`Unknown OCR engine: ${id}`)
  const instance = entry.create()
  instances.set(id, instance)
  return instance
}

/** Test-only: clear all registrations and cached instances. */
export function __clearEnginesForTests(): void {
  entries.clear()
  instances.clear()
}
