// Drive the spike page headless: viewer + annotorious, NDL page/region OCR, tesseract.
import { chromium } from '@playwright/test'
const url = process.argv[2] || 'http://localhost:5199/'
const b = await chromium.launch()
const p = await b.newPage()
const errs = []
p.on('pageerror', (e) => errs.push('pageerror: ' + e.message))
p.on('console', (m) => { if (m.type() === 'error' && !/Parameter not found/.test(m.text())) errs.push('console: ' + m.text()) })
await p.goto(url)
const logText = () => p.locator('#log').textContent()
const waitFor = async (re, ms) => { const t = Date.now(); while (Date.now() - t < ms) { const s = await logText(); if (re.test(s)) return s; await p.waitForTimeout(500) } return await logText() }
await waitFor(/annotorious ready/, 20000)
// draw a rectangle on the viewer
const box = await p.locator('#osd').boundingBox()
await p.mouse.move(box.x + 300, box.y + 150, { steps: 12 }); await p.mouse.click(box.x + 300, box.y + 150)
await p.mouse.move(box.x + 380, box.y + 260, { steps: 20 }); await p.mouse.click(box.x + 380, box.y + 260)
await p.waitForTimeout(500)
console.log('annotations after draw:', await p.evaluate(() => window.anno.getAnnotations().length))
await p.waitForTimeout(800)
for (const id of ['ndl-region', 'ndl-page', 'tess']) {
  await p.click('#' + id)
  await waitFor(new RegExp((id === 'tess' ? 'tesseract' : 'ndl ' + (id === 'ndl-page' ? 'page' : 'region')) + ' (ok|ERROR)'), 240000)
}
await p.screenshot({ path: process.argv[3] || 'spike-shot.png' })
console.log((await logText()).trim())
console.log('errors:', errs.length ? errs.join('\n') : 'none')
await b.close()
