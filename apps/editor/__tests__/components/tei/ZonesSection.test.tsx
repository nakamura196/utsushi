import '@testing-library/jest-dom'
import { render, screen, fireEvent } from '@testing-library/react'
import { ZonesSection } from '@/components/tei/ZonesSection'
import { TEIZone } from '@/types/tei'

describe('ZonesSection', () => {
  const mockZones: TEIZone[] = [
    { id: 'zone-1', ulx: 0, uly: 0, lrx: 100, lry: 100 },
    { id: 'zone-2', ulx: 100, uly: 0, lrx: 200, lry: 100 },
    { id: 'zone-3', ulx: 0, uly: 100, lrx: 100, lry: 200 },
  ]

  const mockOnZoneSelect = jest.fn()
  const mockOnZoneDelete = jest.fn()
  const mockOnAddRegion = jest.fn()

  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe('Rendering', () => {
    it('renders zone list correctly', () => {
      render(
        <ZonesSection
          lines={[]}
          zones={mockZones}
          selectedZoneId={null}
          onZoneSelect={mockOnZoneSelect}
          onZoneDelete={mockOnZoneDelete}
          onAddRegion={mockOnAddRegion}
          isDrawingEnabled={false}
          hasDocument={true}
        />
      )

      expect(screen.getByText('zones')).toBeInTheDocument()
      expect(screen.getByText('#1')).toBeInTheDocument()
      expect(screen.getByText('#2')).toBeInTheDocument()
      expect(screen.getByText('#3')).toBeInTheDocument()
    })

    it('shows empty state when no zones', () => {
      render(
        <ZonesSection
          lines={[]}
          zones={[]}
          selectedZoneId={null}
          onZoneSelect={mockOnZoneSelect}
          onZoneDelete={mockOnZoneDelete}
          onAddRegion={mockOnAddRegion}
          isDrawingEnabled={false}
          hasDocument={true}
        />
      )

      expect(screen.getByText('noZonesYet')).toBeInTheDocument()
      expect(screen.getByText('drawToCreateZones')).toBeInTheDocument()
    })

    it('highlights selected zone', () => {
      render(
        <ZonesSection
          lines={[]}
          zones={mockZones}
          selectedZoneId="zone-2"
          onZoneSelect={mockOnZoneSelect}
          onZoneDelete={mockOnZoneDelete}
          onAddRegion={mockOnAddRegion}
          isDrawingEnabled={false}
          hasDocument={true}
        />
      )

      // Zone element is the parent of the parent due to nested structure.
      // Selected zones use the design-system primary border + surface-2 fill.
      const zone2Element = screen.getByText('#2').parentElement?.parentElement
      expect(zone2Element).toHaveClass('bg-[var(--ds-surface-2)]')
      expect(zone2Element).toHaveClass('border-[var(--ds-primary)]')

      const zone1Element = screen.getByText('#1').parentElement?.parentElement
      expect(zone1Element).toHaveClass('bg-[var(--ds-surface)]')
      expect(zone1Element).not.toHaveClass('border-[var(--ds-primary)]')
    })
  })

  describe('Interactions', () => {
    it('calls onZoneSelect when zone is clicked', () => {
      render(
        <ZonesSection
          lines={[]}
          zones={mockZones}
          selectedZoneId={null}
          onZoneSelect={mockOnZoneSelect}
          onZoneDelete={mockOnZoneDelete}
          onAddRegion={mockOnAddRegion}
          isDrawingEnabled={false}
          hasDocument={true}
        />
      )

      const zone2 = screen.getByText('#2')
      fireEvent.click(zone2)

      expect(mockOnZoneSelect).toHaveBeenCalledWith('zone-2')
    })

    it('adds data-zone-id attribute for scrolling', () => {
      render(
        <ZonesSection
          lines={[]}
          zones={mockZones}
          selectedZoneId={null}
          onZoneSelect={mockOnZoneSelect}
          onZoneDelete={mockOnZoneDelete}
          onAddRegion={mockOnAddRegion}
          isDrawingEnabled={false}
          hasDocument={true}
        />
      )

      // data-zone-id is on the parent's parent element (the clickable div)
      const zone1Element = screen.getByText('#1').parentElement?.parentElement
      expect(zone1Element).toHaveAttribute('data-zone-id', 'zone-1')
      
      const zone2Element = screen.getByText('#2').parentElement?.parentElement
      expect(zone2Element).toHaveAttribute('data-zone-id', 'zone-2')
    })
  })

  describe('Auto-scroll functionality', () => {
    // Mock scrollIntoView
    const mockScrollIntoView = jest.fn()
    
    beforeEach(() => {
      Element.prototype.scrollIntoView = mockScrollIntoView
    })

    it('scrolls to selected zone when selectedZoneId changes', () => {
      const { rerender } = render(
        <ZonesSection
          lines={[]}
          zones={mockZones}
          selectedZoneId={null}
          onZoneSelect={mockOnZoneSelect}
          onZoneDelete={mockOnZoneDelete}
          onAddRegion={mockOnAddRegion}
          isDrawingEnabled={false}
          hasDocument={true}
        />
      )

      // Select zone-2
      rerender(
        <ZonesSection
          lines={[]}
          zones={mockZones}
          selectedZoneId="zone-2"
          onZoneSelect={mockOnZoneSelect}
          onZoneDelete={mockOnZoneDelete}
          onAddRegion={mockOnAddRegion}
          isDrawingEnabled={false}
          hasDocument={true}
        />
      )

      expect(mockScrollIntoView).toHaveBeenCalledWith({
        behavior: 'smooth',
        block: 'nearest'
      })
    })

    it('does not scroll when selectedZoneId is null', () => {
      render(
        <ZonesSection
          lines={[]}
          zones={mockZones}
          selectedZoneId={null}
          onZoneSelect={mockOnZoneSelect}
          onZoneDelete={mockOnZoneDelete}
          onAddRegion={mockOnAddRegion}
          isDrawingEnabled={false}
          hasDocument={true}
        />
      )

      expect(mockScrollIntoView).not.toHaveBeenCalled()
    })
  })

  describe('Responsive design', () => {
    it('uses a flush header with responsive padding (no floating card)', () => {
      render(
        <ZonesSection
          lines={[]}
          zones={mockZones}
          selectedZoneId={null}
          onZoneSelect={mockOnZoneSelect}
          onZoneDelete={mockOnZoneDelete}
          onAddRegion={mockOnAddRegion}
          isDrawingEnabled={false}
          hasDocument={true}
        />
      )

      // The header bar has responsive padding, matching the other panels.
      const header = screen.getByText('zones').closest('.border-b')
      expect(header).toHaveClass('px-3', 'lg:px-4')
      // The panel is flush — no floating-card margin.
      expect(header).not.toHaveClass('m-2')
    })
  })

  describe('Overflow handling', () => {
    it('makes zone list scrollable', () => {
      // Create many zones to test overflow
      const manyZones = Array.from({ length: 20 }, (_, i) => ({
        id: `zone-${i}`,
        ulx: i * 10,
        uly: i * 10,
        lrx: (i + 1) * 10,
        lry: (i + 1) * 10,
      }))

      render(
        <ZonesSection
          lines={[]}
          zones={manyZones}
          selectedZoneId={null}
          onZoneSelect={mockOnZoneSelect}
          onZoneDelete={mockOnZoneDelete}
          onAddRegion={mockOnAddRegion}
          isDrawingEnabled={false}
          hasDocument={true}
        />
      )

      // Find the scrollable container
      const scrollContainer = screen.getByText('#1').closest('.overflow-y-auto')
      expect(scrollContainer).toBeInTheDocument()
      expect(scrollContainer).toHaveClass('overflow-y-auto')
    })
  })

  describe('OCR', () => {
    const baseProps = {
      lines: [],
      zones: mockZones,
      selectedZoneId: null,
      onZoneSelect: mockOnZoneSelect,
      onZoneDelete: mockOnZoneDelete,
      onAddRegion: mockOnAddRegion,
      isDrawingEnabled: false,
      hasDocument: true,
    }

    it('renders a per-zone OCR button and calls onRunZoneOcr with the zone id', () => {
      const onRunZoneOcr = jest.fn()
      render(<ZonesSection {...baseProps} onRunZoneOcr={onRunZoneOcr} />)
      const ocrButtons = screen.getAllByTitle('ocr.zoneTitle')
      expect(ocrButtons).toHaveLength(3)
      fireEvent.click(ocrButtons[0])
      expect(onRunZoneOcr).toHaveBeenCalledWith('zone-1')
    })

    it('does not render OCR buttons when onRunZoneOcr is absent', () => {
      render(<ZonesSection {...baseProps} />)
      expect(screen.queryByTitle('ocr.zoneTitle')).not.toBeInTheDocument()
    })

    it('disables per-zone OCR buttons while a zone is busy', () => {
      const onRunZoneOcr = jest.fn()
      render(
        <ZonesSection {...baseProps} onRunZoneOcr={onRunZoneOcr} ocrBusyZoneId="zone-2" />,
      )
      screen.getAllByTitle('ocr.zoneTitle').forEach((btn) => expect(btn).toBeDisabled())
    })

    it('renders the page OCR button and calls onOpenPageOcr', () => {
      const onOpenPageOcr = jest.fn()
      render(<ZonesSection {...baseProps} onOpenPageOcr={onOpenPageOcr} />)
      fireEvent.click(screen.getByTitle('ocr.pageTitle'))
      expect(onOpenPageOcr).toHaveBeenCalled()
    })

    const engines = [
      { id: 'ndl-koten', labelKey: 'engines.ndlKoten', scripts: ['ja-classical'], modelLoad: { kind: 'public-assets' as const, basePath: '/models/' } },
      { id: 'tesseract', labelKey: 'engines.tesseract', scripts: ['ja', 'en'], modelLoad: { kind: 'cdn-worker' as const } },
    ]

    it('opens the engine dialog from a button and changes the engine (shared by both flows)', () => {
      const onOcrEngineChange = jest.fn()
      render(
        <ZonesSection
          {...baseProps}
          onRunZoneOcr={jest.fn()}
          ocrEngines={engines}
          ocrEngineId="ndl-koten"
          onOcrEngineChange={onOcrEngineChange}
        />,
      )
      // The dialog is closed initially (no extra height in the header).
      expect(screen.queryByTestId('ocr-engine-option-tesseract')).not.toBeInTheDocument()
      // Open via the dedicated engine button next to the OCR buttons.
      fireEvent.click(screen.getByTestId('ocr-engine-button'))
      const option = screen.getByTestId('ocr-engine-option-tesseract')
      expect(option).toBeInTheDocument()
      fireEvent.click(option)
      expect(onOcrEngineChange).toHaveBeenCalledWith('tesseract')
    })

    it('does not render the engine button when no engines are provided', () => {
      render(<ZonesSection {...baseProps} onRunZoneOcr={jest.fn()} />)
      expect(screen.queryByTestId('ocr-engine-button')).not.toBeInTheDocument()
    })
  })
})