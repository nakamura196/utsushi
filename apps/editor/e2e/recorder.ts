import type { Page } from '@playwright/test'

// Lightweight demo-recording helpers, inspired by
// /Users/nakamura/git/blog/common/kakeai/recorder.mjs:
//   - a visible virtual cursor (so clicks read clearly on video)
//   - on-screen caption overlay narrating each step
// These are cosmetic only; they don't affect the app under test.

/** Inject a red virtual cursor that follows the mouse, plus a caption bar. */
export async function installOverlay(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const ready = () => {
      if (document.getElementById('e2e-cursor')) return
      const cursor = document.createElement('div')
      cursor.id = 'e2e-cursor'
      Object.assign(cursor.style, {
        position: 'fixed',
        width: '22px',
        height: '22px',
        marginLeft: '-11px',
        marginTop: '-11px',
        borderRadius: '50%',
        background: 'rgba(239,68,68,0.45)',
        border: '2px solid #ef4444',
        boxShadow: '0 0 8px rgba(239,68,68,0.6)',
        pointerEvents: 'none',
        zIndex: '2147483647',
        left: '-100px',
        top: '-100px',
        transition: 'left 0.08s linear, top 0.08s linear',
      } as CSSStyleDeclaration)
      document.body.appendChild(cursor)

      const caption = document.createElement('div')
      caption.id = 'e2e-caption'
      Object.assign(caption.style, {
        position: 'fixed',
        left: '50%',
        bottom: '36px',
        transform: 'translateX(-50%)',
        maxWidth: '80%',
        padding: '10px 18px',
        borderRadius: '10px',
        background: 'rgba(17,24,39,0.86)',
        color: '#fff',
        font: '600 16px/1.5 system-ui, sans-serif',
        textAlign: 'center',
        pointerEvents: 'none',
        zIndex: '2147483647',
        opacity: '0',
        transition: 'opacity 0.25s ease',
      } as CSSStyleDeclaration)
      document.body.appendChild(caption)

      window.addEventListener(
        'mousemove',
        (e) => {
          cursor.style.left = `${e.clientX}px`
          cursor.style.top = `${e.clientY}px`
        },
        true,
      )
    }
    if (document.body) ready()
    else window.addEventListener('DOMContentLoaded', ready)
  })
}

/** Show a caption for the given time, animating the cursor a little so the
 *  recording feels deliberate. */
export async function caption(page: Page, text: string): Promise<void> {
  await page.evaluate((t) => {
    const el = document.getElementById('e2e-caption')
    if (el) {
      el.textContent = t
      el.style.opacity = '1'
    }
  }, text)
}

export async function clearCaption(page: Page): Promise<void> {
  await page.evaluate(() => {
    const el = document.getElementById('e2e-caption')
    if (el) el.style.opacity = '0'
  })
}

/** Move the virtual cursor to an element's centre (visual flourish before a click). */
export async function moveTo(page: Page, selector: string): Promise<void> {
  const box = await page.locator(selector).first().boundingBox()
  if (box) await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 16 })
}

/** Caption a step, pause so it's readable, then optionally clear. */
export async function scene(
  page: Page,
  text: string,
  holdMs = 1600,
): Promise<void> {
  await caption(page, text)
  await page.waitForTimeout(holdMs)
}
