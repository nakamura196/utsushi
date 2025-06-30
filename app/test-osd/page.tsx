'use client'

import { useEffect, useRef, useState } from 'react'
import { createOSDAnnotator } from '@annotorious/openseadragon'
import type { OpenSeadragonAnnotator, ImageAnnotation } from '@annotorious/openseadragon'
import '@annotorious/react/annotorious-react.css'

export default function TestOSD() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const viewerRef = useRef<any>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const annotatorRef = useRef<OpenSeadragonAnnotator | null>(null)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [infoJson, setInfoJson] = useState<any>(null)
  const [error, setError] = useState<string | null>(null)
  const [annotations, setAnnotations] = useState<ImageAnnotation[]>([])
  const [selectedAnnotation, setSelectedAnnotation] = useState<ImageAnnotation | null>(null)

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
        // y: 'Anonymous',
        // ajaxWithCredentials: false,
        // timeout: 30000,
        gestureSettingsMouse: {
          clickToZoom: false
        }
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

        // Create Annotorious instance
        const anno = createOSDAnnotator(viewer, {
          style: {
            fill: '#ffff0080',
            stroke: '#ffff00',
            strokeWidth: 2
          }
        })

        annotatorRef.current = anno

        // Listen for annotation events
        anno.on('createAnnotation', (annotation: ImageAnnotation) => {
          console.log('Created annotation:', annotation)
          setAnnotations(prev => [...prev, annotation])
        })

        anno.on('updateAnnotation', (annotation: ImageAnnotation) => {
          console.log('Updated annotation:', annotation)
          setAnnotations(prev => prev.map(a => a.id === annotation.id ? annotation : a))
        })

        anno.on('deleteAnnotation', (annotation: ImageAnnotation) => {
          console.log('Deleted annotation:', annotation)
          setAnnotations(prev => prev.filter(a => a.id !== annotation.id))
        })

        anno.on('selectionChanged', (selected: ImageAnnotation[]) => {
          setSelectedAnnotation(selected[0] || null)
        })
        
        // Load existing annotations from the XML after setting up listeners
        setTimeout(() => loadAnnotations(anno), 100)
      })

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      viewer.addHandler('open-failed', (event: any) => {
        console.error('Failed to load image:', event)
      })
    })

    return () => {
      if (annotatorRef.current) {
        annotatorRef.current.destroy()
        annotatorRef.current = null
      }
      if (viewerRef.current) {
        viewerRef.current.destroy()
        viewerRef.current = null
      }
    }
  }, [])

  const loadAnnotations = async (anno: OpenSeadragonAnnotator) => {
    try {
      const response = await fetch('/177-03.xml')
      const text = await response.text()
      
      // Parse XML to extract zones
      const parser = new DOMParser()
      const xmlDoc = parser.parseFromString(text, 'text/xml')
      const zones = xmlDoc.querySelectorAll('zone')
      
      Array.from(zones).forEach((zone, index) => {
        const ulx = parseInt(zone.getAttribute('ulx') || '0')
        const uly = parseInt(zone.getAttribute('uly') || '0')
        const lrx = parseInt(zone.getAttribute('lrx') || '0')
        const lry = parseInt(zone.getAttribute('lry') || '0')
        const xml_id = zone.getAttribute('xml:id') || `zone-${index}`
        
        // Try adding as a simple object without the @context
        const annotation = {
          id: xml_id,
          body: [{
            type: 'TextualBody',
            value: `Zone ${xml_id}`,
            purpose: 'commenting'
          }],
          target: {
            selector: {
              type: 'FragmentSelector',
              conformsTo: 'http://www.w3.org/TR/media-frags/',
              value: `xywh=pixel:${ulx},${uly},${lrx-ulx},${lry-uly}`
            }
          }
        }
        
        // Add the annotation - this will trigger the createAnnotation event
        anno.addAnnotation(annotation as any) // eslint-disable-line @typescript-eslint/no-explicit-any
      })
    } catch (error) {
      console.error('Error loading annotations:', error)
    }
  }

  const handleAnnotationClick = (id: string) => {
    if (annotatorRef.current) {
      const annotation = annotations.find(a => a.id === id)
      if (annotation) {
        annotatorRef.current.setSelected(id)
        annotatorRef.current.fitBounds(id, { padding: 50 })
      }
    }
  }

  return (
    <div className="w-full h-screen flex flex-col">
      <div className="p-4 bg-gray-100 border-b">
        <h1 className="text-xl font-bold">OpenSeadragon IIIF Test with Annotorious</h1>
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
            <p className="mt-2 text-blue-600">Draw rectangles on the image to create annotations!</p>
          </div>
        )}
      </div>
      <div className="flex-1 relative">
        {/* Annotation list */}
        <div className="absolute top-4 left-4 bg-white shadow-lg rounded p-4 max-w-xs z-10">
          <h2 className="text-lg font-bold mb-2">Annotations ({annotations.length})</h2>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {annotations.map((annotation) => (
              <div 
                key={annotation.id} 
                className={`p-2 rounded cursor-pointer ${selectedAnnotation?.id === annotation.id ? 'bg-blue-100' : 'bg-gray-50'}`}
                onClick={() => handleAnnotationClick(annotation.id)}
              >
                <div className="text-sm font-medium">{annotation.id}</div>
                {annotation.bodies?.map((body, idx) => (
                  <div key={idx} className="text-xs text-gray-600">
                    {body.value}
                  </div>
                ))}
              </div>
            ))}
          </div>
          {annotations.length === 0 && (
            <p className="text-sm text-gray-500">No annotations yet. Draw on the image to create one.</p>
          )}
        </div>
        
        <div 
          ref={containerRef}
          id="test-viewer"
          className="w-full h-full bg-gray-200"
        />
      </div>
    </div>
  )
}