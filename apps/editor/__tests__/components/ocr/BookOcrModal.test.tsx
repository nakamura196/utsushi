import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { BookOcrModal } from '@/components/ocr/BookOcrModal'
import type { UseOcr } from '@/lib/ocr/useOcr'
import type { TEIPage } from '@tei-iiif-editor/shared-types'

const page = (n: number, type = 'line'): TEIPage => ({
  id: `p${n}`, n: String(n), ulx: 0, uly: 0, lrx: 9, lry: 9, zones: [],
  graphic: { url: `${n}.png` },
  lines: [{ id: `l${n}`, corresp: '', n: '', type, text: '文' }],
})
const reading = { text: '字', detections: [{ box: [0, 0, 1, 1] as [number, number, number, number], text: '字' }] }

function setup(recognizePage: UseOcr['recognizePage'], pages: TEIPage[], statusPages = new Set<number>()) {
  const ocr = {
    engines: [{ id: 'e', labelKey: 'engines.ndlKoten', scripts: [], modelLoad: { kind: 'none' } }],
    engineId: 'e', setEngineId: vi.fn(), status: 'idle', describeError: (e: unknown) => String(e),
    recognizeZone: vi.fn(), recognizePage, cancel: vi.fn(),
  } as unknown as UseOcr
  const onApply = vi.fn()
  render(
    <BookOcrModal open onClose={() => {}} ocr={ocr} pages={pages} statusPages={statusPages}
      cropContextOf={(p) => ({ graphicUrl: p.graphic!.url, imageSources: new Map() })} onApply={onApply} />,
  )
  return { onApply }
}
const run = () => fireEvent.click(screen.getByTestId('book-ocr-run'))
const applyButton = () => screen.getByTestId('book-ocr-apply')

describe('BookOcrModal', () => {
  it('skips pages with a status or typed lines, and applies only on request', async () => {
    const recognize = vi.fn(async () => reading)
    const { onApply } = setup(recognize, [page(1), page(2, 'onshaku'), page(3), page(4)], new Set([2]))
    run()
    await waitFor(() => expect(applyButton()).toBeEnabled())
    expect(recognize.mock.calls.map((c) => (c as unknown as [{ graphicUrl: string }])[0].graphicUrl)).toEqual(['1.png', '4.png'])
    expect(onApply).not.toHaveBeenCalled()
    fireEvent.click(applyButton())
    expect(onApply.mock.calls[0][0].map((r: { pageIndex: number }) => r.pageIndex)).toEqual([0, 3])
  })

  it('stops after three failures in a row and keeps what was read', async () => {
    let n = 0
    const recognize = vi.fn(async () => {
      if (n++ === 0) return reading
      throw new Error('gone')
    })
    setup(recognize, [1, 2, 3, 4, 5, 6].map((i) => page(i)))
    run()
    await screen.findByText('stopped')
    expect(recognize).toHaveBeenCalledTimes(4)
    await waitFor(() => expect(applyButton()).toBeEnabled())
  })

  it('stops on request, dropping only the page being read', async () => {
    let fail: (e: Error) => void = () => {}
    const recognize = vi.fn()
      .mockResolvedValueOnce(reading)
      .mockImplementationOnce(() => new Promise((_, reject) => { fail = reject }))
    const { onApply } = setup(recognize, [page(1), page(2), page(3)])
    run()
    await waitFor(() => expect(recognize).toHaveBeenCalledTimes(2))
    fireEvent.click(screen.getByText('stop'))
    fail(new Error('aborted'))
    await waitFor(() => expect(applyButton()).toBeEnabled())
    expect(recognize).toHaveBeenCalledTimes(2)
    recognize.mockResolvedValue(reading)
    fireEvent.click(screen.getByText('resume'))
    await waitFor(() => expect(recognize).toHaveBeenCalledTimes(4)) // pages 2 and 3, not 1 again
    await waitFor(() => expect(applyButton()).toBeEnabled())
    fireEvent.click(applyButton())
    expect(onApply.mock.calls[0][0].map((r: { pageIndex: number }) => r.pageIndex)).toEqual([0, 1, 2])
  })

  it('leaves out a page that would lose a long line until it is ticked', async () => {
    const long = page(2)
    long.lines[0].text = '時魔恐怖而大驚怪自念言'
    const { onApply } = setup(vi.fn(async () => reading), [page(1), long])
    run()
    await screen.findByTestId('book-ocr-left-out')
    const tick = screen.getByRole('checkbox', { name: 'include' })
    expect(tick).not.toBeChecked()
    fireEvent.click(tick)
    expect(tick).toBeChecked()
    expect(screen.queryByTestId('book-ocr-left-out')).toBeNull()
    fireEvent.click(tick)
    await waitFor(() => expect(applyButton()).toBeEnabled())
    fireEvent.click(applyButton())
    expect(onApply.mock.calls[0][0].map((r: { pageIndex: number }) => r.pageIndex)).toEqual([0])
  })
})
