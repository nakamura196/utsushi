'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import IIIFViewer from '@/components/IIIFViewer'
import { parseTEIXML, generateTEIXML } from '@/lib/tei-parser'
import { TEIDocument, TEIZone, TEILine } from '@/types/tei'
import { saveAs } from 'file-saver'

export default function Home() {
  const [teiDoc, setTeiDoc] = useState<TEIDocument | null>(null)
  const [currentPageIndex, setCurrentPageIndex] = useState(0)
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null)
  const [selectedLineId, setSelectedLineId] = useState<string | null>(null)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [viewer, setViewer] = useState<any>(null)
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

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const handleViewerReady = useCallback((v: any) => {
    console.log('Viewer ready:', v)
    console.log('Current page zones:', currentPage?.zones)
    setViewer(v)
  }, [currentPage])

  // Handle show/hide zones
  useEffect(() => {
    if (!viewer || !currentPage?.zones) return
    
    currentPage.zones.forEach(zone => {
      const overlay = document.getElementById(`overlay-${zone.id}`)
      if (overlay) {
        overlay.style.display = showZones ? 'block' : 'none'
      }
    })
  }, [viewer, currentPage, showZones])
  
  // Update overlays when page changes
  useEffect(() => {
    if (!viewer || !currentPage?.zones) return
    
    // Clear existing overlays
    viewer.clearOverlays()
    
    // Add new overlays for current page
    const tiledImage = viewer.world.getItemAt(0)
    if (!tiledImage) return
    
    // Get image dimensions
    const imageSize = tiledImage.getContentSize()
    console.log('Image dimensions from IIIF:', { width: imageSize.x, height: imageSize.y })
    
    currentPage.zones.forEach(zone => {
      console.log(`Adding zone ${zone.id}:`, { ulx: zone.ulx, uly: zone.uly, lrx: zone.lrx, lry: zone.lry })
      
      // Convert pixel coordinates to viewport coordinates
      const rect = tiledImage.imageToViewportRectangle(
        zone.ulx,
        zone.uly,
        zone.lrx - zone.ulx,
        zone.lry - zone.uly
      )
      
      console.log(`Zone ${zone.id} viewport rect:`, rect)
      
      const overlay = document.createElement('div')
      overlay.id = `overlay-${zone.id}`
      overlay.className = 'zone-overlay'
      overlay.style.border = zone.id === selectedZoneId ? '2px solid #3b82f6' : '2px solid #10b981'
      overlay.style.backgroundColor = zone.id === selectedZoneId ? 'rgba(59, 130, 246, 0.3)' : 'rgba(16, 185, 129, 0.3)'
      overlay.style.cursor = 'pointer'
      overlay.style.pointerEvents = 'auto'
      overlay.style.display = showZones ? 'block' : 'none'
      
      // Add click handler
      overlay.onclick = () => {
        setSelectedZoneId(zone.id)
      }
      
      viewer.addOverlay({
        element: overlay,
        location: rect
      })
    })
  }, [viewer, currentPageIndex, currentPage, showZones, selectedZoneId])

  const handleLineClick = (line: TEILine) => {
    setSelectedLineId(line.corresp)
    // Find and select the corresponding zone
    const zoneId = line.corresp.replace('#', '')
    setSelectedZoneId(zoneId)
    
    // Optionally, pan the viewer to show the zone
    if (viewer && currentPage) {
      const zone = currentPage.zones.find(z => z.id === zoneId)
      if (zone) {
        const centerX = (zone.ulx + zone.lrx) / 2
        const centerY = (zone.uly + zone.lry) / 2
        const viewportPoint = viewer.viewport.imageToViewportCoordinates(centerX, centerY)
        viewer.viewport.panTo(viewportPoint)
      }
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const handleZoneUpdate = (zoneId: string, updates: Partial<TEIZone>) => {
    if (!teiDoc || !currentPage) return

    setTeiDoc({
      ...teiDoc,
      pages: teiDoc.pages.map((page, idx) => {
        if (idx !== currentPageIndex) return page
        return {
          ...page,
          zones: page.zones.map(zone => 
            zone.id === zoneId ? { ...zone, ...updates } : zone
          )
        }
      })
    })
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const handleZoneCreate = (zone: Omit<TEIZone, 'id'>) => {
    if (!teiDoc || !currentPage) return

    const newZoneId = `zone-${currentPageIndex}-${currentPage.zones.length}`
    const newZone: TEIZone = { ...zone, id: newZoneId }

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
    
    setSelectedZoneId(newZoneId)
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const handleZoneDelete = (zoneId: string) => {
    if (!teiDoc || !currentPage) return

    setTeiDoc({
      ...teiDoc,
      pages: teiDoc.pages.map((page, idx) => {
        if (idx !== currentPageIndex) return page
        return {
          ...page,
          zones: page.zones.filter(zone => zone.id !== zoneId)
        }
      })
    })
    
    setSelectedZoneId(null)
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
        <div className="absolute top-4 right-4 z-20">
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
        </div>
        
        {currentPage?.graphic?.url ? (
          <div className="relative w-full h-full">
            <IIIFViewer
              imageUrl={currentPage.graphic.url}
              onViewerReady={handleViewerReady}
            />
          </div>
        ) : (
          <div className="flex items-center justify-center h-full bg-gray-100 text-gray-500">
            <p>No image available for this page</p>
          </div>
        )}
      </div>
    </div>
  )
}