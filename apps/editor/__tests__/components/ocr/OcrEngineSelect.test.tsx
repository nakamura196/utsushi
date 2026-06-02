import { render, screen, fireEvent } from '@testing-library/react'
import { OcrEngineSelect } from '@/components/ocr/OcrEngineSelect'
import type { OcrEngineMeta } from '@/lib/ocr/types'

const engines: OcrEngineMeta[] = [
  { id: 'ndl-koten', labelKey: 'engines.ndlKoten', scripts: ['ja-classical'], modelLoad: { kind: 'public-assets', basePath: '/models/' } },
  { id: 'tesseract', labelKey: 'engines.tesseract', scripts: ['ja', 'en'], modelLoad: { kind: 'cdn-worker' } },
]

describe('OcrEngineSelect', () => {
  it('renders an option per engine', () => {
    render(
      <OcrEngineSelect engines={engines} engineId="ndl-koten" onChange={() => {}} />,
    )
    const select = screen.getByRole('combobox') as HTMLSelectElement
    expect(select.value).toBe('ndl-koten')
    expect(screen.getAllByRole('option')).toHaveLength(2)
  })

  it('calls onChange when a different engine is picked', () => {
    const onChange = jest.fn()
    render(
      <OcrEngineSelect engines={engines} engineId="ndl-koten" onChange={onChange} />,
    )
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'tesseract' } })
    expect(onChange).toHaveBeenCalledWith('tesseract')
  })

  it('disables the select when busy', () => {
    render(
      <OcrEngineSelect engines={engines} engineId="ndl-koten" onChange={() => {}} disabled />,
    )
    expect(screen.getByRole('combobox')).toBeDisabled()
  })
})
