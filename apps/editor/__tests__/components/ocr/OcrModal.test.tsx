import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { OcrModal } from '@/components/ocr/OcrModal'
import type { UseOcr } from '@/lib/ocr/useOcr'
import type { CropContext } from '@/lib/ocr/crop'

function makeOcr(overrides: Partial<UseOcr> = {}): UseOcr {
  return {
    engines: [
      { id: 'ndl-koten', labelKey: 'engines.ndlKoten', scripts: ['ja-classical'], modelLoad: { kind: 'public-assets', basePath: '/models/' } },
    ],
    engineId: 'ndl-koten',
    setEngineId: jest.fn(),
    status: 'idle',
    describeError: (e: unknown) => String(e),
    recognizeZone: jest.fn(),
    recognizePage: jest.fn(async () => ({
      text: 'recognised',
      detections: [{ box: [0, 0, 10, 10] as [number, number, number, number], text: 'a' }],
    })),
    cancel: jest.fn(),
    ...overrides,
  }
}

const ctx: CropContext = { graphicUrl: 'images/f1.png', imageSources: new Map() }

describe('OcrModal', () => {
  it('runs OCR and shows the result, then applies detections', async () => {
    const ocr = makeOcr()
    const onApply = jest.fn()
    const onClose = jest.fn()
    render(
      <OcrModal open onClose={onClose} ocr={ocr} cropContext={ctx} onApply={onApply} />,
    )

    fireEvent.click(screen.getByText('run'))
    await waitFor(() => expect(ocr.recognizePage).toHaveBeenCalledWith(ctx))
    await screen.findByText('recognised')

    fireEvent.click(screen.getByText('apply'))
    expect(onApply).toHaveBeenCalledWith([{ box: [0, 0, 10, 10], text: 'a' }])
    expect(onClose).toHaveBeenCalled()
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
})
