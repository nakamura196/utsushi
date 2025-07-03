import '@testing-library/jest-dom'
import { render, screen, fireEvent } from '@testing-library/react'
import { LineEditForm } from '@/components/tei/LineEditForm'
import { TEILine, TEIZone } from '@/types/tei'

// Mock ComboboxInput component
jest.mock('@/components/ui/ComboboxInput', () => ({
  ComboboxInput: ({ id, value, onChange, placeholder, options, onClick }: any) => (
    <div>
      <input
        id={id}
        data-testid="combobox-input"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        onClick={onClick}
      />
      <div data-testid="combobox-options">
        {options.map((opt: string) => (
          <div key={opt}>{opt}</div>
        ))}
      </div>
    </div>
  )
}))

describe('LineEditForm', () => {
  const mockLine: TEILine = {
    corresp: '#zone-1',
    n: '1.1',
    type: 'line',
    subtype: 'verse',
    text: 'Test line text'
  }

  const mockZones: TEIZone[] = [
    { id: 'zone-1', ulx: 0, uly: 0, lrx: 100, lry: 100 },
    { id: 'zone-2', ulx: 0, uly: 100, lrx: 100, lry: 200 }
  ]

  const mockProps = {
    line: mockLine,
    lineIndex: 0,
    availableTypes: ['line', 'heading', 'paragraph'],
    availableSubtypes: ['verse', 'prose'],
    zones: mockZones,
    onUpdateLine: jest.fn(),
    onDeleteLine: jest.fn(),
    onClick: jest.fn()
  }

  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe('Rendering', () => {
    it('renders all form fields', () => {
      render(<LineEditForm {...mockProps} />)
      
      expect(screen.getByLabelText('Text')).toBeInTheDocument()
      expect(screen.getByLabelText('Type')).toBeInTheDocument()
      expect(screen.getByLabelText('Subtype')).toBeInTheDocument()
      expect(screen.getByLabelText('Zone')).toBeInTheDocument()
      expect(screen.getByLabelText('Line #')).toBeInTheDocument()
    })

    it('displays current values', () => {
      render(<LineEditForm {...mockProps} />)
      
      expect(screen.getByDisplayValue('Test line text')).toBeInTheDocument()
      expect(screen.getByDisplayValue('line')).toBeInTheDocument()
      expect(screen.getByDisplayValue('verse')).toBeInTheDocument()
      expect(screen.getByDisplayValue('#zone-1')).toBeInTheDocument()
      expect(screen.getByDisplayValue('1.1')).toBeInTheDocument()
    })

    it('renders delete button', () => {
      render(<LineEditForm {...mockProps} />)
      
      expect(screen.getByText('Delete Line')).toBeInTheDocument()
    })
  })

  describe('Text Editing', () => {
    it('updates text when typing', () => {
      render(<LineEditForm {...mockProps} />)
      
      const textarea = screen.getByLabelText('Text') as HTMLTextAreaElement
      fireEvent.change(textarea, { target: { value: 'New text' } })
      
      expect(mockProps.onUpdateLine).toHaveBeenCalledWith(0, {
        ...mockLine,
        text: 'New text'
      })
    })

    it('stops propagation on textarea click', () => {
      render(<LineEditForm {...mockProps} />)
      
      const textarea = screen.getByLabelText('Text')
      const event = new MouseEvent('click', { bubbles: true })
      const stopPropagationSpy = jest.spyOn(event, 'stopPropagation')
      
      fireEvent(textarea, event)
      
      expect(stopPropagationSpy).toHaveBeenCalled()
    })
  })

  describe('Type and Subtype Selection', () => {
    it('updates type when changed', () => {
      render(<LineEditForm {...mockProps} />)
      
      const typeInputs = screen.getAllByTestId('combobox-input')
      const typeInput = typeInputs[0]
      
      fireEvent.change(typeInput, { target: { value: 'heading' } })
      
      expect(mockProps.onUpdateLine).toHaveBeenCalledWith(0, {
        ...mockLine,
        type: 'heading'
      })
    })

    it('updates subtype when changed', () => {
      render(<LineEditForm {...mockProps} />)
      
      const subtypeInputs = screen.getAllByTestId('combobox-input')
      const subtypeInput = subtypeInputs[1]
      
      fireEvent.change(subtypeInput, { target: { value: 'prose' } })
      
      expect(mockProps.onUpdateLine).toHaveBeenCalledWith(0, {
        ...mockLine,
        subtype: 'prose'
      })
    })

    it('handles empty subtype', () => {
      render(<LineEditForm {...mockProps} />)
      
      const subtypeInputs = screen.getAllByTestId('combobox-input')
      const subtypeInput = subtypeInputs[1]
      
      fireEvent.change(subtypeInput, { target: { value: '' } })
      
      expect(mockProps.onUpdateLine).toHaveBeenCalledWith(0, {
        ...mockLine,
        subtype: undefined
      })
    })

    it('displays available type options', () => {
      render(<LineEditForm {...mockProps} />)
      
      const optionContainers = screen.getAllByTestId('combobox-options')
      
      expect(optionContainers[0]).toHaveTextContent('line')
      expect(optionContainers[0]).toHaveTextContent('heading')
      expect(optionContainers[0]).toHaveTextContent('paragraph')
    })

    it('displays available subtype options', () => {
      render(<LineEditForm {...mockProps} />)
      
      const optionContainers = screen.getAllByTestId('combobox-options')
      
      expect(optionContainers[1]).toHaveTextContent('verse')
      expect(optionContainers[1]).toHaveTextContent('prose')
    })
  })

  describe('Zone Selection', () => {
    it('updates zone when changed', () => {
      render(<LineEditForm {...mockProps} />)
      
      const zoneSelect = screen.getByLabelText('Zone') as HTMLSelectElement
      fireEvent.change(zoneSelect, { target: { value: '#zone-2' } })
      
      expect(mockProps.onUpdateLine).toHaveBeenCalledWith(0, {
        ...mockLine,
        corresp: '#zone-2'
      })
    })

    it('displays all available zones', () => {
      render(<LineEditForm {...mockProps} />)
      
      const zoneSelect = screen.getByLabelText('Zone') as HTMLSelectElement
      const options = zoneSelect.querySelectorAll('option')
      
      expect(options).toHaveLength(3) // None + 2 zones
      expect(options[0]).toHaveTextContent('None')
      expect(options[1]).toHaveTextContent('#1')
      expect(options[2]).toHaveTextContent('#2')
    })

    it('allows selecting no zone', () => {
      render(<LineEditForm {...mockProps} />)
      
      const zoneSelect = screen.getByLabelText('Zone') as HTMLSelectElement
      fireEvent.change(zoneSelect, { target: { value: '' } })
      
      expect(mockProps.onUpdateLine).toHaveBeenCalledWith(0, {
        ...mockLine,
        corresp: ''
      })
    })
  })

  describe('Line Number Editing', () => {
    it('updates line number when changed', () => {
      render(<LineEditForm {...mockProps} />)
      
      const lineNumberInput = screen.getByLabelText('Line #') as HTMLInputElement
      fireEvent.change(lineNumberInput, { target: { value: '1.2' } })
      
      expect(mockProps.onUpdateLine).toHaveBeenCalledWith(0, {
        ...mockLine,
        n: '1.2'
      })
    })
  })

  describe('Delete Functionality', () => {
    it('calls onDeleteLine when delete button is clicked', () => {
      render(<LineEditForm {...mockProps} />)
      
      const deleteButton = screen.getByText('Delete Line')
      fireEvent.click(deleteButton)
      
      expect(mockProps.onDeleteLine).toHaveBeenCalledWith(mockLine)
    })

    it('stops propagation on delete button click', () => {
      render(<LineEditForm {...mockProps} />)
      
      const deleteButton = screen.getByText('Delete Line')
      const event = new MouseEvent('click', { bubbles: true })
      const stopPropagationSpy = jest.spyOn(event, 'stopPropagation')
      
      fireEvent(deleteButton, event)
      
      expect(stopPropagationSpy).toHaveBeenCalled()
    })
  })

  describe('Click Handling', () => {
    it('calls onClick prop when form is clicked', () => {
      render(<LineEditForm {...mockProps} />)
      
      const form = screen.getByLabelText('Text').closest('.mt-3')!
      fireEvent.click(form)
      
      expect(mockProps.onClick).toHaveBeenCalled()
    })

    it('handles missing onClick prop gracefully', () => {
      const propsWithoutOnClick = { ...mockProps, onClick: undefined }
      
      render(<LineEditForm {...propsWithoutOnClick} />)
      
      const form = screen.getByLabelText('Text').closest('.mt-3')!
      
      // Should not throw error
      expect(() => fireEvent.click(form)).not.toThrow()
    })
  })

  describe('Edge Cases', () => {
    it('handles line without subtype', () => {
      const lineWithoutSubtype = { ...mockLine, subtype: undefined }
      
      render(<LineEditForm {...mockProps} line={lineWithoutSubtype} />)
      
      const subtypeInputs = screen.getAllByTestId('combobox-input')
      const subtypeInput = subtypeInputs[1] as HTMLInputElement
      
      expect(subtypeInput.value).toBe('')
    })

    it('handles empty zones array', () => {
      render(<LineEditForm {...mockProps} zones={[]} />)
      
      const zoneSelect = screen.getByLabelText('Zone') as HTMLSelectElement
      const options = zoneSelect.querySelectorAll('option')
      
      expect(options).toHaveLength(1) // Only "None" option
      expect(options[0]).toHaveTextContent('None')
    })
  })
})