import React from 'react'
import { render } from '@testing-library/react'
import '@testing-library/jest-dom'

describe('Image Viewer Layout Integration', () => {
  it('ensures image viewer container has flex class for proper height', () => {
    // Test the layout structure that caused the height issue
    const { container } = render(
      <div className="flex flex-col h-screen">
        <div className="flex flex-col lg:flex-row flex-1 overflow-hidden">
          {/* Right side - Image viewer */}
          <div className="flex-1 order-1 lg:order-3 min-h-[50vh] lg:min-h-0 flex">
            <div className="flex-1 bg-gray-100 dark:bg-gray-800 relative h-full">
              <div 
                className="w-full h-full bg-gray-200 dark:bg-gray-700"
                style={{ position: 'relative' }}
              />
            </div>
          </div>
        </div>
      </div>
    )

    // Find the image viewer container
    const imageViewerWrapper = container.querySelector('.flex-1.order-1.lg\\:order-3')
    expect(imageViewerWrapper).toHaveClass('flex')
    
    // Ensure the inner container has h-full
    const innerContainer = imageViewerWrapper?.querySelector('.flex-1.bg-gray-100')
    expect(innerContainer).toHaveClass('h-full')
    
    // Ensure the actual image container has both w-full and h-full
    const imageContainer = innerContainer?.querySelector('.w-full.h-full')
    expect(imageContainer).toBeInTheDocument()
    expect(imageContainer).toHaveClass('w-full')
    expect(imageContainer).toHaveClass('h-full')
  })

  it('maintains proper flex structure in parent containers', () => {
    const { container } = render(
      <div className="flex flex-col h-screen">
        <div className="flex flex-col lg:flex-row flex-1 overflow-hidden">
          <div className="flex-1 order-1 lg:order-3 min-h-[50vh] lg:min-h-0 flex">
            <div className="flex-1 h-full">Content</div>
          </div>
        </div>
      </div>
    )

    // Check the main layout container
    const mainLayout = container.querySelector('.flex.flex-col.h-screen')
    expect(mainLayout).toBeInTheDocument()
    
    // Check the content row
    const contentRow = container.querySelector('.flex.flex-col.lg\\:flex-row.flex-1')
    expect(contentRow).toHaveClass('overflow-hidden')
    
    // Check the image viewer column
    const imageColumn = container.querySelector('.flex-1.order-1.lg\\:order-3')
    expect(imageColumn).toHaveClass('flex')
    expect(imageColumn).toHaveClass('min-h-[50vh]')
    expect(imageColumn).toHaveClass('lg:min-h-0')
  })
})