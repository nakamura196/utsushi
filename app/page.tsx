'use client'

import { useState, useEffect, useRef } from 'react'
import { createOSDAnnotator } from '@annotorious/openseadragon'
import type { OpenSeadragonAnnotator, ImageAnnotation } from '@annotorious/openseadragon'
import '@annotorious/react/annotorious-react.css'
import { parseTEIXML, generateTEIXML } from '@/lib/tei-parser'
import { TEIDocument, TEIZone, TEILine } from '@/types/tei'
import { saveAs } from 'file-saver'

export default function Home() {
  const [teiDoc, setTeiDoc] = useState<TEIDocument | null>(null)
  const [currentPageIndex, setCurrentPageIndex] = useState(0)
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null)
  const [selectedLineId, setSelectedLineId] = useState<string | null>(null)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const viewerRef = useRef<any>(null)
  const annotatorRef = useRef<OpenSeadragonAnnotator | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const [showZones, setShowZones] = useState(true)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const currentPage = teiDoc?.pages[currentPageIndex]

  // Load default TEI file on mount
  useEffect(() => {
    const loadDefaultFile = async () => {
      try {
        const response = await fetch('/177-03.xml')
        const text = await response.text()
        const doc = await parseTEIXML(text)
        setTeiDoc(doc)
      } catch (error) {
        console.error('Error loading default TEI file:', error)
      }
    }
    loadDefaultFile()
  }, [])

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const text = await file.text()
    try {
      const doc = await parseTEIXML(text)
      setTeiDoc(doc)
      setCurrentPageIndex(0)
      setSelectedZoneId(null)
      setSelectedLineId(null)
    } catch (error) {
      console.error('Error parsing TEI/XML:', error)
      alert('Error parsing TEI/XML file')
    }
  }

  // Initialize OpenSeadragon viewer when page changes
  useEffect(() => {
    if (!containerRef.current || !currentPage?.graphic?.url) return

    // Clean up previous viewer
    if (annotatorRef.current) {
      annotatorRef.current.destroy()
      annotatorRef.current = null
    }
    if (viewerRef.current) {
      viewerRef.current.destroy()
      viewerRef.current = null
    }

    // Dynamically import OpenSeadragon
    import('openseadragon').then((OpenSeadragon) => {
      // Convert IIIF image URL to info.json URL if needed
      let tileSource = currentPage.graphic.url
      if (tileSource.includes('/full/full/0/default.jpg')) {
        tileSource = tileSource.replace('/full/full/0/default.jpg', '/info.json')
      }

      // Create new viewer
      const viewer = OpenSeadragon.default({
        element: containerRef.current!,
        prefixUrl: 'https://cdn.jsdelivr.net/npm/openseadragon@5.0/build/openseadragon/images/',
        tileSources: tileSource,
        showNavigator: true,
        navigatorPosition: 'BOTTOM_RIGHT',
        showRotationControl: true,
        animationTime: 0.5,
        minZoomLevel: 0.5,
        maxZoomLevel: 10,
        gestureSettingsMouse: {
          clickToZoom: false
        }
      })

      viewerRef.current = viewer

      // Setup Annotorious when viewer is ready
      viewer.addHandler('open', () => {
        console.log('Viewer ready')
        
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
          handleAnnotationCreate(annotation)
        })

        anno.on('updateAnnotation', (annotation: ImageAnnotation) => {
          console.log('Updated annotation:', annotation)
          handleAnnotationUpdate(annotation)
        })

        anno.on('deleteAnnotation', (annotation: ImageAnnotation) => {
          console.log('Deleted annotation:', annotation)
          handleAnnotationDelete(annotation)
        })

        anno.on('selectionChanged', (selected: ImageAnnotation[]) => {
          if (selected.length > 0) {
            setSelectedZoneId(selected[0].id)
          } else {
            setSelectedZoneId(null)
          }
        })

        // Load existing zones as annotations
        if (showZones) {
          loadZonesAsAnnotations()
        }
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
  }, [currentPage, currentPageIndex]) // eslint-disable-line react-hooks/exhaustive-deps

  // Toggle zones visibility
  useEffect(() => {
    if (!annotatorRef.current) return

    if (showZones) {
      loadZonesAsAnnotations()
    } else {
      // Clear all annotations
      annotatorRef.current.clearAnnotations()
    }
  }, [showZones]) // eslint-disable-line react-hooks/exhaustive-deps

  const loadZonesAsAnnotations = () => {
    if (!annotatorRef.current || !currentPage) return

    // Clear existing annotations first
    annotatorRef.current.clearAnnotations()
    
    // Add zones as annotations
    currentPage.zones.forEach(zone => {
      const annotation = {
        id: zone.id,
        body: [{
          type: 'TextualBody',
          value: `Zone ${zone.id}`,
          purpose: 'commenting'
        }],
        target: {
          selector: {
            type: 'FragmentSelector',
            conformsTo: 'http://www.w3.org/TR/media-frags/',
            value: `xywh=pixel:${zone.ulx},${zone.uly},${zone.lrx - zone.ulx},${zone.lry - zone.uly}`
          }
        }
      }
      
      annotatorRef.current!.addAnnotation(annotation as any) // eslint-disable-line @typescript-eslint/no-explicit-any
    })
  }

  const handleAnnotationCreate = (annotation: ImageAnnotation) => {
    if (!teiDoc || !currentPage) return

    // Extract coordinates from the annotation
    const selector = annotation.target.selector as any // eslint-disable-line @typescript-eslint/no-explicit-any
    if (selector.type === 'FragmentSelector' && selector.value) {
      const match = selector.value.match(/xywh=pixel:(\d+),(\d+),(\d+),(\d+)/)
      if (match) {
        const [, x, y, w, h] = match.map(Number)
        const newZone: TEIZone = {
          id: annotation.id,
          ulx: x,
          uly: y,
          lrx: x + w,
          lry: y + h
        }

        setTeiDoc({
          ...teiDoc,
          pages: teiDoc.pages.map((page, idx) => {
            if (idx !== currentPageIndex) return page
            return {
              ...page,
              zones: [...page.zones, newZone]
            }
          })
        })
      }
    }
  }

  const handleAnnotationUpdate = (annotation: ImageAnnotation) => {
    if (!teiDoc || !currentPage) return

    // Extract coordinates from the annotation
    const selector = annotation.target.selector as any // eslint-disable-line @typescript-eslint/no-explicit-any
    if (selector.type === 'FragmentSelector' && selector.value) {
      const match = selector.value.match(/xywh=pixel:(\d+),(\d+),(\d+),(\d+)/)
      if (match) {
        const [, x, y, w, h] = match.map(Number)
        
        setTeiDoc({
          ...teiDoc,
          pages: teiDoc.pages.map((page, idx) => {
            if (idx !== currentPageIndex) return page
            return {
              ...page,
              zones: page.zones.map(zone => 
                zone.id === annotation.id 
                  ? { ...zone, ulx: x, uly: y, lrx: x + w, lry: y + h }
                  : zone
              )
            }
          })
        })
      }
    }
  }

  const handleAnnotationDelete = (annotation: ImageAnnotation) => {
    if (!teiDoc || !currentPage) return

    setTeiDoc({
      ...teiDoc,
      pages: teiDoc.pages.map((page, idx) => {
        if (idx !== currentPageIndex) return page
        return {
          ...page,
          zones: page.zones.filter(zone => zone.id !== annotation.id)
        }
      })
    })
    
    setSelectedZoneId(null)
  }

  const handleLineClick = (line: TEILine) => {
    setSelectedLineId(line.corresp)
    // Find and select the corresponding zone
    const zoneId = line.corresp.replace('#', '')
    setSelectedZoneId(zoneId)
    
    // Select in Annotorious and pan to zone
    if (annotatorRef.current && currentPage) {
      const zone = currentPage.zones.find(z => z.id === zoneId)
      if (zone) {
        annotatorRef.current.setSelected(zoneId)
        annotatorRef.current.fitBounds(zoneId, { padding: 50 })
      }
    }
  }

  const handleDeleteZone = () => {
    if (!annotatorRef.current || !selectedZoneId) return
    
    // Find the annotation and delete it
    const annotations = annotatorRef.current.getAnnotations()
    const annotationToDelete = annotations.find((a: ImageAnnotation) => a.id === selectedZoneId)
    if (annotationToDelete) {
      annotatorRef.current.removeAnnotation(annotationToDelete)
    }
  }

  const handleSave = () => {
    if (!teiDoc) return
    
    const xml = generateTEIXML(teiDoc)
    const blob = new Blob([xml], { type: 'text/xml;charset=utf-8' })
    saveAs(blob, 'edited-tei.xml')
  }

  return (
    <div className="flex h-screen bg-gray-50">
      {/* Left side - Text content */}
      <div className="w-1/2 bg-white shadow-lg flex flex-col">
        <div className="p-4 border-b flex items-center justify-between">
          <h1 className="text-xl font-bold">TEI Text</h1>
          <div className="flex items-center space-x-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xml"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              className="px-3 py-1 text-sm bg-blue-600 text-white rounded hover:bg-blue-700"
            >
              Load XML
            </button>
            {teiDoc && (
              <button
                onClick={handleSave}
                className="px-3 py-1 text-sm bg-green-600 text-white rounded hover:bg-green-700"
              >
                Save XML
              </button>
            )}
          </div>
        </div>

        {/* Page navigation */}
        {teiDoc && (
          <div className="p-4 border-b bg-gray-50">
            <div className="flex items-center justify-between">
              <button
                onClick={() => setCurrentPageIndex(Math.max(0, currentPageIndex - 1))}
                disabled={currentPageIndex === 0}
                className="px-3 py-1 bg-gray-200 rounded disabled:opacity-50"
              >
                Previous
              </button>
              <span className="text-sm font-medium">
                Page {currentPageIndex + 1} / {teiDoc.pages.length}
              </span>
              <button
                onClick={() => setCurrentPageIndex(Math.min(teiDoc.pages.length - 1, currentPageIndex + 1))}
                disabled={currentPageIndex === teiDoc.pages.length - 1}
                className="px-3 py-1 bg-gray-200 rounded disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        )}

        {/* Text content */}
        <div className="flex-1 overflow-y-auto p-6">
          {currentPage ? (
            <div className="prose max-w-none">
              <h2 className="text-lg font-semibold mb-4">Page {currentPage.n}</h2>
              <div className="space-y-2">
                {currentPage.lines.map((line, index) => (
                  <div
                    key={`${line.corresp}-${index}`}
                    className={`p-2 rounded cursor-pointer transition-colors ${
                      selectedLineId === line.corresp 
                        ? 'bg-blue-100 border-l-4 border-blue-500' 
                        : 'hover:bg-gray-100'
                    }`}
                    onClick={() => handleLineClick(line)}
                  >
                    <div className="flex items-start space-x-2">
                      <span className="text-xs text-gray-500 font-mono w-12">{line.n}</span>
                      <div className="flex-1">
                        <p className="text-base leading-relaxed">{line.text}</p>
                        {line.subtype && (
                          <span className="text-xs text-gray-500 italic">({line.subtype})</span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-center h-full text-gray-500">
              <p>Loading TEI document...</p>
            </div>
          )}
        </div>
      </div>

      {/* Right side - Image viewer */}
      <div className="flex-1 relative">
        <div className="absolute top-4 right-4 z-20 space-y-2">
          <button
            onClick={() => setShowZones(!showZones)}
            className={`px-4 py-2 rounded ${
              showZones 
                ? 'bg-blue-600 text-white' 
                : 'bg-white text-gray-700 border border-gray-300'
            }`}
          >
            {showZones ? 'Hide Zones' : 'Show Zones'}
          </button>
          {showZones && selectedZoneId && (
            <button
              onClick={handleDeleteZone}
              className="px-4 py-2 bg-red-600 text-white rounded hover:bg-red-700"
            >
              Delete Zone
            </button>
          )}
        </div>

        {/* Zone list */}
        {showZones && (
          <div className="absolute top-4 left-4 bg-white shadow-lg rounded p-4 max-w-xs z-10">
            <h2 className="text-lg font-bold mb-2">Zones ({currentPage?.zones.length || 0})</h2>
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {currentPage?.zones.map((zone) => (
                <div 
                  key={zone.id} 
                  className={`p-2 rounded cursor-pointer ${selectedZoneId === zone.id ? 'bg-blue-100' : 'bg-gray-50'}`}
                  onClick={() => {
                    setSelectedZoneId(zone.id)
                    if (annotatorRef.current) {
                      annotatorRef.current.setSelected(zone.id)
                      annotatorRef.current.fitBounds(zone.id, { padding: 50 })
                    }
                  }}
                >
                  <div className="text-sm font-medium">{zone.id}</div>
                  <div className="text-xs text-gray-600">
                    {zone.ulx},{zone.uly} → {zone.lrx},{zone.lry}
                  </div>
                </div>
              ))}
            </div>
            {(!currentPage?.zones || currentPage.zones.length === 0) && (
              <p className="text-sm text-gray-500">No zones yet. Draw on the image to create one.</p>
            )}
          </div>
        )}
        
        {currentPage?.graphic?.url ? (
          <div 
            ref={containerRef}
            className="w-full h-full bg-gray-200"
          />
        ) : (
          <div className="flex items-center justify-center h-full bg-gray-100 text-gray-500">
            <p>No image available for this page</p>
          </div>
        )}
      </div>
    </div>
  )
}