import { useState } from 'react'
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { BookOcrPanel, type PageReading } from '@/components/ocr/BookOcrPanel'
import type { UseOcr } from '@/lib/ocr/useOcr'
import type { TEIPage } from '@tei-iiif-editor/shared-types'

const page = (n: number, type = 'line', text = '文'): TEIPage => ({
  id: `p${n}`, n: String(n), ulx: 0, uly: 0, lrx: 9, lry: 9, zones: [],
  graphic: { url: `${n}.png` },
  lines: [{ id: `l${n}`, corresp: `#z${n}`, n: '', type, text }],
})
const LONG = '時魔恐怖而大驚怪自念言'
const reading = { text: '字', detections: [{ box: [0, 0, 1, 1] as [number, number, number, number], text: '字' }] }
const edit = (p: TEIPage): TEIPage => ({ ...p, lines: [...p.lines] })

function setup(
  recognizePage: UseOcr['recognizePage'],
  initial: TEIPage[],
  statusPages = new Set<number>(),
  recognizeZones: UseOcr['recognizeZones'] = vi.fn(async () => reading),
) {
  const ocr = {
    engines: [{ id: 'e', labelKey: 'engines.ndlKoten', scripts: [], modelLoad: { kind: 'none' } }],
    engineId: 'e', setEngineId: vi.fn(), status: 'idle', describeError: (e: unknown) => String(e),
    recognizeZone: vi.fn(), recognizePage, recognizeZones, cancel: vi.fn(),
  } as unknown as UseOcr
  const onApply = vi.fn()
  const onHighlight = vi.fn()
  const onProgress = vi.fn()
  const doc: { pages: TEIPage[]; set: (p: TEIPage[]) => void } = { pages: initial, set: () => {} }
  function Host() {
    const [pages, setPages] = useState(initial)
    const [current, setCurrent] = useState(0)
    doc.pages = pages
    doc.set = setPages
    return (
      <BookOcrPanel ocr={ocr} bookKey="book" pages={pages} statusPages={statusPages} currentPageIndex={current} onPageChange={setCurrent}
        cropContextOf={(p) => ({ graphicUrl: p.graphic!.url, imageSources: new Map() })}
        onApply={(readings: PageReading[]) => {
          onApply(readings.map((r) => r.pageIndex), readings.map((r) => r.picked))
          setPages(pages.map((p, i) => (readings.some((r) => r.pageIndex === i) ? edit(p) : p)))
        }}
        onHighlight={onHighlight} onProgress={onProgress} onHasReadings={() => {}} onLineHover={() => {}} />
    )
  }
  const view = render(<Host />)
  return { ...view, ocr, onApply, onHighlight, onProgress, doc }
}
const run = () => fireEvent.click(screen.getByTestId('book-ocr-run'))
const applyButton = () => screen.getByTestId('book-ocr-apply')
// Pages left to read, or the question before reading all of them again.
const ready = () => waitFor(() => expect(screen.getByTestId(/^book-ocr-(run|reread)$/)).toBeEnabled())
const tick = (n: number) => within(screen.getByTestId(`book-ocr-page-${n}`)).getByRole('checkbox')

beforeEach(() => localStorage.clear())

describe('BookOcrPanel', () => {
  it('goes on after the page was closed half-way', async () => {
    const first = setup(
      vi.fn().mockResolvedValueOnce(reading).mockImplementation(() => new Promise(() => {})),
      [page(1), page(2), page(3)],
    )
    run()
    await waitFor(() => expect(screen.getAllByTestId(/^book-ocr-page-/)).toHaveLength(1))
    first.unmount() // the tab is gone

    const recognize = vi.fn(async () => reading)
    const { onApply } = setup(recognize, [page(1), page(2), page(3)])
    expect(screen.getByTestId('book-ocr-restored')).toBeInTheDocument()
    fireEvent.click(screen.getByText('resume'))
    await waitFor(() => expect(recognize).toHaveBeenCalledTimes(2)) // pages 2 and 3
    await ready()
    fireEvent.click(applyButton())
    expect(onApply).toHaveBeenCalledWith([0, 1, 2], expect.anything())
  })

  it('does not bring back the reading of a page that has changed since', async () => {
    const first = setup(vi.fn(async () => reading), [page(1), page(2)])
    run()
    await ready()
    first.unmount()
    setup(vi.fn(), [page(1), page(2, 'line', '別')])
    expect(screen.getByTestId('book-ocr-page-1')).toBeInTheDocument()
    expect(screen.queryByTestId('book-ocr-page-2')).toBeNull()
  })

  it('reads every page, but leaves those someone has worked on out of the replacement', async () => {
    const recognize = vi.fn(async () => reading)
    const { onApply } = setup(recognize, [page(1), page(2, 'onshaku'), page(3), page(4)], new Set([2]))
    run()
    await ready()
    expect(recognize.mock.calls.map((c) => (c as unknown as [{ graphicUrl: string }])[0].graphicUrl)).toEqual(['1.png', '2.png', '3.png', '4.png'])
    expect([1, 2, 3, 4].map((n) => (tick(n) as HTMLInputElement).checked)).toEqual([true, false, false, true])
    expect(within(screen.getByTestId('book-ocr-page-2')).getByText('notes.worked')).toBeInTheDocument()
    expect(onApply).not.toHaveBeenCalled()
    fireEvent.click(applyButton())
    expect(onApply).toHaveBeenCalledWith([0, 3], expect.anything())
  })

  it('replaces the worked-on pages too when asked, but not one that would lose text', async () => {
    const { onApply } = setup(vi.fn(async () => reading), [page(1), page(2, 'onshaku'), page(3, 'onshaku', LONG), page(4)], new Set([3]))
    run()
    await ready()
    expect(screen.getByTestId('book-ocr-worked')).toBeInTheDocument()
    fireEvent.click(screen.getByText('includeAllWorked'))
    expect(screen.queryByTestId('book-ocr-worked')).toBeNull()
    expect(tick(3)).not.toBeChecked()
    fireEvent.click(applyButton())
    expect(onApply).toHaveBeenCalledWith([0, 1, 3], expect.anything())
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

  it('stops on request, and goes on with the pages not read', async () => {
    let fail: (e: Error) => void = () => {}
    const recognize = vi.fn()
      .mockResolvedValueOnce(reading)
      .mockImplementationOnce(() => new Promise((_, reject) => { fail = reject }))
    const { onApply } = setup(recognize, [page(1), page(2), page(3)])
    run()
    await waitFor(() => expect(recognize).toHaveBeenCalledTimes(2))
    fireEvent.click(screen.getByText('stop'))
    fail(new Error('aborted'))
    await ready()
    recognize.mockResolvedValue(reading)
    fireEvent.click(screen.getByText('resume'))
    await waitFor(() => expect(recognize).toHaveBeenCalledTimes(4)) // pages 2 and 3, not 1 again
    await ready()
    fireEvent.click(applyButton())
    expect(onApply).toHaveBeenCalledWith([0, 1, 2], expect.anything())
  })

  it('asks before reading everything again, and keeps the readings until new ones come', async () => {
    const recognize = vi.fn(async () => reading)
    const { onApply } = setup(recognize, [page(1), page(2), page(3)])
    run()
    await ready()
    fireEvent.click(tick(2)) // the user's own choice

    fireEvent.click(screen.getByTestId('book-ocr-reread'))
    expect(recognize).toHaveBeenCalledTimes(3) // only asked
    fireEvent.click(screen.getByText('no'))
    expect(screen.queryByTestId('book-ocr-reread-confirm')).toBeNull()

    let fail: (e: Error) => void = () => {}
    recognize.mockResolvedValueOnce(reading).mockImplementationOnce(() => new Promise((_, reject) => { fail = reject }))
    fireEvent.click(screen.getByTestId('book-ocr-reread'))
    fireEvent.click(screen.getByTestId('book-ocr-reread-confirm'))
    await waitFor(() => expect(recognize).toHaveBeenCalledTimes(5))
    expect(screen.getAllByTestId(/^book-ocr-page-/)).toHaveLength(3)
    fireEvent.click(screen.getByText('stop'))
    fail(new Error('aborted'))
    await ready()
    expect(tick(2)).not.toBeChecked()
    fireEvent.click(applyButton())
    expect(onApply).toHaveBeenCalledWith([0, 2], expect.anything())
  })

  it('keeps an earlier reading when reading the page again fails', async () => {
    const recognize = vi.fn(async () => reading)
    setup(recognize, [page(1), page(2)])
    run()
    await ready()
    recognize.mockRejectedValue(new Error('gone'))
    fireEvent.click(screen.getByTestId('book-ocr-reread'))
    fireEvent.click(screen.getByTestId('book-ocr-reread-confirm'))
    await waitFor(() => expect(recognize).toHaveBeenCalledTimes(4))
    await ready()
    expect(tick(1)).toBeChecked()
    expect(tick(2)).toBeChecked()
  })

  it('clears the readings only after asking', async () => {
    setup(vi.fn(async () => reading), [page(1), page(2)])
    run()
    await ready()
    fireEvent.click(screen.getByTestId('book-ocr-clear'))
    expect(screen.getAllByTestId(/^book-ocr-page-/)).toHaveLength(2)
    fireEvent.click(screen.getByTestId('book-ocr-clear-confirm'))
    expect(screen.queryAllByTestId(/^book-ocr-page-/)).toHaveLength(0)
  })

  it('shows what a page would lose, and leaves it out until it is ticked', async () => {
    const { onApply, onHighlight } = setup(vi.fn(async () => reading), [page(1), page(2, 'line', LONG)])
    run()
    await screen.findByTestId('book-ocr-left-out')
    await ready()
    expect(tick(2)).not.toBeChecked()
    fireEvent.click(within(screen.getByTestId('book-ocr-page-2')).getByRole('button'))
    const compare = within(screen.getByTestId('book-ocr-page-2')).getByTestId('book-ocr-compare')
    expect(compare).toHaveTextContent(LONG)
    expect(onHighlight).toHaveBeenLastCalledWith(['z2'])
    fireEvent.click(tick(2))
    expect(tick(2)).toBeChecked()
    fireEvent.click(tick(2))
    fireEvent.click(applyButton())
    expect(onApply).toHaveBeenCalledWith([0], expect.anything())
    // The page left out stays, to be looked at later; the replaced one is gone.
    expect(screen.queryByTestId('book-ocr-page-1')).toBeNull()
    expect(screen.getByTestId('book-ocr-page-2')).toBeInTheDocument()
  })

  it('replaces a page whose long lines are kept, and forgets the choice when the page is edited', async () => {
    const { onApply, onHighlight, doc } = setup(vi.fn(async () => reading), [page(1), page(2, 'line', LONG)])
    run()
    await ready()
    const item = () => within(screen.getByTestId('book-ocr-page-2'))
    fireEvent.click(item().getByRole('button'))
    const keepLong = () => fireEvent.click(item().getAllByLabelText('useNow')[0])
    keepLong()
    expect(onHighlight).toHaveBeenLastCalledWith([])
    expect(tick(2)).toBeChecked()

    act(() => doc.set([doc.pages[0], edit(doc.pages[1])]))
    expect(item().getAllByLabelText('useNow')[0]).not.toBeChecked()
    expect(tick(2)).not.toBeChecked()

    keepLong()
    fireEvent.click(tick(2)) // edited since, so the user has to ask for it
    fireEvent.click(applyButton())
    expect(onApply.mock.calls[0][0]).toEqual([0, 1])
    expect(onApply.mock.calls[0][1]).toEqual([undefined, [{ from: 'page', index: 0 }, { from: 'reading', index: 0 }]])
  })

  it('leaves out a blank leaf until it is ticked', async () => {
    const { onApply } = setup(vi.fn(async () => reading), [1, 2, 3, 4, 5].map((i) => page(i, 'line', i === 2 ? '' : '文')))
    run()
    await ready()
    expect(tick(2)).not.toBeChecked()
    expect(screen.getByTestId('book-ocr-left-out')).toBeInTheDocument()
    fireEvent.click(applyButton())
    expect(onApply).toHaveBeenCalledWith([0, 2, 3, 4], expect.anything())
  })

  it('brings a replaced page back when the replacement is undone', async () => {
    const pages = [page(1), page(2)]
    const { doc } = setup(vi.fn(async () => reading), pages)
    run()
    await ready()
    fireEvent.click(applyButton())
    expect(screen.queryByTestId('book-ocr-page-1')).toBeNull()
    await waitFor(() => doc.set(pages))
    await waitFor(() => expect(tick(1)).toBeChecked())
  })

  it('leaves out a page edited after it was read, even one ticked before', async () => {
    const { doc, onApply } = setup(vi.fn(async () => reading), [page(1), page(2), page(3, 'line', LONG)])
    run()
    await ready()
    fireEvent.click(tick(3))
    doc.set([edit(doc.pages[0]), doc.pages[1], edit(doc.pages[2])])
    await waitFor(() => expect(tick(1)).not.toBeChecked())
    expect(tick(3)).not.toBeChecked()
    fireEvent.click(applyButton())
    expect(onApply).toHaveBeenCalledWith([1], expect.anything())
  })

  it('stops the run when it goes away', async () => {
    const recognize = vi.fn(() => new Promise<never>(() => {}))
    const { unmount, ocr, onProgress } = setup(recognize, [page(1), page(2)])
    run()
    await waitFor(() => expect(onProgress).toHaveBeenLastCalledWith('0 / 2'))
    unmount()
    expect(ocr.cancel).toHaveBeenCalled()
    expect(onProgress).toHaveBeenLastCalledWith(null)
  })

  it('uses recognizeZones for pages with existing zones when enabled, and falls back to recognizePage for pages without zones (#27)', async () => {
    const pWithZones: TEIPage = {
      ...page(1),
      zones: [
        { id: 'z1b', ulx: 10, uly: 20, lrx: 50, lry: 200 },
        { id: 'z1a', ulx: 60, uly: 20, lrx: 100, lry: 200 },
      ],
      lines: [
        { id: 'l1a', corresp: '#z1a', n: '1', type: 'line', text: '甲' },
        { id: 'l1b', corresp: '#z1b', n: '2', type: 'line', text: '乙' },
      ],
    }
    const pWithoutZones = page(2)
    const recognizePage = vi.fn(async () => reading)
    const recognizeZones = vi.fn<UseOcr['recognizeZones']>(async () => ({
      text: '甲新\n乙新',
      detections: [
        { box: [60, 20, 40, 180] as [number, number, number, number], text: '甲新' },
        { box: [10, 20, 40, 180] as [number, number, number, number], text: '乙新' },
      ],
    }))
    setup(recognizePage, [pWithZones, pWithoutZones], new Set(), recognizeZones)
    fireEvent.click(screen.getByTestId('book-ocr-use-existing-zones'))
    run()
    await ready()

    // Page 1 uses existing zones in line order (z1a then z1b), page 2 falls back to recognizePage
    expect(recognizeZones).toHaveBeenCalledTimes(1)
    expect(recognizeZones.mock.calls[0][0].map((z) => z.id)).toEqual(['z1a', 'z1b'])
    expect(recognizePage).toHaveBeenCalledTimes(1)
    expect((recognizePage.mock.calls[0] as unknown as [{ graphicUrl: string }])[0].graphicUrl).toBe('2.png')
  })
})
