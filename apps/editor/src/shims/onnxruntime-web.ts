// Stand-in for `onnxruntime-web`: re-export the global loaded from the CDN.
// The NDL package is imported dynamically after ensureOrt(), so `window.ort`
// exists by the time this module is evaluated.
type Ort = { InferenceSession: unknown; Tensor: unknown; env: unknown }
const ort = (globalThis as unknown as { ort?: Ort }).ort
if (!ort) throw new Error('window.ort is not loaded (call ensureOrt() before importing the OCR package)')
export const InferenceSession = ort.InferenceSession
export const Tensor = ort.Tensor
export const env = ort.env
export default ort
