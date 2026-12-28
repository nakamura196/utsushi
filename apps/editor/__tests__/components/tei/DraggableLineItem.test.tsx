import { useState } from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { DndContext } from '@dnd-kit/core'
import { SortableContext } from '@dnd-kit/sortable'
import { DraggableLineItem } from '@/components/tei/DraggableLineItem'
import { TEILine } from '@/types/tei'

function renderItem(
  line: TEILine,
  onUpdateLineField = vi.fn(),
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
          onLineClick={vi.fn()}
          onUpdateLineField={onUpdateLineField}
          onDeleteLine={vi.fn()}
          onInsertLine={vi.fn()}
          setExpandedLineId={vi.fn()}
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
    renderItem({ ...baseLine, corresp: '#z1' }, vi.fn(), '#z1')
    const row = screen.getByText('original text').closest('[data-line-key]')
    expect(row).toHaveClass('bg-[var(--ds-surface-2)]')
    expect(row).toHaveClass('border-[var(--ds-primary)]')
  })

  it('does not highlight a corresp-less line when selectedLineId is empty', () => {
    // Regression: an empty selectedLineId must not match every empty-corresp
    // line and highlight them all at once.
    renderItem({ ...baseLine, corresp: '', text: 'no-zone line' }, vi.fn(), '')
    const row = screen.getByText('no-zone line').closest('[data-line-key]')
    expect(row).not.toHaveClass('border-[var(--ds-primary)]')
  })
})

describe('DraggableLineItem — type and subtype in place', () => {
  const lineTypes = [
    { type: 'line', label: '', subtypes: [{ subtype: 'dharani', label: '' }, { subtype: 'verse', label: '' }] },
    { type: 'contents', label: '', subtypes: [{ subtype: 'item1', label: '' }] },
  ]
  function Item({ line, onUpdate, onDelete = vi.fn() }: { line: TEILine; onUpdate: (i: number, l: TEILine) => void; onDelete?: (l: TEILine) => void }) {
    const [expanded, setExpanded] = useState<string | null>(null)
    return (
      <DndContext>
        <SortableContext items={['k']}>
          <DraggableLineItem
            line={line} index={0} lineKey="k" selectedLineId={null} expandedLineId={expanded} lineTypes={lineTypes}
            availableTypes={['line', 'contents']} availableSubtypes={[]} zones={[]} onLineClick={vi.fn()}
            onUpdateLineField={onUpdate} onDeleteLine={onDelete} onInsertLine={vi.fn()} setExpandedLineId={setExpanded}
            showInsertButtons={false} textSizeClass="text-base"
          />
        </SortableContext>
      </DndContext>
    )
  }
  const open = (line = baseLine) => {
    const onUpdate = vi.fn()
    render(<Item line={line} onUpdate={onUpdate} />)
    fireEvent.doubleClick(screen.getByTestId('line-meta'))
    const [type, subtype] = screen.getAllByRole('textbox') as HTMLInputElement[]
    return { onUpdate, type, subtype }
  }

  it('starts in the type field and keeps both values as one change', () => {
    const { onUpdate, type, subtype } = open()
    expect(type).toHaveFocus()
    fireEvent.change(type, { target: { value: 'contents' } })
    fireEvent.change(subtype, { target: { value: 'item1' } })
    fireEvent.keyDown(subtype, { key: 'Enter' })
    expect(onUpdate).toHaveBeenCalledTimes(1)
    expect(onUpdate).toHaveBeenCalledWith(0, { ...baseLine, type: 'contents', subtype: 'item1' })
    expect(screen.queryByTestId('line-meta-form')).toBeNull()
  })

  it('takes a pasted pair', () => {
    const { onUpdate, type, subtype } = open()
    fireEvent.change(type, { target: { value: 'line／dharani' } })
    expect([type.value, subtype.value]).toEqual(['line', 'dharani'])
    fireEvent.keyDown(type, { key: 'Enter' })
    expect(onUpdate).toHaveBeenCalledWith(0, expect.objectContaining({ type: 'line', subtype: 'dharani' }))
  })

  it('stays open on an unlisted value until it is accepted', () => {
    const { onUpdate, subtype } = open()
    fireEvent.change(subtype, { target: { value: 'dharni' } })
    fireEvent.blur(subtype)
    expect(onUpdate).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('subtypeUnlisted')
    fireEvent.click(screen.getByTestId('line-meta-accept'))
    expect(onUpdate).toHaveBeenCalledWith(0, expect.objectContaining({ subtype: 'dharni' }))
  })

  it('leaves an unlisted value that was already there alone', () => {
    const { onUpdate, type } = open({ ...baseLine, type: 'old' })
    expect(type.value).toBe('old')
    fireEvent.blur(type)
    expect(onUpdate).not.toHaveBeenCalled()
    expect(screen.queryByTestId('line-meta-form')).toBeNull()
  })

  it('drops the change on Escape', () => {
    const { onUpdate, type } = open()
    fireEvent.change(type, { target: { value: 'contents' } })
    fireEvent.keyDown(type, { key: 'Escape' })
    expect(onUpdate).not.toHaveBeenCalled()
    expect(screen.queryByTestId('line-meta-form')).toBeNull()
  })

  it('deletes the line with its own button', () => {
    const onDelete = vi.fn()
    render(<Item line={baseLine} onUpdate={vi.fn()} onDelete={onDelete} />)
    fireEvent.click(screen.getByTestId('line-delete-button'))
    expect(onDelete).toHaveBeenCalledWith(baseLine)
  })
})
