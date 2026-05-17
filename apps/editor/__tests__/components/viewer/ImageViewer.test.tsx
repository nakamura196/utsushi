import React from 'react'
import { render, screen } from '@testing-library/react'
import '@testing-library/jest-dom'
import { ImageViewer } from '@/components/viewer/ImageViewer'

describe('ImageViewer', () => {
  const mockProps = {
    isDrawingEnabled: false,
    hasImage: true,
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

  it('shows the drawing hint when drawing is enabled', () => {
    render(<ImageViewer {...mockProps} isDrawingEnabled={true} />)

    expect(screen.getByText('drawingHint')).toBeInTheDocument()
  })

  it('does not show the drawing hint when drawing is disabled', () => {
    render(<ImageViewer {...mockProps} isDrawingEnabled={false} />)

    expect(screen.queryByText('drawingHint')).not.toBeInTheDocument()
  })
})
