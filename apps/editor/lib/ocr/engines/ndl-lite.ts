// Placeholder for a future "NDL OCR Lite" (modern NDLOCR, non-classical) engine.
//
// As of this writing there is NO browser-runnable npm package for the modern
// NDLOCR pipeline — only the classical 古典籍 model ships as
// `@nakamura196/ndl-koten-ocr-web`. When a web build becomes available, add an
// adapter here that implements `OcrEngine`, then register it in `./index.ts`:
//
//   export const NDL_LITE_META: OcrEngineMeta = {
//     id: 'ndl-lite',
//     labelKey: 'engines.ndlLite',
//     scripts: ['ja'],
//     experimental: true,
//     modelLoad: { kind: 'public-assets', basePath: '/models-ndl-lite/' },
//   }
//   export class NdlLiteOcrEngine implements OcrEngine { /* … */ }
//
// No exports yet — this file documents the extension point only.

export {}
