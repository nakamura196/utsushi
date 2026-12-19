import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { OcrModal, checkNotes } from '@/components/ocr/OcrModal'
import type { UseOcr } from '@/lib/ocr/useOcr'
import type { CropContext } from '@/lib/ocr/crop'

function makeOcr(overrides: Partial<UseOcr> = {}): UseOcr {
  return {
    engines: [
      { id: 'ndl-koten', labelKey: 'engines.ndlKoten', scripts: ['ja-classical'], modelLoad: { kind: 'public-assets', basePath: '/models/' } },
    ],
    engineId: 'ndl-koten',
    setEngineId: vi.fn(),
    status: 'idle',
    describeError: (e: unknown) => String(e),
    recognizeZone: vi.fn(),
    recognizePage: vi.fn(async () => ({
      text: 'recognised',
      detections: [{ box: [0, 0, 10, 10] as [number, number, number, number], text: 'a' }],
    })),
    cancel: vi.fn(),
    ...overrides,
  }
}

const ctx: CropContext = { graphicUrl: 'images/f1.png', imageSources: new Map() }

describe('OcrModal', () => {
  it('runs OCR and shows the result, then applies detections', async () => {
    const ocr = makeOcr()
    const onApply = vi.fn()
    const onClose = vi.fn()
    render(
      <OcrModal open onClose={onClose} ocr={ocr} cropContext={ctx} onApply={onApply} />,
    )

    fireEvent.click(screen.getByText('run'))
    await waitFor(() => expect(ocr.recognizePage).toHaveBeenCalledWith(ctx, undefined, null))
    await screen.findByText('recognised')

    fireEvent.click(screen.getByText('apply'))
    expect(onApply).toHaveBeenCalledWith([{ box: [0, 0, 10, 10], text: 'a' }], undefined, { type: 'line', subtype: '' })
    expect(onClose).toHaveBeenCalled()
  })

  it('says that a page with regions will be replaced', () => {
    const pageZones = [{ id: 'z1', ulx: 0, uly: 0, lrx: 9, lry: 9 }]
    render(<OcrModal open onClose={() => {}} ocr={makeOcr()} cropContext={ctx} pageZones={pageZones} onApply={vi.fn()} />)
    expect(screen.getByText('pageReplaceNote')).toBeInTheDocument()
    expect(screen.getByText('applyReplace')).toBeInTheDocument()
  })

  it('gives the chosen type and subtype to the lines on apply', async () => {
    const ocr = makeOcr()
    const onApply = vi.fn()
    render(
      <OcrModal
        open
        onClose={() => {}}
        ocr={ocr}
        cropContext={ctx}
        availableTypes={['line', 'onshaku']}
        availableSubtypes={['head']}
        onApply={onApply}
      />,
    )
    fireEvent.change(screen.getByLabelText('lineType'), { target: { value: 'onshaku' } })
    fireEvent.change(screen.getByLabelText('lineSubtype'), { target: { value: 'head' } })

    fireEvent.click(screen.getByText('run'))
    await screen.findByText('recognised')
    fireEvent.click(screen.getByText('apply'))
    expect(onApply).toHaveBeenCalledWith(
      [{ box: [0, 0, 10, 10], text: 'a' }],
      undefined,
      { type: 'onshaku', subtype: 'head' },
    )
  })

  it('reads only the selected zone and names it on apply', async () => {
    const ocr = makeOcr()
    const onApply = vi.fn()
    const zone = { id: 'z9', ulx: 10, uly: 20, lrx: 300, lry: 400 }
    render(
      <OcrModal open onClose={() => {}} ocr={ocr} cropContext={ctx} selectedZone={zone} onApply={onApply} />,
    )
    // With a zone selected, the range is the default.
    expect(screen.getByTestId('ocr-scope-range')).toBeChecked()
    fireEvent.click(screen.getByText('run'))
    await waitFor(() => expect(ocr.recognizePage).toHaveBeenCalledWith(ctx, undefined, zone))
    await screen.findByText('recognised')
    fireEvent.click(screen.getByText('apply'))
    expect(onApply).toHaveBeenCalledWith([{ box: [0, 0, 10, 10], text: 'a' }], 'z9', { type: 'line', subtype: '' })
  })

  it('reads the whole page when the user switches back from the range', async () => {
    const ocr = makeOcr()
    const zone = { id: 'z9', ulx: 10, uly: 20, lrx: 300, lry: 400 }
    render(
      <OcrModal open onClose={() => {}} ocr={ocr} cropContext={ctx} selectedZone={zone} onApply={() => {}} />,
    )
    fireEvent.click(screen.getByTestId('ocr-scope-page'))
    fireEvent.click(screen.getByText('run'))
    await waitFor(() => expect(ocr.recognizePage).toHaveBeenCalledWith(ctx, undefined, null))
  })

  it('explains how to pick a range when no zone is selected', () => {
    render(
      <OcrModal open onClose={() => {}} ocr={makeOcr()} cropContext={ctx} onApply={() => {}} />,
    )
    expect(screen.getByTestId('ocr-scope-range')).toBeDisabled()
    expect(screen.getByText('rangeHint')).toBeInTheDocument()
  })

  it('disables Apply until there is a result', () => {
    render(
      <OcrModal open onClose={() => {}} ocr={makeOcr()} cropContext={ctx} onApply={() => {}} />,
    )
    expect(screen.getByText('apply').closest('button')).toBeDisabled()
  })

  it('shows the no-image notice and disables Run when there is no image', () => {
    render(
      <OcrModal open onClose={() => {}} ocr={makeOcr()} cropContext={null} onApply={() => {}} />,
    )
    expect(screen.getByText('noImage')).toBeInTheDocument()
    expect(screen.getByText('run').closest('button')).toBeDisabled()
  })

  it('surfaces an engine error', () => {
    render(
      <OcrModal
        open
        onClose={() => {}}
        ocr={makeOcr({ status: 'error', error: 'boom' })}
        cropContext={ctx}
        onApply={() => {}}
      />,
    )
    expect(screen.getByText('boom')).toBeInTheDocument()
  })

  it('says how many regions a range or a page read will replace', () => {
    const zone = { id: 'r', ulx: 0, uly: 0, lrx: 100, lry: 100 }
    const pageZones = [
      zone,
      { id: 'a', ulx: 10, uly: 10, lrx: 20, lry: 90 },
      { id: 'b', ulx: 500, uly: 10, lrx: 520, lry: 90 },
    ]
    render(
      <OcrModal open onClose={() => {}} ocr={makeOcr()} cropContext={ctx} selectedZone={zone} pageZones={pageZones} onApply={() => {}} />,
    )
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
    render(<OcrModal open onClose={() => {}} ocr={ocr} cropContext={ctx} onApply={() => {}} />)
    fireEvent.click(screen.getByText('run'))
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
