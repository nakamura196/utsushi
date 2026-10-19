import '@testing-library/jest-dom'
import { render, screen, fireEvent } from '@testing-library/react'
import { DndContext } from '@dnd-kit/core'
import { SortableContext } from '@dnd-kit/sortable'
import { DraggableLineItem } from '@/components/tei/DraggableLineItem'
import { TEILine } from '@/types/tei'

function renderItem(
  line: TEILine,
  onUpdateLineField = jest.fn(),
  selectedLineId: string | null = null,
) {
  render(
    <DndContext>
      <SortableContext items={['k']}>
        <DraggableLineItem
          line={line}
          index={0}
          lineKey="k"
          selectedLineId={selectedLineId}
          expandedLineId={null}
          availableTypes={[]}
          availableSubtypes={[]}
          zones={[]}
          onLineClick={jest.fn()}
          onUpdateLineField={onUpdateLineField}
          onDeleteLine={jest.fn()}
          onInsertLine={jest.fn()}
          setExpandedLineId={jest.fn()}
          showInsertButtons={false}
          textSizeClass="text-base"
        />
      </SortableContext>
    </DndContext>,
  )
  return { onUpdateLineField }
}

const baseLine: TEILine = { id: 'l1', corresp: '#z1', n: '1', type: 'line', text: 'original text' }

describe('DraggableLineItem — inline editing', () => {
  it('shows the line text as plain text, not an input, by default', () => {
    renderItem(baseLine)
    expect(screen.getByText('original text')).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('enters inline edit on double-click and commits the new text on Enter', () => {
    const { onUpdateLineField } = renderItem(baseLine)

    fireEvent.doubleClick(screen.getByText('original text'))
    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement
    expect(textarea.value).toBe('original text')

    fireEvent.change(textarea, { target: { value: 'corrected text' } })
    fireEvent.keyDown(textarea, { key: 'Enter' })

    expect(onUpdateLineField).toHaveBeenCalledWith(
      0,
      expect.objectContaining({ text: 'corrected text' }),
    )
  })

  it('discards the edit on Escape', () => {
    const { onUpdateLineField } = renderItem(baseLine)

    fireEvent.doubleClick(screen.getByText('original text'))
    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: 'changed but cancelled' },
    })
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' })

    expect(onUpdateLineField).not.toHaveBeenCalled()
    expect(screen.getByText('original text')).toBeInTheDocument()
  })

  it('commits on blur', () => {
    const { onUpdateLineField } = renderItem(baseLine)

    fireEvent.doubleClick(screen.getByText('original text'))
    const textarea = screen.getByRole('textbox')
    fireEvent.change(textarea, { target: { value: 'blurred edit' } })
    fireEvent.blur(textarea)

    expect(onUpdateLineField).toHaveBeenCalledWith(
      0,
      expect.objectContaining({ text: 'blurred edit' }),
    )
  })

  it('does not call the update callback when the text is unchanged', () => {
    const { onUpdateLineField } = renderItem(baseLine)

    fireEvent.doubleClick(screen.getByText('original text'))
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' })

    expect(onUpdateLineField).not.toHaveBeenCalled()
  })

  it('shows a placeholder for an empty line', () => {
    renderItem({ ...baseLine, text: '' })
    expect(screen.getByText('emptyLine')).toBeInTheDocument()
  })
})

describe('DraggableLineItem — selection highlight', () => {
  it('highlights the line when selectedLineId matches its corresp', () => {
    renderItem({ ...baseLine, corresp: '#z1' }, jest.fn(), '#z1')
    const row = screen.getByText('original text').closest('[data-line-key]')
    expect(row).toHaveClass('bg-[var(--ds-surface-2)]')
    expect(row).toHaveClass('border-[var(--ds-primary)]')
  })

  it('does not highlight a corresp-less line when selectedLineId is empty', () => {
    // Regression: an empty selectedLineId must not match every empty-corresp
    // line and highlight them all at once.
    renderItem({ ...baseLine, corresp: '', text: 'no-zone line' }, jest.fn(), '')
    const row = screen.getByText('no-zone line').closest('[data-line-key]')
    expect(row).not.toHaveClass('border-[var(--ds-primary)]')
  })
})
