import '@testing-library/jest-dom'
import { render, screen, fireEvent } from '@testing-library/react'
import { DndContext } from '@dnd-kit/core'
import { SortableContext } from '@dnd-kit/sortable'
import { DraggableLineItem } from '@/components/tei/DraggableLineItem'
import { TEILine } from '@/types/tei'

function renderItem(line: TEILine, onUpdateLineField = jest.fn()) {
  render(
    <DndContext>
      <SortableContext items={['k']}>
        <DraggableLineItem
          line={line}
          index={0}
          lineKey="k"
          selectedLineId={null}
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
        />
      </SortableContext>
    </DndContext>,
  )
  return { onUpdateLineField }
}

const baseLine: TEILine = { corresp: '#z1', n: '1', type: 'line', text: 'original text' }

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
