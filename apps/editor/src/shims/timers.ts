// Browser stand-in for Node's `timers`, imported by xml2js (it only uses
// setImmediate, and only with `async: true`, which the app does not set).
// Next.js bundled timers-browserify for this; Vite leaves Node builtins out.
export function setImmediate(fn: (...args: unknown[]) => void, ...args: unknown[]) {
  return setTimeout(fn, 0, ...args)
}
export function clearImmediate(id: ReturnType<typeof setTimeout>) {
  clearTimeout(id)
}
const timers = { setImmediate, clearImmediate }
export default timers
