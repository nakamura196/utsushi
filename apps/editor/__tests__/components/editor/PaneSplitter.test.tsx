import { fireEvent, render, screen } from '@testing-library/react'
import { createRef } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { PaneSplitter } from '@/components/editor/PaneSplitter'
import { DEFAULT_TEXT_HEIGHT, MAX_TEXT_SHARE } from '@/lib/use-editor-view'

const show = (props: { direction?: 'columns' | 'rows'; value: number }) => {
  const onChange = vi.fn()
  render(
    <PaneSplitter containerRef={createRef<HTMLDivElement>()} onChange={onChange} {...props} />,
  )
  return { onChange, border: screen.getByRole('separator') }
}

describe('PaneSplitter', () => {
  it('below the image, up makes the text taller and a double click brings the usual height back', () => {
    const { onChange, border } = show({ direction: 'rows', value: 40 })
    expect(border).toHaveAttribute('aria-orientation', 'horizontal')
    fireEvent.keyDown(border, { key: 'ArrowUp' })
    expect(onChange).toHaveBeenLastCalledWith(42)
    fireEvent.keyDown(border, { key: 'ArrowDown' })
    expect(onChange).toHaveBeenLastCalledWith(38)
    fireEvent.doubleClick(border)
    expect(onChange).toHaveBeenLastCalledWith(DEFAULT_TEXT_HEIGHT)
  })

  it('beside the image, left and right move it, within the limits', () => {
    const { onChange, border } = show({ value: MAX_TEXT_SHARE })
    expect(border).toHaveAttribute('aria-orientation', 'vertical')
    fireEvent.keyDown(border, { key: 'ArrowRight' })
    expect(onChange).toHaveBeenLastCalledWith(MAX_TEXT_SHARE)
    fireEvent.keyDown(border, { key: 'ArrowUp' })
    expect(onChange).toHaveBeenCalledTimes(1)
  })
})
