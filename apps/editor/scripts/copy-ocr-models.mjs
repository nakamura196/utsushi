#!/usr/bin/env node
// Copy the NDL OCR model files from node_modules into public/ (run by predev /
// prebuild). Written in Node instead of `mkdir -p` / `cp` so it also works on
// Windows, where npm scripts run under cmd.exe.

import { cpSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const app = join(dirname(fileURLToPath(import.meta.url)), '..') // apps/editor
const src = join(app, 'node_modules/@nakamura196/ndl-koten-ocr-web/models')

mkdirSync(join(app, 'public/models'), { recursive: true })
mkdirSync(join(app, 'public/config'), { recursive: true })
// Cloudflare Workers の静的アセットは 1 ファイル 25 MiB まで。ONNX モデル
// (36〜38 MiB) は載せられないので、cf:build では ONNX を除いて別の場所から配り、
// NEXT_PUBLIC_OCR_MODEL_BASE でその URL を指定する。
const skipOnnx = process.env.OCR_SKIP_ONNX === '1'
if (skipOnnx && !process.env.NEXT_PUBLIC_OCR_MODEL_BASE) {
  throw new Error('OCR_SKIP_ONNX=1 requires NEXT_PUBLIC_OCR_MODEL_BASE (URL ending with "/")')
}
// 以前の next build / dev で写した ONNX が public/models に残っていると、
// そのまま .open-next/assets に入って配布が「Asset too large」で失敗する。
if (skipOnnx) {
  for (const f of readdirSync(join(app, 'public/models'))) {
    if (f.endsWith('.onnx')) rmSync(join(app, 'public/models', f))
  }
}
cpSync(src, join(app, 'public/models'), {
  recursive: true,
  filter: (f) => !(skipOnnx && f.endsWith('.onnx')),
})
cpSync(join(src, 'NDLmoji.yaml'), join(app, 'public/config/NDLmoji.yaml'))
