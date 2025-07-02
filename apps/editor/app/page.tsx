'use client'

import { useState, useEffect, useRef, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import '@annotorious/openseadragon/annotorious-openseadragon.css'
import { parseTEIXML, generateTEIXML } from '@/lib/tei-parser'
import { TEIDocument, TEIZone, TEILine } from '@/types/tei'
import { saveAs } from 'file-saver'
import { useSession } from 'next-auth/react'
import { Header } from '@/components/layout/Header'
import { Footer } from '@/components/layout/Footer'

function HomeContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { data: session } = useSession()
  const [teiDoc, setTeiDoc] = useState<TEIDocument | null>(null)
  const [currentPageIndex, setCurrentPageIndex] = useState(0)
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null)
  const [selectedLineId, setSelectedLineId] = useState<string | null>(null)
  const [currentGitHubFile, setCurrentGitHubFile] = useState<{
    owner: string
    repo: string
    path: string
  } | null>(null)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const viewerRef = useRef<any>(null)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const annotatorRef = useRef<any>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const textContainerRef = useRef<HTMLDivElement>(null)
  const [isDrawingEnabled, setIsDrawingEnabled] = useState(false)
  const [editingLineId, setEditingLineId] = useState<string | null>(null)
  const [editingText, setEditingText] = useState('')
  const [expandedLineId, setExpandedLineId] = useState<string | null>(null)
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null)
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null)
  const [isInitialLoadComplete, setIsInitialLoadComplete] = useState(false)
  const [isSavingToGitHub, setIsSavingToGitHub] = useState(false)
  const isProcessingAnnotation = useRef(false)

  const currentPage = teiDoc?.pages[currentPageIndex]

  // Update URL when page or GitHub file changes
  useEffect(() => {
    if (teiDoc && currentPageIndex >= 0 && isInitialLoadComplete) {
      const params = new URLSearchParams(window.location.search)
      const currentPageParam = params.get('page')
      const newPageParam = (currentPageIndex + 1).toString()
      
      let shouldUpdate = false
      
      // Update page parameter only if changed
      if (currentPageParam !== newPageParam) {
        params.set('page', newPageParam)
        shouldUpdate = true
      }
      
      // Update GitHub file parameters only if changed
      if (currentGitHubFile) {
        const currentOwner = params.get('gh_owner')
        const currentRepo = params.get('gh_repo')
        const currentPath = params.get('gh_path')
        
        if (currentOwner !== currentGitHubFile.owner || 
            currentRepo !== currentGitHubFile.repo || 
            currentPath !== currentGitHubFile.path) {
          params.set('gh_owner', currentGitHubFile.owner)
          params.set('gh_repo', currentGitHubFile.repo)
          params.set('gh_path', currentGitHubFile.path)
          shouldUpdate = true
        }
      } else {
        if (params.has('gh_owner') || params.has('gh_repo') || params.has('gh_path')) {
          params.delete('gh_owner')
          params.delete('gh_repo')
          params.delete('gh_path')
          shouldUpdate = true
        }
      }
      
      // Only update URL if something actually changed
      if (shouldUpdate) {
        router.push(`?${params.toString()}`, { scroll: false })
      }
    }
  }, [currentPageIndex, teiDoc, currentGitHubFile, router, isInitialLoadComplete])

  // Load file on mount and handle URL params
  useEffect(() => {
    const loadFromURL = async () => {
      // Check for GitHub file parameters in URL
      const ghOwner = searchParams.get('gh_owner')
      const ghRepo = searchParams.get('gh_repo')
      const ghPath = searchParams.get('gh_path')
      
      // Skip if we've already attempted to load this file
      if (isInitialLoadComplete && 
          currentGitHubFile && 
          currentGitHubFile.owner === ghOwner && 
          currentGitHubFile.repo === ghRepo && 
          currentGitHubFile.path === ghPath) {
        return
      }
      
      if (ghOwner && ghRepo && ghPath && session) {
        // Load GitHub file
        try {
          const response = await fetch(
            `/api/github/files?owner=${ghOwner}&repo=${ghRepo}&path=${ghPath}`
          )
          if (response.ok) {
            const data = await response.json()
            if (data.type === 'file') {
              const content = Buffer.from(data.content.content, 'base64').toString('utf-8')
              const doc = await parseTEIXML(content)
              setTeiDoc(doc)
              setCurrentGitHubFile({ owner: ghOwner, repo: ghRepo, path: ghPath })
              
              // Check for page parameter
              const pageParam = searchParams.get('page')
              if (pageParam) {
                const pageIndex = parseInt(pageParam) - 1
                if (!isNaN(pageIndex) && pageIndex >= 0 && pageIndex < doc.pages.length) {
                  setCurrentPageIndex(pageIndex)
                }
              }
              setIsInitialLoadComplete(true)
              return
            }
          }
        } catch (error) {
          console.error('Error loading GitHub file from URL:', error)
        }
      }
      
      // No default file loading - just set initial load complete
      setIsInitialLoadComplete(true)
    }
    
    loadFromURL()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, session])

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

  const handleGitHubFileSelect = async (owner: string, repo: string, path: string, content: string) => {
    try {
      const doc = await parseTEIXML(content)
      setTeiDoc(doc)
      setCurrentPageIndex(0)
      setSelectedZoneId(null)
      setSelectedLineId(null)
      setCurrentGitHubFile({ owner, repo, path })
    } catch (error) {
      console.error('Error parsing TEI/XML:', error)
      alert('Error parsing TEI/XML file from GitHub')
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
        
        // Wait for tile to be fully loaded
        viewer.addOnceHandler('tile-loaded', async () => {
          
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
        
        
        // Drawing mode is already enabled in constructor

        // Listen for annotation events
        anno.on('createAnnotation', (annotation: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
          handleAnnotationCreate(annotation)
        })

        anno.on('updateAnnotation', (annotation: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
          handleAnnotationUpdate(annotation)
        })

        anno.on('deleteAnnotation', (annotation: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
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
            loadZonesAsAnnotations()
            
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
      // Ensure coordinates are valid numbers
      const x = Number(zone.ulx)
      const y = Number(zone.uly) 
      const width = Number(zone.lrx) - Number(zone.ulx)
      const height = Number(zone.lry) - Number(zone.uly)
      
      if (isNaN(x) || isNaN(y) || isNaN(width) || isNaN(height)) {
        return
      }
      
      if (width <= 0 || height <= 0) {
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
      
      try {
        annotatorRef.current!.addAnnotation(annotation)
      } catch {
      } 
    })
  }

  const handleAnnotationCreate = (annotation: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    if (!teiDoc || !currentPage) return

    // Prevent re-entry while processing
    if (isProcessingAnnotation.current) {
      return
    }

    isProcessingAnnotation.current = true
    
    try {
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
          // Always generate a new zone- prefixed ID
          // Find the next available zone number efficiently
          let maxNumber = 0
          for (const zone of currentPage.zones) {
            if (zone.id.startsWith('zone-')) {
              const numPart = zone.id.slice(5) // Remove 'zone-' prefix
              const num = parseInt(numPart, 10)
              if (!isNaN(num) && num > maxNumber) {
                maxNumber = num
              }
            }
          }
          
          const nextNumber = maxNumber + 1
          
          const zoneId = `zone-${nextNumber}`
          
          const newZone: TEIZone = {
            id: zoneId,
            ulx,
            uly,
            lrx,
            lry
          }

          // Add zone to TEI document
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
          
          // Immediately clear selection and disable drawing mode
          if (annotatorRef.current) {
            // Clear selection first to prevent UI flashing
            annotatorRef.current.setSelected(null)
            // Disable drawing mode
            annotatorRef.current.setDrawingEnabled(false)
            setIsDrawingEnabled(false)
            
            // Update annotation with zone ID and body
            const updatedAnnotation = {
              ...annotation,
              id: zoneId,
              bodies: [{
                type: 'TextualBody',
                value: `${currentPage.zones.length + 1}`,
                purpose: 'tagging'
              }]
            }
            annotatorRef.current.updateAnnotation(annotation, updatedAnnotation)
          }
        }
      }
    } catch (error) {
      console.error('Error creating annotation:', error)
    } finally {
      // Always reset the processing flag, even if an error occurs
      isProcessingAnnotation.current = false
    }
  }

  const handleAnnotationUpdate = (annotation: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    if (!teiDoc || !currentPage) return
    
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

  const handlePageChange = (newPageIndex: number) => {
    // Save any pending line edits before changing page
    if (editingLineId && currentPage) {
      const editingLine = currentPage.lines.find(l => l.corresp === editingLineId)
      if (editingLine) {
        handleSaveLineEdit(editingLine)
      }
    }
    
    // Clear editing states
    setEditingLineId(null)
    setEditingText('')
    setExpandedLineId(null)
    
    // Change page
    setCurrentPageIndex(newPageIndex)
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
    
    // Generate timestamp for filename
    const now = new Date()
    const timestamp = now.getFullYear() +
      String(now.getMonth() + 1).padStart(2, '0') +
      String(now.getDate()).padStart(2, '0') +
      '_' +
      String(now.getHours()).padStart(2, '0') +
      String(now.getMinutes()).padStart(2, '0') +
      String(now.getSeconds()).padStart(2, '0')
    
    const filename = currentGitHubFile 
      ? `${currentGitHubFile.path.replace('.xml', '')}_${timestamp}.xml`
      : `edited-tei_${timestamp}.xml`
    
    saveAs(blob, filename)
  }

  const handleGitHubSave = async () => {
    if (!teiDoc || !currentGitHubFile || !session) return
    
    setIsSavingToGitHub(true)
    const xml = generateTEIXML(teiDoc)
    
    try {
      // First, get the current file to obtain its SHA
      const getResponse = await fetch(
        `/api/github/files?owner=${currentGitHubFile.owner}&repo=${currentGitHubFile.repo}&path=${currentGitHubFile.path}`
      )
      
      if (!getResponse.ok) {
        throw new Error('Failed to get current file information')
      }
      
      const fileData = await getResponse.json()
      const currentSha = fileData.content?.sha
      
      // Now save with the SHA
      const response = await fetch('/api/github/files', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          owner: currentGitHubFile.owner,
          repo: currentGitHubFile.repo,
          path: currentGitHubFile.path,
          content: xml,
          message: `Update ${currentGitHubFile.path}`,
          sha: currentSha,
        }),
      })

      if (!response.ok) {
        throw new Error('Failed to save to GitHub')
      }

      alert('Successfully saved to GitHub!')
    } catch (error) {
      console.error('Error saving to GitHub:', error)
      alert('Failed to save to GitHub')
    } finally {
      setIsSavingToGitHub(false)
    }
  }

  return (
    <div className="flex flex-col h-screen bg-gray-50">
      {/* Header */}
      <Header
        currentFile={currentGitHubFile || undefined}
        onFileUpload={handleFileUpload}
        onGitHubFileSelect={handleGitHubFileSelect}
        onSave={handleSave}
        onGitHubSave={handleGitHubSave}
        hasDocument={!!teiDoc}
        isSavingToGitHub={isSavingToGitHub}
      />

      {/* Main content */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left side - Text content */}
        <div className="w-1/3 bg-gray-50 flex flex-col">
          <div className="bg-white m-4 rounded-lg shadow-sm border border-gray-200">
            <div className="p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <svg className="w-5 h-5 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                  <h2 className="text-lg font-medium text-gray-900">TEI Text</h2>
                </div>
                {/* Page navigation */}
                {teiDoc && (
                  <div className="flex items-center bg-gray-100 rounded-md p-1">
                    <button
                      onClick={() => handlePageChange(Math.max(0, currentPageIndex - 1))}
                      disabled={currentPageIndex === 0}
                      className="p-1 rounded disabled:opacity-30 disabled:cursor-not-allowed hover:bg-white transition-colors"
                      title="Previous Page"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                      </svg>
                    </button>
                    
                    <span className="text-sm text-gray-700 font-medium px-3 min-w-[80px] text-center">
                      {currentPageIndex + 1} / {teiDoc.pages.length}
                    </span>
                    
                    <button
                      onClick={() => handlePageChange(Math.min(teiDoc.pages.length - 1, currentPageIndex + 1))}
                      disabled={currentPageIndex === teiDoc.pages.length - 1}
                      className="p-1 rounded disabled:opacity-30 disabled:cursor-not-allowed hover:bg-white transition-colors"
                      title="Next Page"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                      </svg>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Text content area */}
          <div ref={textContainerRef} className="flex-1 overflow-y-auto px-4 pb-4">
            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4">
              {currentPage ? (
                <div>
                  <div className="flex justify-between items-center mb-4 pb-3 border-b">
                    <h3 className="text-base font-medium text-gray-700">Page {currentPage.n} Content</h3>
                    <button
                      onClick={handleAddNewLine}
                      className="px-3 py-1.5 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors"
                    >
                      + Add Line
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
                <div className="flex items-center justify-center h-32 text-gray-500">
                  <p>Please load a TEI/XML file to begin editing</p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Middle column - Zones list */}
      <div className="w-1/6 bg-gray-50 flex flex-col">
        <div className="bg-white m-4 rounded-lg shadow-sm border border-gray-200">
          <div className="p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <svg className="w-5 h-5 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 5a1 1 0 011-1h14a1 1 0 011 1v2a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM4 13a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H5a1 1 0 01-1-1v-6zM16 13a1 1 0 011-1h2a1 1 0 011 1v6a1 1 0 01-1 1h-2a1 1 0 01-1-1v-6z" />
                </svg>
                <h2 className="text-lg font-medium text-gray-900">Zones</h2>
              </div>
              <span className="text-sm text-gray-500 bg-gray-100 px-2 py-0.5 rounded-full">
                {currentPage?.zones.length || 0}
              </span>
            </div>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto px-4 pb-4">
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4">
            {currentPage?.zones && currentPage.zones.length > 0 ? (
              <div className="space-y-2">
                {currentPage.zones.map((zone, index) => (
                  <div 
                    key={zone.id} 
                    className={`p-3 rounded-md cursor-pointer transition-all ${
                      selectedZoneId === zone.id 
                        ? 'bg-blue-50 border-2 border-blue-400 shadow-sm' 
                        : 'bg-gray-50 border border-gray-200 hover:border-gray-300 hover:shadow-sm'
                    }`}
                    onClick={() => {
                      setSelectedZoneId(zone.id)
                      if (annotatorRef.current) {
                        // Select the annotation for highlight only (no pan)
                        annotatorRef.current.setSelected(zone.id)
                      }
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-sm text-gray-700">{zone.id}</span>
                      <span className="text-xs text-gray-500">#{index + 1}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-8">
                <svg className="w-12 h-12 text-gray-300 mx-auto mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 5a1 1 0 011-1h14a1 1 0 011 1v2a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM4 13a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H5a1 1 0 01-1-1v-6zM16 13a1 1 0 011-1h2a1 1 0 011 1v6a1 1 0 01-1 1h-2a1 1 0 01-1-1v-6z" />
                </svg>
                <p className="text-sm text-gray-500 mb-1">No zones yet</p>
                <p className="text-xs text-gray-400">Draw on the image to create zones</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Right side - Image viewer */}
      <div className="flex-1 bg-gray-100 relative">
        <div className="absolute top-4 right-4 z-20">
          <button
            onClick={() => {
              if (annotatorRef.current) {
                // Toggle drawing mode
                const newMode = !isDrawingEnabled
                annotatorRef.current.setDrawingEnabled(newMode)
                setIsDrawingEnabled(newMode)
                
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

      {/* Footer */}
      <Footer />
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