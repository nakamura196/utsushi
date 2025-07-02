import '@testing-library/jest-dom'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import HomeContent from '@/app/[locale]/editor/page'

// Mock dependencies
jest.mock('next-auth/react')
jest.mock('next/navigation', () => ({
  useRouter: jest.fn(),
  useSearchParams: jest.fn()
}))
jest.mock('@/src/i18n/navigation', () => ({
  useRouter: jest.fn(() => ({ push: jest.fn() }))
}))

// Mock OpenSeadragon
jest.mock('openseadragon', () => ({
  default: jest.fn(() => ({
    destroy: jest.fn(),
    addHandler: jest.fn((event, handler) => {
      if (event === 'open') {
        setTimeout(handler, 0)
      }
    }),
    addOnceHandler: jest.fn((event, handler) => {
      if (event === 'tile-loaded') {
        setTimeout(handler, 0)
      }
    })
  }))
}))

// Mock Annotorious
jest.mock('@annotorious/openseadragon', () => ({
  createOSDAnnotator: jest.fn(() => ({
    destroy: jest.fn(),
    setStyle: jest.fn(),
    on: jest.fn(),
    clearAnnotations: jest.fn(),
    addAnnotation: jest.fn(),
    setSelected: jest.fn(),
    setDrawingEnabled: jest.fn(),
    getAnnotations: jest.fn(() => []),
    removeAnnotation: jest.fn(),
    updateAnnotation: jest.fn()
  }))
}))

// Mock file-saver
jest.mock('file-saver', () => ({
  saveAs: jest.fn()
}))

describe('Editor Page Integration Tests', () => {
  const mockSession = {
    user: { name: 'Test User', email: 'test@example.com' }
  }

  const mockSearchParams = new URLSearchParams()

  beforeEach(() => {
    jest.clearAllMocks()
    ;(useSession as jest.Mock).mockReturnValue({ data: mockSession })
    ;(useRouter as jest.Mock).mockReturnValue({ 
      push: jest.fn(),
      pathname: '/editor'
    })
    ;(global as any).useSearchParams = jest.fn(() => mockSearchParams)
    
    // Mock crypto.randomUUID
    global.crypto = {
      randomUUID: jest.fn(() => 'test-uuid-1234')
    } as any
  })

  describe('Line Click and Edit Form Toggle', () => {
    it('should toggle edit form when clicking a line', async () => {
      render(<HomeContent />)
      
      // Wait for component to load
      await waitFor(() => {
        expect(screen.getByText('TEI Text')).toBeInTheDocument()
      })

      // Upload a test file
      const fileInput = screen.getByLabelText('Load XML')
      const testFile = new File([`<?xml version="1.0" encoding="UTF-8"?>
        <TEI xmlns="http://www.tei-c.org/ns/1.0">
          <facsimile>
            <surface>
              <graphic url="https://example.com/image.jpg"/>
              <zone xml:id="zone1" ulx="0" uly="0" lrx="100" lry="100"/>
            </surface>
          </facsimile>
          <text>
            <body>
              <pb n="1" facs="https://example.com/image.jpg"/>
              <lb n="1.1" corresp="#zone1"/>Test line 1
            </body>
          </text>
        </TEI>`], 'test.xml', { type: 'text/xml' })
      
      Object.defineProperty(fileInput, 'files', {
        value: [testFile],
        writable: false
      })
      
      fireEvent.change(fileInput)
      
      // Wait for file to be parsed and rendered
      await waitFor(() => {
        expect(screen.getByText('Test line 1')).toBeInTheDocument()
      })

      // Click on the line - edit form should NOT be visible initially
      const line = screen.getByText('Test line 1').closest('[draggable="true"]')
      expect(screen.queryByText('Type')).not.toBeInTheDocument()
      
      // Click to expand
      fireEvent.click(line!)
      
      // Edit form should now be visible
      await waitFor(() => {
        expect(screen.getByLabelText('Type')).toBeInTheDocument()
        expect(screen.getByLabelText('Subtype')).toBeInTheDocument()
        expect(screen.getByLabelText('Zone')).toBeInTheDocument()
      })

      // Click again to collapse
      fireEvent.click(line!)
      
      // Edit form should be hidden
      await waitFor(() => {
        expect(screen.queryByLabelText('Type')).not.toBeInTheDocument()
      })
    })

    it('should not interfere with text editing when double-clicking', async () => {
      render(<HomeContent />)
      
      // Wait for component to load
      await waitFor(() => {
        expect(screen.getByText('TEI Text')).toBeInTheDocument()
      })

      // Upload a test file
      const fileInput = screen.getByLabelText('Load XML')
      const testFile = new File([`<?xml version="1.0" encoding="UTF-8"?>
        <TEI xmlns="http://www.tei-c.org/ns/1.0">
          <facsimile>
            <surface>
              <graphic url="https://example.com/image.jpg"/>
              <zone xml:id="zone1" ulx="0" uly="0" lrx="100" lry="100"/>
            </surface>
          </facsimile>
          <text>
            <body>
              <pb n="1" facs="https://example.com/image.jpg"/>
              <lb n="1.1" corresp="#zone1"/>Test line 1
            </body>
          </text>
        </TEI>`], 'test.xml', { type: 'text/xml' })
      
      Object.defineProperty(fileInput, 'files', {
        value: [testFile],
        writable: false
      })
      
      fireEvent.change(fileInput)
      
      // Wait for file to be parsed and rendered
      await waitFor(() => {
        expect(screen.getByText('Test line 1')).toBeInTheDocument()
      })

      // Double-click to enter text edit mode
      const textElement = screen.getByText('Test line 1')
      fireEvent.doubleClick(textElement)
      
      // Should show input field
      await waitFor(() => {
        const input = screen.getByDisplayValue('Test line 1')
        expect(input).toBeInTheDocument()
        expect(input.tagName).toBe('INPUT')
      })
    })

    it('should maintain expanded state across different lines', async () => {
      render(<HomeContent />)
      
      // Upload a test file with multiple lines
      const fileInput = screen.getByLabelText('Load XML')
      const testFile = new File([`<?xml version="1.0" encoding="UTF-8"?>
        <TEI xmlns="http://www.tei-c.org/ns/1.0">
          <facsimile>
            <surface>
              <graphic url="https://example.com/image.jpg"/>
              <zone xml:id="zone1" ulx="0" uly="0" lrx="100" lry="100"/>
              <zone xml:id="zone2" ulx="0" uly="100" lrx="100" lry="200"/>
            </surface>
          </facsimile>
          <text>
            <body>
              <pb n="1" facs="https://example.com/image.jpg"/>
              <lb n="1.1" corresp="#zone1"/>Test line 1
              <lb n="1.2" corresp="#zone2"/>Test line 2
            </body>
          </text>
        </TEI>`], 'test.xml', { type: 'text/xml' })
      
      Object.defineProperty(fileInput, 'files', {
        value: [testFile],
        writable: false
      })
      
      fireEvent.change(fileInput)
      
      await waitFor(() => {
        expect(screen.getByText('Test line 1')).toBeInTheDocument()
        expect(screen.getByText('Test line 2')).toBeInTheDocument()
      })

      // Click first line to expand
      const line1 = screen.getByText('Test line 1').closest('[draggable="true"]')
      fireEvent.click(line1!)
      
      // Should show edit form for first line
      await waitFor(() => {
        const typeLabelElements = screen.getAllByLabelText('Type')
        expect(typeLabelElements).toHaveLength(1)
      })

      // Click second line - should expand second and collapse first
      const line2 = screen.getByText('Test line 2').closest('[draggable="true"]')
      fireEvent.click(line2!)
      
      // Should still have only one edit form visible
      await waitFor(() => {
        const typeLabelElements = screen.getAllByLabelText('Type')
        expect(typeLabelElements).toHaveLength(1)
      })
    })
  })

  describe('State Management', () => {
    it('should properly pass all required props to TEITextSection', async () => {
      render(<HomeContent />)
      
      // Upload a test file
      const fileInput = screen.getByLabelText('Load XML')
      const testFile = new File([`<?xml version="1.0" encoding="UTF-8"?>
        <TEI xmlns="http://www.tei-c.org/ns/1.0">
          <facsimile>
            <surface>
              <graphic url="https://example.com/image.jpg"/>
            </surface>
          </facsimile>
          <text>
            <body>
              <pb n="1" facs="https://example.com/image.jpg"/>
              <lb n="1.1"/>Test line
            </body>
          </text>
        </TEI>`], 'test.xml', { type: 'text/xml' })
      
      Object.defineProperty(fileInput, 'files', {
        value: [testFile],
        writable: false
      })
      
      fireEvent.change(fileInput)
      
      await waitFor(() => {
        expect(screen.getByText('Test line')).toBeInTheDocument()
      })

      // Verify page navigation is rendered (indicates props are passed)
      expect(screen.getByText('1 / 1')).toBeInTheDocument()
      
      // Verify add line button is rendered
      expect(screen.getByText('+ Add Line')).toBeInTheDocument()
    })
  })

  describe('Error Prevention', () => {
    it('should handle missing corresp gracefully', async () => {
      render(<HomeContent />)
      
      const fileInput = screen.getByLabelText('Load XML')
      const testFile = new File([`<?xml version="1.0" encoding="UTF-8"?>
        <TEI xmlns="http://www.tei-c.org/ns/1.0">
          <facsimile>
            <surface>
              <graphic url="https://example.com/image.jpg"/>
            </surface>
          </facsimile>
          <text>
            <body>
              <pb n="1" facs="https://example.com/image.jpg"/>
              <lb n="1.1"/>Line without corresp
            </body>
          </text>
        </TEI>`], 'test.xml', { type: 'text/xml' })
      
      Object.defineProperty(fileInput, 'files', {
        value: [testFile],
        writable: false
      })
      
      fireEvent.change(fileInput)
      
      await waitFor(() => {
        expect(screen.getByText('Line without corresp')).toBeInTheDocument()
      })

      // Should display "None" for zone
      expect(screen.getByText('Zone: None')).toBeInTheDocument()
      
      // Clicking should not cause errors
      const line = screen.getByText('Line without corresp').closest('[draggable="true"]')
      fireEvent.click(line!)
      
      // Should still be able to show edit form
      await waitFor(() => {
        expect(screen.getByLabelText('Type')).toBeInTheDocument()
      })
    })

    it('should handle undefined functions gracefully', () => {
      // This test ensures that all required props are defined
      const { container } = render(<HomeContent />)
      
      // Component should render without errors even before file is loaded
      expect(container).toBeInTheDocument()
      expect(screen.getByText('No document loaded')).toBeInTheDocument()
    })
  })
})