// Registers the built-in OCR engines. Importing this module once (the useOcr
// hook does) makes every engine available via the registry. Adding a new engine
// is a new adapter file plus one registerEngine call here — no UI changes.

import { registerEngine } from '../registry'
import { NDL_KOTEN_META, NdlKotenOcrEngine } from './ndl-koten'
import { PADDLE_LOCAL_META, PaddleLocalOcrEngine } from './paddle-local'
import { TESSERACT_META, TesseractEngine } from './tesseract'
import { TONGGU_LOCAL_META, TongguLocalOcrEngine } from './tonggu-local'

let registered = false

/** Idempotently register the built-in engines. */
export function registerBuiltinEngines(): void {
  if (registered) return
  registered = true
  registerEngine(NDL_KOTEN_META, () => new NdlKotenOcrEngine())
  registerEngine(TESSERACT_META, () => new TesseractEngine())
  registerEngine(PADDLE_LOCAL_META, () => new PaddleLocalOcrEngine())
  registerEngine(TONGGU_LOCAL_META, () => new TongguLocalOcrEngine())
}

registerBuiltinEngines()
