import React from 'react'
import { render, screen } from '@testing-library/react'
import '@testing-library/jest-dom'
import { ImageViewer } from '@/components/viewer/ImageViewer'

describe('ImageViewer', () => {
  const mockProps = {
    isDrawingEnabled: false,
    selectedZoneId: null,
    hasImage: true,
    onToggleDrawing: jest.fn(),
    onDeleteZone: jest.fn()
  }

  it('renders with proper height classes', () => {
    const { container } = render(<ImageViewer {...mockProps} />)
    
    // Check that the main container fills its space and is a column layout
    // (header bar + viewer area).
    const mainContainer = container.firstChild as HTMLElement
    expect(mainContainer).toHaveClass('h-full')
    expect(mainContainer).toHaveClass('flex-1')
    expect(mainContainer).toHaveClass('flex-col')
  })

  it('renders image container with proper classes when hasImage is true', () => {
    const ref = React.createRef<HTMLDivElement>()
    render(<ImageViewer {...mockProps} ref={ref} />)
    
    // Check that the image container div exists and has proper classes
    expect(ref.current).toBeInTheDocument()
    expect(ref.current).toHaveClass('w-full')
    expect(ref.current).toHaveClass('h-full')
    expect(ref.current).toHaveStyle({ position: 'relative' })
  })

  it('renders no image message when hasImage is false', () => {
    render(<ImageViewer {...mockProps} hasImage={false} />)
    
    expect(screen.getByText('noImageAvailable')).toBeInTheDocument()
  })

  it('shows Draw Rectangle button when drawing is disabled', () => {
    render(<ImageViewer {...mockProps} isDrawingEnabled={false} />)
    
    expect(screen.getByText('drawRectangle')).toBeInTheDocument()
  })

  it('shows Stop Drawing button when drawing is enabled', () => {
    render(<ImageViewer {...mockProps} isDrawingEnabled={true} />)
    
    expect(screen.getByText('stopDrawing')).toBeInTheDocument()
  })

  it('shows Delete Zone button when a zone is selected', () => {
    render(<ImageViewer {...mockProps} selectedZoneId="zone-1" />)
    
    expect(screen.getByText('deleteZone')).toBeInTheDocument()
  })

  it('does not show Delete Zone button when no zone is selected', () => {
    render(<ImageViewer {...mockProps} selectedZoneId={null} />)
    
    expect(screen.queryByText('Delete Zone')).not.toBeInTheDocument()
  })
})