'use client'

import { useState, useEffect, useRef, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import '@annotorious/openseadragon/annotorious-openseadragon.css'
import { parseTEIXML, generateTEIXML } from '@/lib/tei-parser'
import { TEIDocument, TEIZone, TEILine } from '@/types/tei'
import { saveAs } from 'file-saver'

function HomeContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [teiDoc, setTeiDoc] = useState<TEIDocument | null>(null)
  const [currentPageIndex, setCurrentPageIndex] = useState(0)
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null)
  const [selectedLineId, setSelectedLineId] = useState<string | null>(null)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const viewerRef = useRef<any>(null)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const annotatorRef = useRef<any>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const textContainerRef = useRef<HTMLDivElement>(null)
  const [isDrawingEnabled, setIsDrawingEnabled] = useState(false)
  const [editingLineId, setEditingLineId] = useState<string | null>(null)
  const [editingText, setEditingText] = useState('')
  const [expandedLineId, setExpandedLineId] = useState<string | null>(null)
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null)
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null)
  const isProgrammaticUpdate = useRef(false)

  const currentPage = teiDoc?.pages[currentPageIndex]

  // Update URL when page changes
  useEffect(() => {
    if (teiDoc && currentPageIndex >= 0) {
      const params = new URLSearchParams(window.location.search)
      const currentPageParam = params.get('page')
      const newPageParam = (currentPageIndex + 1).toString()
      
      // Only update if the page parameter has actually changed
      if (currentPageParam !== newPageParam) {
        params.set('page', newPageParam)
        router.push(`?${params.toString()}`, { scroll: false })
      }
    }
  }, [currentPageIndex, teiDoc])

  // Load default TEI file on mount and handle URL params
  useEffect(() => {
    const loadDefaultFile = async () => {
      try {
        const response = await fetch('/177-03.xml')
        const text = await response.text()
        const doc = await parseTEIXML(text)
        setTeiDoc(doc)
        
        // Check for page parameter in URL
        const pageParam = searchParams.get('page')
        if (pageParam) {
          const pageIndex = parseInt(pageParam) - 1
          if (!isNaN(pageIndex) && pageIndex >= 0 && pageIndex < doc.pages.length) {
            setCurrentPageIndex(pageIndex)
          }
        }
      } catch (error) {
        console.error('Error loading default TEI file:', error)
      }
    }
    loadDefaultFile()
  }, [searchParams])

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
      let tileSource = currentPage.graphic?.url
      if (tileSource && typeof tileSource === 'string' && tileSource.includes('/full/full/0/default.jpg')) {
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
      viewer.addHandler('open', async () => {
        console.log('Viewer ready')
        
        // Wait for tile to be fully loaded
        viewer.addOnceHandler('tile-loaded', async () => {
          console.log('First tile loaded')
          
          // Dynamically import Annotorious
          const { createOSDAnnotator } = await import('@annotorious/openseadragon')
        
        // Create Annotorious instance with drawing disabled by default
        const anno = createOSDAnnotator(viewer, {
          drawingEnabled: false
        })

        annotatorRef.current = anno
        
        // Remove forced initialization to prevent issues
        
        // Set custom style function with proper annotation-based styling
        anno.setStyle(() => {
          // Base style for all annotations
          return {
            fill: 'rgba(255, 255, 0, 0.4)', // Yellow with better opacity
            stroke: '#ffff00',
            strokeWidth: 3
          }
        })
        
        // Ensure the annotator is ready
        console.log('Annotorious instance created:', anno)
        
        // Drawing mode is already enabled in constructor

        // Listen for annotation events
        anno.on('createAnnotation', (annotation: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
          console.log('Created annotation:', annotation)
          handleAnnotationCreate(annotation)
        })

        anno.on('updateAnnotation', (annotation: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
          console.log('Updated annotation:', annotation)
          handleAnnotationUpdate(annotation)
        })

        anno.on('deleteAnnotation', (annotation: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
          console.log('Deleted annotation:', annotation)
          handleAnnotationDelete(annotation)
        })

        anno.on('selectionChanged', (selected: any[]) => { // eslint-disable-line @typescript-eslint/no-explicit-any
          if (selected.length > 0) {
            setSelectedZoneId(selected[0].id)
          } else {
            setSelectedZoneId(null)
          }
        })

        // Load existing zones as annotations
        // Wait for Annotorious to be fully initialized
        setTimeout(() => {
            // Debug format for new annotations
            const debugHandler = (newAnno: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
              console.log('=== Working annotation format ===')
              console.log('Full annotation:', JSON.stringify(newAnno, null, 2))
              console.log('Geometry structure:', newAnno.target?.selector?.geometry)
            }
            anno.on('createAnnotation', debugHandler)
            
            loadZonesAsAnnotations()
            
            // Debug: Check annotations after loading
            setTimeout(() => {
              const annotations = anno.getAnnotations()
              console.log('Total annotations loaded:', annotations.length)
              console.log('Annotations:', annotations)
              
              // Check if annotation layer exists in DOM - try multiple selectors
              let annotationLayer = containerRef.current?.querySelector('.a9s-osd-annotationlayer')
              if (!annotationLayer) {
                annotationLayer = containerRef.current?.querySelector('.a9s-annotationlayer')
              }
              if (!annotationLayer) {
                annotationLayer = containerRef.current?.querySelector('[class*="annotationlayer"]')
              }
              if (!annotationLayer) {
                // Check for any SVG element in the container
                const allSvgs = containerRef.current?.querySelectorAll('svg')
                console.log('All SVG elements in container:', allSvgs?.length || 0)
                allSvgs?.forEach((svg, i) => {
                  console.log(`SVG ${i} class:`, svg.getAttribute('class'), 'parent class:', svg.parentElement?.getAttribute('class'))
                })
              }
              
              console.log('Annotation layer found:', !!annotationLayer)
              
              if (annotationLayer) {
                console.log('Annotation layer class:', annotationLayer.getAttribute('class'))
                console.log('Annotation layer style:', window.getComputedStyle(annotationLayer).cssText)
                
                // Check for SVG elements
                const svgElements = annotationLayer.querySelectorAll('svg')
                console.log('SVG elements found:', svgElements.length)
                
                // Check for annotation shapes
                const annotationShapes = annotationLayer.querySelectorAll('.a9s-annotation')
                console.log('Annotation shapes found:', annotationShapes.length)
                
                // Check for rect/polygon elements
                const rectElements = annotationLayer.querySelectorAll('rect, polygon, path')
                console.log('Shape elements found:', rectElements.length)
                
                if (rectElements.length > 0) {
                  rectElements.forEach((el, i) => {
                    console.log(`Shape ${i}:`, el.tagName, {
                      fill: el.getAttribute('fill'),
                      stroke: el.getAttribute('stroke'),
                      style: el.getAttribute('style'),
                      class: el.getAttribute('class')
                    })
                  })
                }
              }
              
              // Also check OpenSeadragon canvas
              const osdCanvas = containerRef.current?.querySelector('.openseadragon-canvas')
              console.log('OpenSeadragon canvas found:', !!osdCanvas)
              if (osdCanvas) {
                const childElements = osdCanvas.children
                console.log('Canvas children:', childElements.length)
                for (let i = 0; i < childElements.length; i++) {
                  const child = childElements[i]
                  console.log(`Child ${i}:`, child.tagName, child.className)
                  
                  // If it's the SVG element, check its contents
                  if (child.tagName === 'svg' || child.tagName === 'SVG') {
                    console.log(`SVG ${i} innerHTML:`, child.innerHTML)
                    console.log(`SVG ${i} children count:`, child.children.length)
                    
                    // Check for g elements
                    const gElements = child.querySelectorAll('g')
                    console.log(`SVG ${i} g elements:`, gElements.length)
                    
                    // Try to manually check what Annotorious is doing
                    const allElements = child.querySelectorAll('*')
                    console.log(`SVG ${i} all child elements:`, allElements.length)
                    allElements.forEach((el, j) => {
                      if (j < 5) { // Only log first 5 to avoid spam
                        console.log(`  Element ${j}:`, el.tagName, el.getAttribute('class'), el.getAttribute('id'))
                      }
                    })
                  }
                }
              }
              
              // Try rendering annotations manually after a delay
              setTimeout(() => {
                console.log('=== Attempting to refresh annotations ===')
                if (annotatorRef.current) {
                  const allAnnos = annotatorRef.current.getAnnotations()
                  console.log('Current annotations count:', allAnnos.length)
                  
                  // Try to re-render by toggling visibility
                  if (allAnnos.length > 0) {
                    annotatorRef.current.setVisible(false)
                    setTimeout(() => {
                      annotatorRef.current!.setVisible(true)
                      console.log('Toggled annotation visibility')
                    }, 100)
                  }
                }
              }, 1000)
            }, 500)
        }, 500)
        })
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
  }, [currentPageIndex, currentPage?.graphic?.url]) // eslint-disable-line react-hooks/exhaustive-deps

  const loadZonesAsAnnotations = () => {
    if (!annotatorRef.current || !currentPage) return

    // Clear existing annotations first
    annotatorRef.current.clearAnnotations()
    
    // Add zones as annotations using the format that works for new annotations
    currentPage.zones.forEach((zone, index) => {
      // Debug: Check raw zone coordinates
      console.log(`Zone ${zone.id} raw coordinates:`, {
        ulx: zone.ulx,
        uly: zone.uly,
        lrx: zone.lrx,
        lry: zone.lry,
        ulxType: typeof zone.ulx,
        ulyType: typeof zone.uly
      })
      
      // Ensure coordinates are valid numbers
      const x = Number(zone.ulx)
      const y = Number(zone.uly) 
      const width = Number(zone.lrx) - Number(zone.ulx)
      const height = Number(zone.lry) - Number(zone.uly)
      
      console.log(`Zone ${zone.id} calculated values:`, { x, y, width, height })
      
      if (isNaN(x) || isNaN(y) || isNaN(width) || isNaN(height)) {
        console.error('Invalid coordinates for zone:', zone.id, { x, y, width, height })
        return
      }
      
      if (width <= 0 || height <= 0) {
        console.error('Invalid dimensions for zone:', zone.id, { width, height })
        return
      }
      
      // Use the working format from test page
      const annotation = {
        id: zone.id,
        bodies: [{
          type: 'TextualBody',
          value: `${index + 1}`,
          purpose: 'tagging'
        }],
        target: {
          annotation: zone.id,
          selector: {
            type: 'RECTANGLE',
            geometry: {
              bounds: {
                minX: x,
                minY: y,
                maxX: x + width,
                maxY: y + height
              },
              x: x,
              y: y,
              w: width,  // Use 'w' instead of 'width'
              h: height  // Use 'h' instead of 'height'
            }
          },
          creator: {
            isGuest: true,
            id: 'system'
          },
          created: new Date().toISOString()
        }
      }
      
      console.log('Adding annotation for zone:', zone.id, annotation)
      
      try {
        annotatorRef.current!.addAnnotation(annotation)
        console.log('Successfully added annotation for zone:', zone.id)
      } catch (error) {
        console.error('Failed to add annotation for zone:', zone.id, error)
      }
    })
    
    // Log annotation count after adding all zones
    const allAnnotations = annotatorRef.current!.getAnnotations()
    console.log(`Total annotations after loading all zones: ${allAnnotations.length}`)
  }

  const handleAnnotationCreate = (annotation: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    if (!teiDoc || !currentPage) return

    // Skip if this is a programmatic update
    if (isProgrammaticUpdate.current) {
      isProgrammaticUpdate.current = false
      return
    }

    console.log('handleAnnotationCreate:', annotation)
    
    // Extract coordinates from the annotation
    const selector = annotation.target?.selector
    if (selector) {
      let ulx = 0, uly = 0, lrx = 0, lry = 0
      
      // Handle RECTANGLE type (Annotorious v3 format)
      if (selector.type === 'RECTANGLE' && selector.geometry) {
        const geom = selector.geometry
        ulx = Math.round(geom.x)
        uly = Math.round(geom.y)
        lrx = Math.round(geom.x + geom.w)
        lry = Math.round(geom.y + geom.h)
      }
      // Handle RectangleSelector format (legacy)
      else if (selector.type === 'RectangleSelector') {
        ulx = Math.round(selector.x)
        uly = Math.round(selector.y)
        lrx = Math.round(selector.x + selector.width)
        lry = Math.round(selector.y + selector.height)
      }
      // Handle W3C format (FragmentSelector)
      else if (selector.type === 'FragmentSelector' && selector.value) {
        const match = selector.value.match(/xywh=pixel:(\d+),(\d+),(\d+),(\d+)/)
        if (match) {
          const [, x, y, w, h] = match.map(Number)
          ulx = x
          uly = y
          lrx = x + w
          lry = y + h
        }
      }
      
      if (lrx > ulx && lry > uly) {
        const newZoneId = `zone-${Date.now()}`
        const newZone: TEIZone = {
          id: newZoneId,
          ulx,
          uly,
          lrx,
          lry
        }

        // Update the annotation ID to match the zone ID
        if (annotatorRef.current && annotation.id !== newZoneId) {
          // Remove the old annotation
          annotatorRef.current.removeAnnotation(annotation)
          
          // Add new annotation with correct ID
          const updatedAnnotation = {
            ...annotation,
            id: newZoneId,
            bodies: [{
              type: 'TextualBody',
              value: `${currentPage.zones.length + 1}`,
              purpose: 'tagging'
            }]
          }
          // Set flag to prevent re-processing this programmatic update
          isProgrammaticUpdate.current = true
          annotatorRef.current.addAnnotation(updatedAnnotation)
        }

        setTeiDoc(prevDoc => ({
          ...prevDoc!,
          pages: prevDoc!.pages.map((page, idx) => {
            if (idx !== currentPageIndex) return page
            return {
              ...page,
              zones: [...page.zones, newZone]
            }
          })
        }))
        
        console.log('Zone added to TEI document:', newZone)
        
        // Disable drawing mode after creating annotation
        if (annotatorRef.current && isDrawingEnabled) {
          annotatorRef.current.setDrawingEnabled(false)
          setIsDrawingEnabled(false)
          console.log('Drawing mode disabled after creating annotation')
        }
      }
    }
  }

  const handleAnnotationUpdate = (annotation: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    if (!teiDoc || !currentPage) return

    console.log('handleAnnotationUpdate:', annotation)
    
    // Extract coordinates from the annotation
    const selector = annotation.target?.selector
    if (selector) {
      let ulx = 0, uly = 0, lrx = 0, lry = 0
      
      // Handle RECTANGLE type (Annotorious v3 format)
      if (selector.type === 'RECTANGLE' && selector.geometry) {
        const geom = selector.geometry
        ulx = Math.round(geom.x)
        uly = Math.round(geom.y)
        lrx = Math.round(geom.x + geom.w)
        lry = Math.round(geom.y + geom.h)
      }
      // Handle RectangleSelector format (legacy)
      else if (selector.type === 'RectangleSelector') {
        ulx = Math.round(selector.x)
        uly = Math.round(selector.y)
        lrx = Math.round(selector.x + selector.width)
        lry = Math.round(selector.y + selector.height)
      }
      // Handle W3C format (FragmentSelector)
      else if (selector.type === 'FragmentSelector' && selector.value) {
        const match = selector.value.match(/xywh=pixel:(\d+),(\d+),(\d+),(\d+)/)
        if (match) {
          const [, x, y, w, h] = match.map(Number)
          ulx = x
          uly = y
          lrx = x + w
          lry = y + h
        }
      }
      
      if (lrx > ulx && lry > uly) {
        setTeiDoc(prevDoc => ({
          ...prevDoc!,
          pages: prevDoc!.pages.map((page, idx) => {
            if (idx !== currentPageIndex) return page
            return {
              ...page,
              zones: page.zones.map(zone => 
                zone.id === annotation.id 
                  ? { ...zone, ulx, uly, lrx, lry }
                  : zone
              )
            }
          })
        }))
        
        console.log('Zone updated in TEI document:', { id: annotation.id, ulx, uly, lrx, lry })
      }
    }
  }

  const handleAnnotationDelete = (annotation: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    if (!teiDoc || !currentPage) return

    setTeiDoc(prevDoc => ({
      ...prevDoc!,
      pages: prevDoc!.pages.map((page, idx) => {
        if (idx !== currentPageIndex) return page
        return {
          ...page,
          zones: page.zones.filter(zone => zone.id !== annotation.id)
        }
      })
    }))
    
    setSelectedZoneId(null)
    console.log('Zone deleted from TEI document:', annotation.id)
  }

  const handleLineClick = (line: TEILine) => {
    setSelectedLineId(line.corresp)
    // Find and select the corresponding zone
    const zoneId = line.corresp.replace('#', '')
    setSelectedZoneId(zoneId)
    
    // Select in Annotorious for highlight only (no pan)
    if (annotatorRef.current && currentPage) {
      const zone = currentPage.zones.find(z => z.id === zoneId)
      if (zone) {
        // Select the annotation for highlight
        annotatorRef.current.setSelected(zoneId)
      }
    }
  }

  const handleDeleteZone = () => {
    if (!annotatorRef.current || !selectedZoneId) return
    
    // Find the annotation and delete it
    const annotations = annotatorRef.current.getAnnotations()
    const annotationToDelete = annotations.find((a: any) => a.id === selectedZoneId) // eslint-disable-line @typescript-eslint/no-explicit-any
    if (annotationToDelete) {
      annotatorRef.current.removeAnnotation(annotationToDelete)
    }
  }

  const handleSaveLineEdit = (line: TEILine) => {
    if (!teiDoc || editingText === line.text) {
      setEditingLineId(null)
      return
    }

    setTeiDoc(prevDoc => ({
      ...prevDoc!,
      pages: prevDoc!.pages.map((page, pageIdx) => {
        if (pageIdx !== currentPageIndex) return page
        return {
          ...page,
          lines: page.lines.map(l => {
            // Handle lines with empty corresp by using line index
            const lineId = line.corresp || `LINE_INDEX_${page.lines.indexOf(line)}`
            const currentLineId = l.corresp || `LINE_INDEX_${page.lines.indexOf(l)}`
            return currentLineId === lineId
              ? { ...l, text: editingText }
              : l
          })
        }
      })
    }))
    
    setEditingLineId(null)
  }

  const handleAddNewLine = () => {
    if (!teiDoc || !currentPage) return

    const newLine: TEILine = {
      corresp: '',
      n: `${currentPage.n}.${currentPage.lines.length + 1}`,
      type: 'line',
      text: ''
    }

    // Set the expandedLineId for the new line
    const newLineKey = `${currentPageIndex}-${currentPage.lines.length}`
    setExpandedLineId(newLineKey)

    setTeiDoc(prevDoc => ({
      ...prevDoc!,
      pages: prevDoc!.pages.map((page, pageIdx) => {
        if (pageIdx !== currentPageIndex) return page
        return {
          ...page,
          lines: [...page.lines, newLine]
        }
      })
    }))

    // Scroll to the bottom after a short delay to allow DOM update
    setTimeout(() => {
      if (textContainerRef.current) {
        textContainerRef.current.scrollTop = textContainerRef.current.scrollHeight
      }
    }, 100)
  }


  const handleDeleteLine = (line: TEILine) => {
    if (!teiDoc || !confirm('Are you sure you want to delete this line?')) return

    // Close the edit form if it's open
    setExpandedLineId(null)

    setTeiDoc(prevDoc => ({
      ...prevDoc!,
      pages: prevDoc!.pages.map((page, pageIdx) => {
        if (pageIdx !== currentPageIndex) return page
        return {
          ...page,
          lines: page.lines.filter(l => {
            const lineId = line.corresp || `LINE_INDEX_${page.lines.indexOf(line)}`
            const currentLineId = l.corresp || `LINE_INDEX_${page.lines.indexOf(l)}`
            return currentLineId !== lineId
          })
        }
      })
    }))
  }


  const handleUpdateLineField = (lineIndex: number, updatedLine: TEILine) => {
    if (!teiDoc) return

    setTeiDoc(prevDoc => ({
      ...prevDoc!,
      pages: prevDoc!.pages.map((page, pageIdx) => {
        if (pageIdx !== currentPageIndex) return page
        return {
          ...page,
          lines: page.lines.map((l, idx) => {
            return idx === lineIndex ? updatedLine : l
          })
        }
      })
    }))
  }

  const handleDragStart = (e: React.DragEvent, index: number) => {
    setDraggedIndex(index)
    // Add visual feedback
    e.currentTarget.classList.add('opacity-50')
  }

  const handleDragEnd = (e: React.DragEvent) => {
    e.currentTarget.classList.remove('opacity-50')
    setDraggedIndex(null)
    setDragOverIndex(null)
  }

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault()
    if (draggedIndex === null || draggedIndex === index) return
    setDragOverIndex(index)
  }

  const handleDragLeave = () => {
    setDragOverIndex(null)
  }

  const handleDrop = (e: React.DragEvent, dropIndex: number) => {
    e.preventDefault()
    if (draggedIndex === null || draggedIndex === dropIndex) return

    if (!teiDoc || !currentPage) return

    // Update expandedLineId if the dragged line is expanded
    let newExpandedLineId = expandedLineId
    if (expandedLineId === `${currentPageIndex}-${draggedIndex}`) {
      newExpandedLineId = `${currentPageIndex}-${dropIndex}`
    } else if (expandedLineId) {
      // Adjust expandedLineId for other lines affected by the move
      const expandedIndex = parseInt(expandedLineId.split('-')[1])
      if (draggedIndex < dropIndex) {
        // Moving down
        if (expandedIndex > draggedIndex && expandedIndex <= dropIndex) {
          newExpandedLineId = `${currentPageIndex}-${expandedIndex - 1}`
        }
      } else {
        // Moving up
        if (expandedIndex >= dropIndex && expandedIndex < draggedIndex) {
          newExpandedLineId = `${currentPageIndex}-${expandedIndex + 1}`
        }
      }
    }
    setExpandedLineId(newExpandedLineId)

    setTeiDoc(prevDoc => ({
      ...prevDoc!,
      pages: prevDoc!.pages.map((page, pageIdx) => {
        if (pageIdx !== currentPageIndex) return page
        
        const newLines = [...page.lines]
        const [movedLine] = newLines.splice(draggedIndex, 1)
        newLines.splice(dropIndex, 0, movedLine)
        
        return {
          ...page,
          lines: newLines
        }
      })
    }))

    setDraggedIndex(null)
    setDragOverIndex(null)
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
      <div className="w-1/3 bg-white shadow-lg flex flex-col">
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
        <div ref={textContainerRef} className="flex-1 overflow-y-auto p-6">
          {currentPage ? (
            <div className="prose max-w-none">
              <div className="flex justify-between items-center mb-4">
                <h2 className="text-lg font-semibold">Page {currentPage.n}</h2>
                <button
                  onClick={handleAddNewLine}
                  className="px-3 py-1 text-sm bg-blue-600 text-white rounded hover:bg-blue-700"
                >
                  Add Line
                </button>
              </div>
              <div className="space-y-2">
                {currentPage.lines.map((line, index) => {
                  const lineKey = `${currentPageIndex}-${index}`
                  return (
                  <div
                    key={lineKey}
                    className={`p-2 rounded cursor-pointer transition-colors ${
                      selectedLineId === line.corresp 
                        ? 'bg-blue-100 border-l-4 border-blue-500' 
                        : 'hover:bg-gray-100'
                    } ${
                      dragOverIndex === index 
                        ? 'border-t-4 border-blue-400' 
                        : ''
                    }`}
                    draggable
                    onDragStart={(e) => handleDragStart(e, index)}
                    onDragEnd={handleDragEnd}
                    onDragOver={(e) => handleDragOver(e, index)}
                    onDragLeave={handleDragLeave}
                    onDrop={(e) => handleDrop(e, index)}
                    onClick={(e) => {
                      // Don't trigger click when form is expanded
                      if (expandedLineId === lineKey) {
                        return
                      }
                      // Don't trigger click when double-clicking
                      if (e.detail === 1) {
                        setTimeout(() => {
                          if (!editingLineId) {
                            handleLineClick(line)
                          }
                        }, 200)
                      }
                    }}
                  >
                    <div className="flex items-start space-x-2">
                      <div className="cursor-move text-gray-400 hover:text-gray-600 pt-0.5" title="Drag to reorder">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8h16M4 16h16" />
                        </svg>
                      </div>
                      <span className="text-xs text-gray-500 font-mono w-12">{line.n}</span>
                      <div className="flex-1">
                        {editingLineId === line.corresp ? (
                          <input
                            type="text"
                            value={editingText}
                            onChange={(e) => setEditingText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                handleSaveLineEdit(line)
                              } else if (e.key === 'Escape') {
                                setEditingLineId(null)
                              }
                            }}
                            onBlur={() => handleSaveLineEdit(line)}
                            className="w-full p-1 border rounded text-base"
                            autoFocus
                          />
                        ) : (
                          <p 
                            className="text-base leading-relaxed cursor-text"
                            onDoubleClick={() => {
                              setEditingLineId(line.corresp)
                              setEditingText(line.text)
                            }}
                          >
                            {line.text}
                          </p>
                        )}
                        <div className="mt-1 flex items-center gap-2 text-xs">
                          {line.subtype && (
                            <span className="text-gray-500 italic">({line.subtype})</span>
                          )}
                          <span className="text-gray-400">|</span>
                          <span className="text-gray-500">Type: {line.type}</span>
                          <span className="text-gray-400">|</span>
                          <span className="text-gray-500">Zone: {line.corresp || 'None'}</span>
                        </div>
                        
                        {/* Inline edit form */}
                        {expandedLineId === lineKey && (
                          <div 
                            className="mt-3 p-3 bg-gray-50 rounded border border-gray-200"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="mb-3">
                              <label className="block text-xs font-medium mb-1">Text</label>
                              <textarea
                                value={line.text}
                                onChange={(e) => {
                                  e.stopPropagation()
                                  const updatedLine = { ...line, text: e.target.value }
                                  handleUpdateLineField(index, updatedLine)
                                }}
                                className="w-full p-2 text-sm border rounded"
                                rows={2}
                                onClick={(e) => e.stopPropagation()}
                              />
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                              <div>
                                <label className="block text-xs font-medium mb-1">Type</label>
                                <input
                                  type="text"
                                  value={line.type}
                                  onChange={(e) => {
                                    e.stopPropagation()
                                    const updatedLine = { ...line, type: e.target.value }
                                    handleUpdateLineField(index, updatedLine)
                                  }}
                                  className="w-full p-1 text-sm border rounded"
                                  placeholder="e.g. line, heading, paragraph"
                                  onClick={(e) => e.stopPropagation()}
                                />
                              </div>
                              
                              <div>
                                <label className="block text-xs font-medium mb-1">Subtype</label>
                                <input
                                  type="text"
                                  value={line.subtype || ''}
                                  onChange={(e) => {
                                    e.stopPropagation()
                                    const updatedLine = { ...line, subtype: e.target.value }
                                    handleUpdateLineField(index, updatedLine)
                                  }}
                                  className="w-full p-1 text-sm border rounded"
                                  placeholder="Optional"
                                  onClick={(e) => e.stopPropagation()}
                                />
                              </div>
                              
                              <div>
                                <label className="block text-xs font-medium mb-1">Zone</label>
                                <select
                                  value={line.corresp}
                                  onChange={(e) => {
                                    e.stopPropagation()
                                    const updatedLine = { ...line, corresp: e.target.value }
                                    handleUpdateLineField(index, updatedLine)
                                  }}
                                  className="w-full p-1 text-sm border rounded"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <option value="">None</option>
                                  {currentPage?.zones.map((zone, idx) => (
                                    <option key={zone.id} value={`#${zone.id}`}>
                                      Zone {idx + 1}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              
                              <div>
                                <label className="block text-xs font-medium mb-1">Line #</label>
                                <input
                                  type="text"
                                  value={line.n}
                                  onChange={(e) => {
                                    e.stopPropagation()
                                    const updatedLine = { ...line, n: e.target.value }
                                    handleUpdateLineField(index, updatedLine)
                                  }}
                                  className="w-full p-1 text-sm border rounded"
                                  onClick={(e) => e.stopPropagation()}
                                />
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                      <div className="flex items-center space-x-1">
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            setExpandedLineId(expandedLineId === lineKey ? null : lineKey)
                          }}
                          className="p-1 text-blue-600 hover:bg-blue-100 rounded"
                          title={expandedLineId === lineKey ? "Close" : "Edit properties"}
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            {expandedLineId === lineKey ? (
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            ) : (
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                            )}
                          </svg>
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            handleDeleteLine(line)
                          }}
                          className="p-1 text-red-600 hover:bg-red-100 rounded"
                          title="Delete"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                        </button>
                      </div>
                    </div>
                  </div>
                )
                })}
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-center h-full text-gray-500">
              <p>Loading TEI document...</p>
            </div>
          )}
        </div>
      </div>

      {/* Middle column - Zones list */}
      <div className="w-1/6 bg-gray-100 border-r border-gray-300 flex flex-col">
        <div className="p-4 border-b">
          <h2 className="text-lg font-bold">Zones ({currentPage?.zones.length || 0})</h2>
        </div>
        <div className="flex-1 overflow-y-auto p-4">
          {currentPage?.zones ? (
            <div className="space-y-2">
              {currentPage.zones.map((zone, index) => (
                <div 
                  key={zone.id} 
                  className={`p-2 rounded cursor-pointer text-sm ${
                    selectedZoneId === zone.id ? 'bg-blue-100 border border-blue-300' : 'bg-white border border-gray-200 hover:bg-gray-50'
                  }`}
                  onClick={() => {
                    setSelectedZoneId(zone.id)
                    if (annotatorRef.current) {
                      // Select the annotation for highlight only (no pan)
                      annotatorRef.current.setSelected(zone.id)
                    }
                  }}
                >
                  <div className="font-medium text-xs mb-1">Zone {index + 1}</div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-sm text-gray-500">
              No zones yet. Draw on the image to create one.
            </div>
          )}
        </div>
      </div>

      {/* Right side - Image viewer */}
      <div className="flex-1 relative">
        <div className="absolute top-4 right-4 z-20">
          <button
            onClick={() => {
              if (annotatorRef.current) {
                // Toggle drawing mode
                const newMode = !isDrawingEnabled
                annotatorRef.current.setDrawingEnabled(newMode)
                setIsDrawingEnabled(newMode)
                console.log('Drawing mode:', newMode ? 'enabled' : 'disabled')
                
                // When disabling drawing mode, also disable selection to prevent accidental edits
                if (!newMode) {
                  annotatorRef.current.setSelected(null)
                }
              }
            }}
            className={`block mb-4 px-6 py-3 rounded-lg font-medium shadow-lg ${
              isDrawingEnabled 
                ? 'bg-green-600 text-white hover:bg-green-700' 
                : 'bg-white text-gray-700 border border-gray-300 hover:bg-gray-50'
            }`}
          >
            {isDrawingEnabled ? 'Stop Drawing' : 'Draw Rectangle'}
          </button>
          {selectedZoneId && (
            <button
              onClick={handleDeleteZone}
              className="block px-6 py-3 bg-red-600 text-white rounded-lg font-medium shadow-lg hover:bg-red-700"
            >
              Delete Zone
            </button>
          )}
        </div>


        
        {currentPage?.graphic?.url ? (
          <div 
            ref={containerRef}
            className="w-full h-full bg-gray-200"
            style={{ position: 'relative' }}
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

export default function Home() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center h-screen">Loading...</div>}>
      <HomeContent />
    </Suspense>
  )
}