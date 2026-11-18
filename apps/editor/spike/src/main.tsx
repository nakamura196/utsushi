import { createRoot } from 'react-dom/client'
import { useEffect, useRef, useState } from 'react'
import '@annotorious/openseadragon/annotorious-openseadragon.css'
import { NdlKotenOcrEngine } from '@/lib/ocr/engines/ndl-koten'
import { TesseractEngine } from '@/lib/ocr/engines/tesseract'

const IMG = '/samples/ocr-sample/images/f1.png'
const log = (m: string) => { console.log('[spike]', m); const el = document.getElementById('log'); if (el) el.textContent += m + '\n' }
;(window as unknown as { spikeLog: string[] }).spikeLog = []

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = rej; i.src = src })
}

function Viewer() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let viewer: { destroy(): void } | null = null
    ;(async () => {
      const OSD = (await import('openseadragon')).default
      const v = OSD({ element: ref.current!, prefixUrl: 'https://cdn.jsdelivr.net/npm/openseadragon@5.0/build/openseadragon/images/', tileSources: { type: 'image', url: IMG }, showNavigator: true })
      viewer = v
      v.addHandler('open', () => v.addOnceHandler('tile-loaded', async () => {
        const { createOSDAnnotator } = await import('@annotorious/openseadragon')
        const anno = createOSDAnnotator(v, { drawingEnabled: true })
        anno.setDrawingTool('rectangle')
        anno.on('createAnnotation', (a: { id: string }) => log('annotation created ' + a.id))
        anno.addAnnotation({ id: 'z1', bodies: [], target: { selector: { type: 'RECTANGLE', geometry: { x: 50, y: 50, w: 200, h: 300, bounds: { minX: 50, minY: 50, maxX: 250, maxY: 350 } } } } } as never)
        ;(window as unknown as { anno: unknown }).anno = anno
        log('annotorious ready, annotations=' + anno.getAnnotations().length)
      }))
    })()
    return () => viewer?.destroy()
  }, [])
  return <div ref={ref} id="osd" style={{ width: 600, height: 500, border: '1px solid #888' }} />
}

function App() {
  const [busy, setBusy] = useState(false)
  async function runNdl(region: boolean) {
    setBusy(true)
    try {
      const t0 = performance.now(); const e = new NdlKotenOcrEngine(); const img = await loadImage(IMG)
      const r = region ? await e.recognizeRegion(img) : await e.recognizeImage(img, { onProgress: (p) => p.message && console.log(p.message) })
      log(`ndl ${region ? 'region' : 'page'} ok in ${Math.round(performance.now() - t0)} ms, lines=${r.detections.length}, text=${r.text.slice(0, 60).replace(/\n/g, ' / ')}`)
    } catch (err) { log('ndl ERROR ' + (err as Error).stack) } finally { setBusy(false) }
  }
  async function runTess() {
    setBusy(true)
    try {
      const t0 = performance.now(); const e = new TesseractEngine(); const img = await loadImage(IMG)
      const r = await e.recognizeImage(img)
      log(`tesseract ok in ${Math.round(performance.now() - t0)} ms, lines=${r.detections.length}, text=${r.text.slice(0, 40).replace(/\n/g, ' / ')}`)
    } catch (err) { log('tesseract ERROR ' + (err as Error).stack) } finally { setBusy(false) }
  }
  return (
    <div style={{ fontFamily: 'sans-serif', padding: 12 }}>
      <button id="ndl-page" disabled={busy} onClick={() => runNdl(false)}>NDL page OCR</button>{' '}
      <button id="ndl-region" disabled={busy} onClick={() => runNdl(true)}>NDL region (PARSeq)</button>{' '}
      <button id="tess" disabled={busy} onClick={runTess}>Tesseract</button>
      <pre id="log" style={{ whiteSpace: 'pre-wrap' }} />
      <Viewer />
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
