'use client'

import { useEffect, useRef, useState } from 'react'

export default function TestOSD() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const viewerRef = useRef<any>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [infoJson, setInfoJson] = useState<any>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    // First, try to fetch the info.json directly
    const infoJsonUrl = 'https://img.toyobunko-lab.jp/iiif/kaken/21H04345/u-renja/177_03/177_03_0001.tif/info.json'
    
    fetch(infoJsonUrl)
      .then(response => {
        console.log('Info.json response status:', response.status)
        console.log('Info.json response headers:', response.headers)
        return response.json()
      })
      .then(data => {
        console.log('Info.json data:', data)
        setInfoJson(data)
      })
      .catch(err => {
        console.error('Failed to fetch info.json:', err)
        setError(err.toString())
      })
  }, [])

  useEffect(() => {
    if (!containerRef.current) return

    // Dynamically import OpenSeadragon
    import('openseadragon').then((OpenSeadragon) => {
      // Clean up previous viewer
      if (viewerRef.current) {
        viewerRef.current.destroy()
      }

      // Create new viewer with IIIF info.json
      const viewer = OpenSeadragon.default({
        id: 'test-viewer',
        element: containerRef.current!,
        prefixUrl: 'https://cdn.jsdelivr.net/npm/openseadragon@5.0/build/openseadragon/images/',
        tileSources: 'https://img.toyobunko-lab.jp/iiif/kaken/21H04345/u-renja/177_03/177_03_0001.tif/info.json',
        showNavigator: true,
        navigatorPosition: 'BOTTOM_RIGHT',
        showRotationControl: true,
        animationTime: 0.5,
        minZoomLevel: 0.5,
        maxZoomLevel: 10,
        crossOriginPolicy: 'Anonymous',
        ajaxWithCredentials: false,
        timeout: 30000
      })

      viewerRef.current = viewer

      // Log when the image is loaded
      viewer.addHandler('open', () => {
        console.log('Image loaded successfully')
        const tiledImage = viewer.world.getItemAt(0)
        if (tiledImage) {
          const size = tiledImage.getContentSize()
          console.log('Image dimensions:', { width: size.x, height: size.y })
          console.log('Image bounds:', tiledImage.getBounds())
          
          // Get the actual source
          console.log('Source:', tiledImage.source)
        }
      })

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      viewer.addHandler('open-failed', (event: any) => {
        console.error('Failed to load image:', event)
      })
      
      // Add tile load handlers
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      viewer.addHandler('tile-load-failed', (event: any) => {
        console.error('Tile load failed:', event.tile, event.message)
      })
      
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      viewer.addHandler('tile-loaded', (event: any) => {
        console.log('Tile loaded:', event.tile.url)
      })
      
      // Add more debugging
      viewer.addHandler('tile-drawing', () => {
        console.log('Drawing tiles...')
      })
    })

    return () => {
      if (viewerRef.current) {
        viewerRef.current.destroy()
        viewerRef.current = null
      }
    }
  }, [])

  return (
    <div className="w-full h-screen flex flex-col">
      <div className="p-4 bg-gray-100 border-b">
        <h1 className="text-xl font-bold">OpenSeadragon IIIF Test</h1>
        <p className="text-sm text-gray-600">
          Loading: https://img.toyobunko-lab.jp/iiif/kaken/21H04345/u-renja/177_03/177_03_0001.tif/info.json
        </p>
        {error && (
          <p className="text-sm text-red-600 mt-2">Error: {error}</p>
        )}
        {infoJson && (
          <div className="mt-2 text-xs">
            <p>Width: {infoJson.width} px</p>
            <p>Height: {infoJson.height} px</p>
            <p>Profile: {Array.isArray(infoJson.profile) ? infoJson.profile[0] : infoJson.profile}</p>
          </div>
        )}
      </div>
      <div 
        ref={containerRef}
        id="test-viewer"
        className="flex-1 bg-gray-200"
      />
    </div>
  )
}