import '@testing-library/jest-dom'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TEITextSection } from '@/components/tei/TEITextSection'
import { TEIPage, TEILine } from '@/types/tei'

// Mock the LineEditForm component
jest.mock('@/components/tei/LineEditForm', () => ({
  LineEditForm: ({ line }: { line: TEILine }) => (
    <div data-testid="line-edit-form">
      Edit form for line {line.n}
    </div>
  )
}))

describe('TEITextSection', () => {
  const mockProps = {
    currentPage: {
      n: '1',
      lines: [
        {
          corresp: '#zone-1',
          n: '1.1',
          type: 'line',
          text: 'First line of text'
        },
        {
          corresp: '#zone-2',
          n: '1.2',
          type: 'heading',
          subtype: 'title',
          text: 'Second line of text'
        }
      ],
      zones: [
        { id: 'zone-1', ulx: 0, uly: 0, lrx: 100, lry: 100 },
        { id: 'zone-2', ulx: 0, uly: 100, lrx: 100, lry: 200 }
      ],
      graphic: { url: 'http://example.com/image.jpg' }
    } as TEIPage,
    currentPageIndex: 0,
    totalPages: 5,
    selectedLineId: null,
    editingLineId: null,
    editingText: '',
    expandedLineId: null,
    draggedIndex: null,
    dragOverIndex: null,
    availableTypes: ['line', 'heading', 'paragraph'],
    availableSubtypes: ['title'],
    onPageChange: jest.fn(),
    onAddNewLine: jest.fn(),
    onLineClick: jest.fn(),
    onLineDoubleClick: jest.fn(),
    onEditingTextChange: jest.fn(),
    onSaveLineEdit: jest.fn(),
    onUpdateLineField: jest.fn(),
    onDeleteLine: jest.fn(),
    onDragStart: jest.fn(),
    onDragEnd: jest.fn(),
    onDragOver: jest.fn(),
    onDragLeave: jest.fn(),
    onDrop: jest.fn(),
    setEditingLineId: jest.fn(),
    setEditingText: jest.fn(),
    setExpandedLineId: jest.fn()
  }

  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe('Component Rendering', () => {
    it('renders the TEI Text section with header', () => {
      render(<TEITextSection {...mockProps} />)
      
      expect(screen.getByText('TEI Text')).toBeInTheDocument()
    })

    it('renders page navigation controls', () => {
      render(<TEITextSection {...mockProps} />)
      
      expect(screen.getByText('1 / 5')).toBeInTheDocument()
      expect(screen.getByTitle('Previous Page')).toBeInTheDocument()
      expect(screen.getByTitle('Next Page')).toBeInTheDocument()
    })

    it('renders all lines from current page', () => {
      render(<TEITextSection {...mockProps} />)
      
      expect(screen.getByText('First line of text')).toBeInTheDocument()
      expect(screen.getByText('Second line of text')).toBeInTheDocument()
    })

    it('renders empty state when no page is provided', () => {
      render(<TEITextSection {...mockProps} currentPage={undefined} />)
      
      expect(screen.getByText('No document loaded')).toBeInTheDocument()
    })
  })

  describe('Line Click Interaction', () => {
    it('calls onLineClick when a line is clicked', async () => {
      render(<TEITextSection {...mockProps} />)
      
      const firstLine = screen.getByText('First line of text').closest('[draggable="true"]')
      fireEvent.click(firstLine!)
      
      expect(mockProps.onLineClick).toHaveBeenCalledWith(mockProps.currentPage!.lines[0])
    })

    it('does not show edit form when expandedLineId is null', () => {
      render(<TEITextSection {...mockProps} />)
      
      expect(screen.queryByTestId('line-edit-form')).not.toBeInTheDocument()
    })

    it('shows edit form when expandedLineId matches line', () => {
      render(<TEITextSection {...mockProps} expandedLineId="0-0" />)
      
      expect(screen.getByTestId('line-edit-form')).toBeInTheDocument()
      expect(screen.getByText('Edit form for line 1.1')).toBeInTheDocument()
    })

    it('hides edit form when clicking expanded line', () => {
      render(<TEITextSection {...mockProps} expandedLineId="0-0" />)
      
      const firstLine = screen.getByText('First line of text').closest('[draggable="true"]')
      fireEvent.click(firstLine!)
      
      expect(mockProps.setExpandedLineId).toHaveBeenCalledWith(null)
    })
  })

  describe('Text Editing', () => {
    it('shows input field when editingLineId matches', () => {
      render(<TEITextSection {...mockProps} editingLineId="#zone-1" editingText="Editing text" />)
      
      const input = screen.getByDisplayValue('Editing text')
      expect(input).toBeInTheDocument()
    })

    it('calls onEditingTextChange when typing in edit mode', () => {
      render(<TEITextSection {...mockProps} editingLineId="#zone-1" editingText="Editing text" />)
      
      const input = screen.getByDisplayValue('Editing text')
      fireEvent.change(input, { target: { value: 'New text' } })
      
      expect(mockProps.onEditingTextChange).toHaveBeenCalledWith('New text')
    })

    it('saves edit when pressing Enter', () => {
      render(<TEITextSection {...mockProps} editingLineId="#zone-1" editingText="Editing text" />)
      
      const input = screen.getByDisplayValue('Editing text')
      fireEvent.keyDown(input, { key: 'Enter' })
      
      expect(mockProps.onSaveLineEdit).toHaveBeenCalledWith(mockProps.currentPage!.lines[0])
    })

    it('cancels edit when pressing Escape', () => {
      render(<TEITextSection {...mockProps} editingLineId="#zone-1" editingText="Editing text" />)
      
      const input = screen.getByDisplayValue('Editing text')
      fireEvent.keyDown(input, { key: 'Escape' })
      
      expect(mockProps.setEditingLineId).toHaveBeenCalledWith(null)
    })

    it('enters edit mode on double click', () => {
      render(<TEITextSection {...mockProps} />)
      
      const textElement = screen.getByText('First line of text')
      fireEvent.doubleClick(textElement)
      
      expect(mockProps.setEditingLineId).toHaveBeenCalledWith('#zone-1')
      expect(mockProps.setEditingText).toHaveBeenCalledWith('First line of text')
    })
  })

  describe('Page Navigation', () => {
    it('navigates to previous page', () => {
      render(<TEITextSection {...mockProps} currentPageIndex={2} />)
      
      const prevButton = screen.getByTitle('Previous Page')
      fireEvent.click(prevButton)
      
      expect(mockProps.onPageChange).toHaveBeenCalledWith(1)
    })

    it('navigates to next page', () => {
      render(<TEITextSection {...mockProps} currentPageIndex={2} />)
      
      const nextButton = screen.getByTitle('Next Page')
      fireEvent.click(nextButton)
      
      expect(mockProps.onPageChange).toHaveBeenCalledWith(3)
    })

    it('disables previous button on first page', () => {
      render(<TEITextSection {...mockProps} currentPageIndex={0} />)
      
      const prevButton = screen.getByTitle('Previous Page')
      expect(prevButton).toBeDisabled()
    })

    it('disables next button on last page', () => {
      render(<TEITextSection {...mockProps} currentPageIndex={4} />)
      
      const nextButton = screen.getByTitle('Next Page')
      expect(nextButton).toBeDisabled()
    })
  })

  describe('Add New Line', () => {
    it('calls onAddNewLine when clicking add button', () => {
      render(<TEITextSection {...mockProps} />)
      
      const addButton = screen.getByText('+ Add Line')
      fireEvent.click(addButton)
      
      expect(mockProps.onAddNewLine).toHaveBeenCalled()
    })
  })

  describe('Drag and Drop', () => {
    it('calls drag handlers correctly', () => {
      render(<TEITextSection {...mockProps} />)
      
      const firstLine = screen.getByText('First line of text').closest('[draggable="true"]')!
      
      fireEvent.dragStart(firstLine)
      expect(mockProps.onDragStart).toHaveBeenCalledWith(expect.any(Object), 0)
      
      fireEvent.dragOver(firstLine)
      expect(mockProps.onDragOver).toHaveBeenCalledWith(expect.any(Object), 0)
      
      fireEvent.dragLeave(firstLine)
      expect(mockProps.onDragLeave).toHaveBeenCalled()
      
      fireEvent.drop(firstLine)
      expect(mockProps.onDrop).toHaveBeenCalledWith(expect.any(Object), 0)
      
      fireEvent.dragEnd(firstLine)
      expect(mockProps.onDragEnd).toHaveBeenCalledWith(expect.any(Object))
    })
  })

  describe('Line Information Display', () => {
    it('displays line type and subtype', () => {
      render(<TEITextSection {...mockProps} />)
      
      expect(screen.getByText('Type: line')).toBeInTheDocument()
      expect(screen.getByText('Type: heading')).toBeInTheDocument()
      expect(screen.getByText('(title)')).toBeInTheDocument()
    })

    it('displays zone information', () => {
      render(<TEITextSection {...mockProps} />)
      
      expect(screen.getByText('Zone: #zone-1')).toBeInTheDocument()
      expect(screen.getByText('Zone: #zone-2')).toBeInTheDocument()
    })
  })

  describe('Visual States', () => {
    it('highlights selected line', () => {
      render(<TEITextSection {...mockProps} selectedLineId="#zone-1" />)
      
      const firstLine = screen.getByText('First line of text').closest('[draggable="true"]')
      expect(firstLine).toHaveClass('bg-blue-100')
    })

    it('shows drag over indicator', () => {
      render(<TEITextSection {...mockProps} dragOverIndex={0} />)
      
      const firstLine = screen.getByText('First line of text').closest('[draggable="true"]')
      expect(firstLine).toHaveClass('border-t-4')
    })
  })
})