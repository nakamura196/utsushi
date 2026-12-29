import { act, render, screen, fireEvent, waitFor } from '@testing-library/react'
import { OcrPanel, checkNotes } from '@/components/ocr/OcrPanel'
import type { UseOcr } from '@/lib/ocr/useOcr'
import type { CropContext } from '@/lib/ocr/crop'
import type { TEILine, TEIPage, TEIZone } from '@tei-iiif-editor/shared-types'

function makeOcr(overrides: Partial<UseOcr> = {}): UseOcr {
  return {
    engines: [
      { id: 'ndl-koten', labelKey: 'engines.ndlKoten', scripts: ['ja-classical'], modelLoad: { kind: 'public-assets', basePath: '/models/' } },
    ],
    engineId: 'ndl-koten',
    setEngineId: vi.fn(),
    layout: { glosses: true, spaces: 'ignore' },
    setLayout: vi.fn(),
    status: 'idle',
    describeError: (e: unknown) => String(e),
    recognizeZone: vi.fn(),
    recognizePage: vi.fn(async () => ({
      text: 'recognised',
      detections: [{ box: [0, 0, 10, 10] as [number, number, number, number], text: 'a' }],
    })),
    recognizeZones: vi.fn(async () => ({
      text: 'recognised',
      detections: [{ box: [0, 0, 10, 10] as [number, number, number, number], text: 'a' }],
    })),
    cancel: vi.fn(),
    ...overrides,
  }
}

const ctx: CropContext = { graphicUrl: 'images/f1.png', imageSources: new Map() }

const line = (id: string, text: string): TEILine => ({ id: `l-${id}`, corresp: `#${id}`, n: '', type: 'line', text })
const page = (zones: TEIZone[] = [], lines: TEILine[] = []): TEIPage => ({ id: 'p1', n: '1', ulx: 0, uly: 0, lrx: 999, lry: 999, zones, lines })
const zone = { id: 'z9', ulx: 10, uly: 20, lrx: 300, lry: 400 }

type Props = Partial<Parameters<typeof OcrPanel>[0]>
const panel = (props: Props) => (
  <OcrPanel ocr={makeOcr()} page={page()} pageIndex={0} cropContext={ctx} onApply={() => {}} onHighlight={() => {}} onLineHover={() => {}} {...props} />
)
const run = () => fireEvent.click(screen.getByTestId('ocr-run-button'))

describe('OcrPanel', () => {
  it('runs OCR and shows the result, then applies detections', async () => {
    const ocr = makeOcr()
    const onApply = vi.fn()
    render(panel({ ocr, onApply }))
    expect(screen.queryByTestId('ocr-apply-button')).toBeNull()
    run()
    await waitFor(() => expect(ocr.recognizePage).toHaveBeenCalledWith(ctx, undefined, null))
    await screen.findByText('recognised')
    fireEvent.click(screen.getByText('apply'))
    expect(onApply).toHaveBeenCalledWith([{ box: [0, 0, 10, 10], text: 'a' }], undefined, { type: 'line', subtype: '' })
    expect(screen.queryByText('recognised')).toBeNull()
  })

  it('offers how to cut the lines only for an engine that supports it', () => {
    const { unmount } = render(panel({}))
    expect(screen.queryByTestId('ocr-layout')).toBeNull()
    unmount()

    const setLayout = vi.fn()
    const engines: UseOcr['engines'] = [
      { id: 't', labelKey: 't', scripts: ['zh'], refinesLayout: true, modelLoad: { kind: 'none' } },
    ]
    render(panel({ ocr: makeOcr({ engines, engineId: 't', setLayout }) }))
    fireEvent.click(screen.getByTestId('ocr-layout-glosses'))
    expect(setLayout).toHaveBeenLastCalledWith({ glosses: false, spaces: 'ignore' })
    fireEvent.change(screen.getByTestId('ocr-layout-spaces'), { target: { value: 'split' } })
    expect(setLayout).toHaveBeenLastCalledWith({ glosses: true, spaces: 'split' })
  })

  it('sets a page reading beside the present text, and points out the lines it would lose', async () => {
    const lost = '時魔恐怖而大驚怪自念言'
    const onHighlight = vi.fn()
    const zones = [{ ...zone, id: 'z1' }, { ...zone, id: 'z2' }]
    render(panel({ page: page(zones, [line('z1', 'a'), line('z2', lost)]), onHighlight }))
    expect(screen.getByText('pageReplaceNote')).toBeInTheDocument()
    run()
    expect(await screen.findByText(lost)).toBeInTheDocument()
    expect(screen.getByTestId('ocr-lost-note')).toBeInTheDocument()
    expect(onHighlight).toHaveBeenLastCalledWith(['z2'])
    expect(screen.getByText('applyReplace')).toBeInTheDocument()
    fireEvent.click(screen.getByText('clear'))
    expect(onHighlight).toHaveBeenLastCalledWith([])
  })

  it('keeps the present text where the user asks for it', async () => {
    const lost = '時魔恐怖而大驚怪自念言'
    const onApply = vi.fn()
    const zones = [{ ...zone, id: 'z1' }, { ...zone, id: 'z2' }]
    render(panel({ page: page(zones, [line('z1', 'a'), line('z2', lost)]), onApply }))
    run()
    await screen.findByText(lost)
    expect(screen.getAllByLabelText('useReading').every((r) => (r as HTMLInputElement).checked)).toBe(true)
    fireEvent.click(screen.getByLabelText('now: useAll'))
    expect(screen.getByTestId('ocr-apply-button')).toBeDisabled() // nothing to replace
    fireEvent.click(screen.getAllByLabelText('useReading')[0])
    expect(screen.queryByTestId('ocr-lost-note')).toBeNull()
    fireEvent.click(screen.getByTestId('ocr-apply-button'))
    expect(onApply.mock.calls[0][3]).toEqual([{ from: 'reading', index: 0 }, { from: 'page', index: 1 }])
  })

  it('drops the reading, or stops the run, when another page is shown', async () => {
    const ocr = makeOcr()
    const { rerender } = render(panel({ ocr }))
    run()
    await screen.findByText('recognised')
    rerender(panel({ ocr, pageIndex: 1 }))
    expect(screen.queryByText('recognised')).toBeNull()

    let finish: (r: unknown) => void = () => {}
    const slow = makeOcr({ recognizePage: vi.fn(() => new Promise((resolve) => { finish = resolve })) as unknown as UseOcr['recognizePage'] })
    rerender(panel({ ocr: slow, pageIndex: 1 }))
    run()
    await screen.findByText('stop')
    rerender(panel({ ocr: slow, pageIndex: 2 }))
    expect(slow.cancel).toHaveBeenCalled()
    await act(async () => finish({ text: 'late', detections: [] }))
    expect(screen.queryByText('late')).toBeNull()
  })

  it('waits while many pages are being read', () => {
    render(panel({ blocked: true }))
    expect(screen.getByTestId('ocr-run-button')).toBeDisabled()
    expect(screen.getByText('busy')).toBeInTheDocument()
  })

  it('gives the chosen type and subtype to the lines on apply', async () => {
    const onApply = vi.fn()
    render(panel({ onApply, availableTypes: ['line', 'onshaku'], availableSubtypes: ['head'] }))
    fireEvent.change(screen.getByLabelText('lineType'), { target: { value: 'onshaku' } })
    fireEvent.change(screen.getByLabelText('lineSubtype'), { target: { value: 'head' } })
    run()
    await screen.findByText('recognised')
    fireEvent.click(screen.getByText('apply'))
    expect(onApply).toHaveBeenCalledWith([{ box: [0, 0, 10, 10], text: 'a' }], undefined, { type: 'onshaku', subtype: 'head' })
  })

  it('reads only the selected zone, and replaces that one though the selection moves', async () => {
    const ocr = makeOcr()
    const onApply = vi.fn()
    const props = { ocr, onApply, page: page([zone], [line('z9', '文')]) }
    const { rerender } = render(panel({ ...props, selectedZone: zone }))
    expect(screen.getByTestId('ocr-scope-range')).toBeChecked()
    run()
    await waitFor(() => expect(ocr.recognizePage).toHaveBeenCalledWith(ctx, undefined, zone))
    await screen.findByText('recognised')
    rerender(panel({ ...props, selectedZone: null }))
    fireEvent.click(screen.getByTestId('ocr-apply-button'))
    expect(onApply).toHaveBeenCalledWith([{ box: [0, 0, 10, 10], text: 'a' }], 'z9', { type: 'line', subtype: '' })
  })

  it('has no result to apply once the zone it was read from is gone', async () => {
    const { rerender } = render(panel({ page: page([zone]), selectedZone: zone }))
    run()
    await screen.findByText('recognised')
    rerender(panel({ page: page() }))
    expect(screen.queryByTestId('ocr-apply-button')).toBeNull()
  })

  it('reads the whole page when the user switches back from the range', async () => {
    const ocr = makeOcr()
    render(panel({ ocr, page: page([zone]), selectedZone: zone }))
    fireEvent.click(screen.getByTestId('ocr-scope-page'))
    run()
    await waitFor(() => expect(ocr.recognizePage).toHaveBeenCalledWith(ctx, undefined, null))
  })

  it('explains how to pick a range when no zone is selected', () => {
    render(panel({}))
    expect(screen.getByTestId('ocr-scope-range')).toBeDisabled()
    expect(screen.getByText('rangeHint')).toBeInTheDocument()
  })

  it('shows the no-image notice and disables Run when there is no image', () => {
    render(panel({ cropContext: null }))
    expect(screen.getByText('noImage')).toBeInTheDocument()
    expect(screen.getByTestId('ocr-run-button')).toBeDisabled()
  })

  it('surfaces an engine error', async () => {
    render(panel({ ocr: makeOcr({ recognizePage: vi.fn(async () => { throw new Error('boom') }) }) }))
    run()
    expect(await screen.findByText('Error: boom')).toBeInTheDocument()
  })

  it('says how many regions a range or a page read will replace', () => {
    const big = { id: 'r', ulx: 0, uly: 0, lrx: 100, lry: 100 }
    const zones = [big, { id: 'a', ulx: 10, uly: 10, lrx: 20, lry: 90 }, { id: 'b', ulx: 500, uly: 10, lrx: 520, lry: 90 }]
    render(panel({ page: page(zones), selectedZone: big }))
    expect(screen.getByTestId('ocr-replace-note')).toHaveTextContent('rangeReplaceNote')
    fireEvent.click(screen.getByTestId('ocr-scope-page'))
    expect(screen.getByTestId('ocr-replace-note')).toHaveTextContent('pageReplaceNote')
  })

  it('lists what the reading check found before applying', async () => {
    const ocr = makeOcr({
      recognizePage: vi.fn(async () => ({
        text: 'a\nb',
        detections: [
          { box: [0, 0, 10, 10] as [number, number, number, number], text: 'a' },
          { box: null, text: 'b' },
        ],
        check: { placed: 1, unplaced: 1, plainLines: 2, plainChars: 2, problems: [] },
      })),
    })
    render(panel({ ocr }))
    run()
    const notes = await screen.findByTestId('ocr-check-notes')
    expect(notes.querySelectorAll('li')).toHaveLength(1)
  })
})

describe('checkNotes', () => {
  const box = [0, 0, 1, 1] as [number, number, number, number]

  it('is empty for a clean reading', () => {
    expect(checkNotes({ text: '', detections: [{ box, text: 'a' }] })).toEqual([])
  })

  it('reports problems, unplaced lines and missing lines', () => {
    const notes = checkNotes({
      text: '',
      detections: [{ box, text: 'a' }, { box: null, text: 'b' }],
      check: { placed: 1, unplaced: 1, plainLines: 5, plainChars: 9, problems: ['repeat'] },
    })
    expect(notes).toEqual([
      { key: 'repeat' },
      { key: 'unplaced', values: { count: 1 } },
      { key: 'fewerLines', values: { plain: 5, got: 2 } },
    ])
  })

  it('names the lines that may have been skipped', () => {
    expect(
      checkNotes({ text: '', detections: [{ box, text: 'a' }], missed: ['輔頰', '撓'] }),
    ).toEqual([{ key: 'missed', values: { count: 2, lines: '輔頰 / 撓' } }])
  })

  it('does not repeat the unplaced note after a runaway', () => {
    const notes = checkNotes({
      text: '',
      detections: [{ box: null, text: 'a' }],
      check: { placed: 0, unplaced: 1, plainLines: 1, plainChars: 1, problems: ['runaway'] },
    })
    expect(notes).toEqual([{ key: 'runaway' }])
  })
})
