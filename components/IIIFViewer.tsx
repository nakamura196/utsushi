'use client'

import { useEffect, useRef } from 'react'

interface IIIFViewerProps {
  imageUrl: string
  id?: string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onViewerReady?: (viewer: any) => void
}

export default function IIIFViewer({ imageUrl, id = 'openseadragon-viewer', onViewerReady }: IIIFViewerProps) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const viewerRef = useRef<any>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!containerRef.current || !imageUrl) return

    // Dynamically import OpenSeadragon to avoid SSR issues
    import('openseadragon').then((OpenSeadragon) => {
      try {
        // Clean up previous viewer
        if (viewerRef.current) {
          viewerRef.current.destroy()
          viewerRef.current = null
        }

        // Convert IIIF image URL to info.json URL if needed
        let tileSource = imageUrl
        if (imageUrl.includes('/full/full/0/default.jpg')) {
          tileSource = imageUrl.replace('/full/full/0/default.jpg', '/info.json')
          console.log('Converting to IIIF info.json:', tileSource)
        }
        
        // Create new viewer
        const viewer = OpenSeadragon.default({
      id: id,
      element: containerRef.current!,
      prefixUrl: 'https://cdn.jsdelivr.net/npm/openseadragon@5.0/build/openseadragon/images/',
      tileSources: tileSource,
      showNavigator: true,
      navigatorPosition: 'BOTTOM_RIGHT',
      showRotationControl: true,
      showFullPageControl: false,
      animationTime: 0.5,
      minZoomLevel: 0.5,
      maxZoomLevel: 10,
      zoomPerClick: 2,
      zoomPerScroll: 1.2,
      constrainDuringPan: true,
      crossOriginPolicy: 'Anonymous',
      ajaxWithCredentials: false
      })

      viewerRef.current = viewer

      if (onViewerReady) {
        viewer.addOnceHandler('open', () => {
          onViewerReady(viewer)
        })
      }
      
      } catch (error) {
        console.error('Error creating OpenSeadragon viewer:', error)
      }
    }).catch(error => {
      console.error('Error importing OpenSeadragon:', error)
    })

    return () => {
      if (viewerRef.current) {
        try {
          viewerRef.current.destroy()
        } catch (error) {
          console.error('Error destroying viewer:', error)
        }
        viewerRef.current = null
      }
    }
  }, [imageUrl, id, onViewerReady])

  return (
    <div 
      ref={containerRef}
      id={id}
      className="w-full h-full bg-gray-100 relative"
    />
  )
}