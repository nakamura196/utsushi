'use client'

import { useState, useEffect, useRef, useMemo, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import '@annotorious/openseadragon/annotorious-openseadragon.css'
import { parseTEIXML, generateTEIXML } from '@/lib/tei-parser'
import { TEIDocument, TEIZone, TEILine } from '@/types/tei'
import { useSession } from 'next-auth/react'
import { Header } from '@/components/layout/Header'
import { TEITextSectionDnD } from '@/components/tei/TEITextSectionDnD'
import { ZonesSection } from '@/components/tei/ZonesSection'
import { ImageViewer } from '@/components/viewer/ImageViewer'
import { useTranslations } from 'next-intl'
import { useSnackbar } from '@/contexts/SnackbarContext'
import { SaveToGitHubDialog } from '@/components/github/SaveToGitHubDialog'
import { LoadXMLDialog } from '@/components/dialogs/LoadXMLDialog'
import { LoadOptionsDialog } from '@/components/dialogs/LoadOptionsDialog'
import { fetchGitHubAPI } from '@/lib/github-fetch'
import { buildTileSource, type Bundle } from '@/lib/bundle'
import {
  GitHubDocumentStore,
  MemoryStore,
  createStoreFromBundle,
  type DocumentStore,
} from '@/lib/document-store'

function HomeContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { data: session } = useSession()
  const t = useTranslations('Editor')
  const { showSnackbar } = useSnackbar()
  const [teiDoc, setTeiDoc] = useState<TEIDocument | null>(null)
  const [currentPageIndex, setCurrentPageIndex] = useState(0)
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null)
  const [selectedLineId, setSelectedLineId] = useState<string | null>(null)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const viewerRef = useRef<any>(null)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const annotatorRef = useRef<any>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const [isDrawingEnabled, setIsDrawingEnabled] = useState(false)
  const [editingLineId, setEditingLineId] = useState<string | null>(null)
  const [editingText, setEditingText] = useState('')
  const [expandedLineId, setExpandedLineId] = useState<string | null>(null)
  const [isInitialLoadComplete, setIsInitialLoadComplete] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const isProcessingAnnotation = useRef(false)
  const [showSaveToGitHubDialog, setShowSaveToGitHubDialog] = useState(false)
  const [localFileName, setLocalFileName] = useState<string>('')
  const [showLoadXMLDialog, setShowLoadXMLDialog] = useState(false)
  const [showSaveOptionsDialog, setShowSaveOptionsDialog] = useState(false)
  // Storage backend of the current document (local folder / zip / memory / github).
  const [store, setStore] = useState<DocumentStore>(() => new MemoryStore())

  const currentPage = teiDoc?.pages[currentPageIndex]
  // The GitHub file ref, derived from the store — the store is the single
  // source of truth for where the document came from and where it saves.
  const currentGitHubFile =
    store.kind === 'github' ? (store as GitHubDocumentStore).ref : null
  
  // Collect unique types and subtypes from all pages
  const availableTypes = useMemo(() => {
    if (!teiDoc) return ['line', 'heading', 'paragraph']
    
    const types = new Set<string>(['line', 'heading', 'paragraph']) // Default types
    teiDoc.pages.forEach(page => {
      page.lines.forEach(line => {
        if (line.type) types.add(line.type)
      })
    })
    return Array.from(types).sort()
  }, [teiDoc])
  
  const availableSubtypes = useMemo(() => {
    if (!teiDoc) return []
    
    const subtypes = new Set<string>()
    teiDoc.pages.forEach(page => {
      page.lines.forEach(line => {
        if (line.subtype) subtypes.add(line.subtype)
      })
    })
    return Array.from(subtypes).sort()
  }, [teiDoc])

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
      // Check for sample parameter in URL
      const sampleParam = searchParams.get('sample')
      if (sampleParam && !isInitialLoadComplete) {
        try {
          const sampleFile = sampleParam === 'japanese'
            ? '/samples/sample-tei.xml'
            : '/samples/sample-tei-english.xml'

          const response = await fetch(sampleFile)
          if (response.ok) {
            const content = await response.text()
            const doc = await parseTEIXML(content)
            setStore(new MemoryStore(sampleFile.split('/').pop() || 'sample.xml'))
            setTeiDoc(doc)
            setLocalFileName(sampleFile.split('/').pop() || 'sample.xml')
            setIsInitialLoadComplete(true)
            return
          }
        } catch {
          // Fall through to other loading methods
        }
      }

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
              setStore(new GitHubDocumentStore(
                { owner: ghOwner, repo: ghRepo, path: ghPath },
                t('updateFileCommitMessage', { path: ghPath }),
              ))
              setTeiDoc(doc)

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
        } catch {
        }
      }

      // No default file loading - just set initial load complete
      setIsInitialLoadComplete(true)
    }

    loadFromURL()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, session])

  const handleLoadXML = async (content: string, fileName?: string) => {
    try {
      const doc = await parseTEIXML(content)
      // An "overwrite" load keeps the GitHub association so the new content can
      // be committed back; otherwise this is a fresh in-memory document.
      if (store.kind !== 'github') {
        setStore(new MemoryStore(fileName ?? 'document.xml'))
      }
      setTeiDoc(doc)
      // Keep current page if within bounds, otherwise reset to 0
      if (currentPageIndex >= doc.pages.length) {
        setCurrentPageIndex(0)
      }
      setSelectedZoneId(null)
      setSelectedLineId(null)
      // Keep GitHub file info if exists (for overwrite)
      // Only store filename if no GitHub file is loaded
      if (!currentGitHubFile && fileName) {
        setLocalFileName(fileName)
      }
    } catch {
      showSnackbar(t('errorParsingFile'), 'error')
    }
  }

  // Load a bundle (tei.xml + images/) from a local folder or .zip archive.
  const handleLoadBundle = async (bundle: Bundle) => {
    try {
      const doc = await parseTEIXML(bundle.content)
      setStore(createStoreFromBundle(bundle))
      setTeiDoc(doc)
      setCurrentPageIndex(0)
      setSelectedZoneId(null)
      setSelectedLineId(null)
      setLocalFileName(bundle.fileName)
    } catch {
      showSnackbar(t('errorParsingFile'), 'error')
    }
  }

  // Release the store's resources (object URLs) when replaced or on unmount.
  useEffect(() => {
    return () => store.dispose()
  }, [store])

  const handleOpenLoadDialog = () => {
    // If GitHub file is loaded, show options dialog instead
    if (currentGitHubFile) {
      setShowSaveOptionsDialog(true)
    } else {
      setShowLoadXMLDialog(true)
    }
  }

  const handleOverwriteLoad = () => {
    setShowSaveOptionsDialog(false)
    setShowLoadXMLDialog(true)
  }

  const handleLoadAsNew = () => {
    // Drop the GitHub association so the next load is treated as a new file.
    setStore(new MemoryStore())
    setLocalFileName('')
    setShowSaveOptionsDialog(false)
    setShowLoadXMLDialog(true)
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
      // Resolve the page image: a bundle/local image becomes a simple (non-tiled)
      // image source, a IIIF Image API URL becomes its info.json tiled source.
      const tileSource = buildTileSource(currentPage.graphic?.url, store.imageSources)
      if (!tileSource) return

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

      // Add error handler
      viewer.addHandler('open-failed', () => {
      })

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
        // Select the rectangle tool — without a tool, enabling drawing mode
        // does nothing and dragging on the image cannot create a zone.
        anno.setDrawingTool('rectangle')

        annotatorRef.current = anno
        
        // Remove forced initialization to prevent issues
        
        // Style annotations by state so the selected zone is distinguishable:
        // blue when selected (matches the line/zone list highlight), a brighter
        // yellow on hover, a calm yellow otherwise.
        anno.setStyle((_annotation: unknown, state?: { selected?: boolean; hovered?: boolean }) => {
          if (state?.selected) {
            return { fill: 'rgba(37, 99, 235, 0.30)', stroke: '#2563eb', strokeWidth: 4 }
          }
          if (state?.hovered) {
            return { fill: 'rgba(234, 179, 8, 0.55)', stroke: '#ca8a04', strokeWidth: 3 }
          }
          return { fill: 'rgba(255, 255, 0, 0.30)', stroke: '#eab308', strokeWidth: 2 }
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
            const selectedAnnotation = selected[0]
            const annotationId = selectedAnnotation.id || selectedAnnotation
            setSelectedZoneId(annotationId)
            // Highlight the matching text line too, so selecting a rectangle
            // on the image lights up its line on the left.
            setSelectedLineId(`#${annotationId}`)
          } else {
            setSelectedZoneId(null)
            setSelectedLineId(null)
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
  }, [currentPageIndex, currentPage?.graphic?.url, store]) // eslint-disable-line react-hooks/exhaustive-deps

  const loadZonesAsAnnotations = () => {
    if (!annotatorRef.current || !currentPage) return

    // Clear existing annotations first
    annotatorRef.current.clearAnnotations()

    // Count zones we cannot render so the user is told (silent drops make the
    // list count and the on-image rectangles disagree with no explanation).
    let skipped = 0

    // Add zones as annotations using the format that works for new annotations
    currentPage.zones.forEach((zone, index) => {
      // Ensure coordinates are valid numbers
      const x = Number(zone.ulx)
      const y = Number(zone.uly)
      const width = Number(zone.lrx) - Number(zone.ulx)
      const height = Number(zone.lry) - Number(zone.uly)

      if (isNaN(x) || isNaN(y) || isNaN(width) || isNaN(height)) {
        skipped++
        return
      }

      if (width <= 0 || height <= 0) {
        skipped++
        return
      }
      
      // Label the rectangle with its 1-based number, matching the Zones list.
      const displayValue = `${index + 1}`
      
      const annotation = {
        id: zone.id,
        bodies: [{
          type: 'TextualBody',
          value: displayValue,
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

    if (skipped > 0) {
      showSnackbar(t('zonesSkipped', { count: skipped }), 'error')
    }
  }

  const handleAnnotationCreate = (annotation: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    if (!teiDoc || !currentPage) return

    // Prevent re-entry while processing
    if (isProcessingAnnotation.current) {
      return
    }

    isProcessingAnnotation.current = true
    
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
        // Generate a new zone ID with UUID
        const uuid = crypto.randomUUID()
        const zoneId = `zone-${uuid}`
        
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
        
        
        // Drawing mode stays on so regions can be added continuously —
        // the user exits by toggling "Add region" off.
        if (annotatorRef.current) {
          // Clear selection first to prevent UI flashing
          annotatorRef.current.setSelected(null)

          // Label the rectangle with its 1-based number, matching the Zones list.
          const newLabel = `${(currentPage?.zones.length ?? 0) + 1}`

          // Delete the original annotation and create a new one with the correct ID
          annotatorRef.current.removeAnnotation(annotation)

          // Create new annotation with the correct ID
          const newAnnotation = {
            ...annotation,
            id: zoneId,
            bodies: [{
              type: 'TextualBody',
              value: newLabel,
              purpose: 'tagging'
            }]
          }
          
          // Add the new annotation
          annotatorRef.current.addAnnotation(newAnnotation)
          
          // Force set the selected zone ID
          setSelectedZoneId(zoneId)
          
          // Select the newly created annotation after a delay
          setTimeout(() => {
            if (annotatorRef.current) {
              annotatorRef.current.setSelected(zoneId)
            }
          }, 100)
        }
        
        // Reset the processing flag
        isProcessingAnnotation.current = false
      }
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

    const deletedRef = `#${annotation.id}`
    setTeiDoc(prevDoc => ({
      ...prevDoc!,
      pages: prevDoc!.pages.map((page, idx) => {
        if (idx !== currentPageIndex) return page
        return {
          ...page,
          zones: page.zones.filter(zone => zone.id !== annotation.id),
          // Clear references to the deleted zone so no line dangles.
          lines: page.lines.map(line =>
            line.corresp === deletedRef ? { ...line, corresp: '' } : line,
          ),
        }
      })
    }))

    setSelectedZoneId(null)
  }

  const handleLineClick = (line: TEILine) => {
    setSelectedLineId(line.corresp)

    // A line with no linked zone has nothing to highlight on the image.
    if (!line.corresp) {
      setSelectedZoneId(null)
      return
    }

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

  const handleToggleDrawing = () => {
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
  }

  const handleZoneSelect = (zoneId: string) => {
    setSelectedZoneId(zoneId)
    
    // Find and select the corresponding line
    if (currentPage) {
      const correspondingLine = currentPage.lines.find(line => 
        line.corresp === `#${zoneId}`
      )
      if (correspondingLine) {
        setSelectedLineId(correspondingLine.corresp)
        
        // Scroll to the selected line
        const lineIndex = currentPage.lines.indexOf(correspondingLine)
        if (lineIndex >= 0) {
          const lineElement = document.getElementById(`line-${lineIndex}`)
          if (lineElement) {
            lineElement.scrollIntoView({ behavior: 'smooth', block: 'center' })
          }
        }
      } else {
        // No corresponding line found, clear the selection
        setSelectedLineId(null)
      }
    }
    
    if (annotatorRef.current) {
      // Get all annotations to debug
      const allAnnotations = annotatorRef.current.getAnnotations()
      
      allAnnotations.find((a: any) => a.id === zoneId) // eslint-disable-line @typescript-eslint/no-explicit-any
      
      // Select the annotation for highlight only (no pan)
      annotatorRef.current.setSelected(zoneId)
    }
  }

  // Delete a zone — by id (from the Zones panel) or the current selection.
  const handleDeleteZone = (zoneId?: string) => {
    const id = zoneId ?? selectedZoneId
    if (!id) return

    const annotations = annotatorRef.current?.getAnnotations() ?? []
    const annotationToDelete = annotations.find((a: any) => a.id === id) // eslint-disable-line @typescript-eslint/no-explicit-any
    if (annotationToDelete) {
      // removeAnnotation fires 'deleteAnnotation' → handleAnnotationDelete.
      annotatorRef.current.removeAnnotation(annotationToDelete)
    } else {
      // The zone has no annotation on the canvas; update the document directly.
      handleAnnotationDelete({ id })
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
    handleAddNewLineAt(currentPage.lines.length)
  }

  const handleAddNewLineAt = (position: number) => {
    if (!teiDoc || !currentPage) return

    const newLine: TEILine = {
      corresp: '',
      n: '', // Will be set automatically during export
      type: 'line',
      text: ''
    }

    setTeiDoc(prevDoc => ({
      ...prevDoc!,
      pages: prevDoc!.pages.map((page, pageIdx) => {
        if (pageIdx !== currentPageIndex) return page
        
        const newLines = [...page.lines]
        newLines.splice(position, 0, newLine)
        
        return {
          ...page,
          lines: newLines
        }
      })
    }))

    // Set the expandedLineId for the new line
    const newLineKey = `${currentPageIndex}-${position}`
    setExpandedLineId(newLineKey)

    // Scroll to the new line after a short delay to allow DOM update
    setTimeout(() => {
      const lineElement = document.querySelector(`[data-line-key="${newLineKey}"]`)
      if (lineElement) {
        lineElement.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }
    }, 200)
  }


  const handleDeleteLine = (line: TEILine) => {
    if (!teiDoc || !confirm(t('confirmDeleteLine'))) return

    // Close the edit form if it's open
    setExpandedLineId(null)

    // Find the index of the line to delete
    const lineIndex = currentPage?.lines.findIndex(l => {
      const lineId = line.corresp || `LINE_INDEX_${currentPage.lines.indexOf(line)}`
      const currentLineId = l.corresp || `LINE_INDEX_${currentPage.lines.indexOf(l)}`
      return currentLineId === lineId
    })

    if (lineIndex !== undefined && lineIndex >= 0) {
      setTeiDoc(prevDoc => ({
        ...prevDoc!,
        pages: prevDoc!.pages.map((page, pageIdx) => {
          if (pageIdx !== currentPageIndex) return page
          return {
            ...page,
            lines: page.lines.filter((_, idx) => idx !== lineIndex)
          }
        })
      }))
    }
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

  const handleReorderLines = (newLines: TEILine[]) => {
    if (!teiDoc) return
    
    setTeiDoc(prevDoc => ({
      ...prevDoc!,
      pages: prevDoc!.pages.map((page, pageIdx) => {
        if (pageIdx !== currentPageIndex) return page
        return {
          ...page,
          lines: newLines
        }
      })
    }))
  }

  // Save through the active store: a GitHub file is committed, a local folder
  // is overwritten in place, a zip / pasted document is downloaded.
  const handleSave = async () => {
    if (!teiDoc) return
    setIsSaving(true)
    try {
      await store.save(generateTEIXML(teiDoc))
      if (store.savesInPlace) {
        showSnackbar(
          store.kind === 'github' ? t('successfullySavedToGitHub') : t('savedToFolder'),
          'success',
        )
      }
    } catch (error) {
      if ((error as Error)?.message === 'UNAUTHORIZED') return // re-auth in progress
      console.error('Error saving document:', error)
      if (store.savesInPlace) {
        showSnackbar(
          store.kind === 'github' ? t('failedToSaveToGitHub') : t('failedToSaveToFolder'),
          'error',
        )
      }
    } finally {
      setIsSaving(false)
    }
  }

  // Publish the current document to a GitHub repository (choose repo + path).
  const handleGitHubSave = () => {
    if (!teiDoc || !session) return
    setShowSaveToGitHubDialog(true)
  }

  const handleSaveToNewLocation = async (owner: string, repo: string, path: string, message: string) => {
    if (!teiDoc) return

    try {
      const response = await fetchGitHubAPI('/api/github/files', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          owner,
          repo,
          path,
          content: generateTEIXML(teiDoc),
          message,
        }),
      })

      if (response.status === 401) return
      if (!response.ok) {
        throw new Error('Failed to save to GitHub')
      }

      // The document is now backed by this GitHub file.
      setStore(new GitHubDocumentStore(
        { owner, repo, path },
        t('updateFileCommitMessage', { path }),
      ))
      showSnackbar(t('successfullySavedToGitHub'), 'success')
    } catch (error) {
      console.error('Error saving to GitHub:', error)
      throw error
    }
  }

  return (
    <div className="flex flex-col h-screen bg-gray-50 dark:bg-gray-900">
      {/* Header */}
      <Header
        currentFile={currentGitHubFile || undefined}
        onFileUpload={handleOpenLoadDialog}
        onSave={handleSave}
        onGitHubSave={handleGitHubSave}
        hasDocument={!!teiDoc}
        isSaving={isSaving}
        saveLabel={
          store.kind === 'github'
            ? t('commitToGitHub')
            : store.savesInPlace
              ? t('saveToFolder')
              : t('downloadXML')
        }
      />

      {/* Main content */}
      <div className="flex flex-col lg:flex-row flex-1 overflow-hidden">
        {/* Left side - Text content */}
        <div className="w-full lg:w-1/3 order-2 lg:order-1 flex flex-col overflow-hidden">
          <TEITextSectionDnD
            currentPage={currentPage}
            currentPageIndex={currentPageIndex}
            totalPages={teiDoc?.pages.length || 0}
            selectedLineId={selectedLineId}
            expandedLineId={expandedLineId}
            availableTypes={availableTypes}
            availableSubtypes={availableSubtypes}
            onPageChange={handlePageChange}
            onAddNewLine={handleAddNewLine}
            onAddNewLineAt={handleAddNewLineAt}
            onLineClick={handleLineClick}
            onUpdateLineField={handleUpdateLineField}
            onDeleteLine={handleDeleteLine}
            onReorderLines={handleReorderLines}
            setExpandedLineId={setExpandedLineId}
            onLoadFile={handleOpenLoadDialog}
          />
        </div>

        {/* Middle column - Zones (text regions) management */}
        <div className="w-full lg:w-1/4 bg-gray-50 dark:bg-gray-900 flex flex-col order-3 lg:order-2 overflow-hidden">
          <ZonesSection
            zones={currentPage?.zones || []}
            lines={currentPage?.lines || []}
            selectedZoneId={selectedZoneId}
            isDrawingEnabled={isDrawingEnabled}
            hasDocument={!!teiDoc}
            onZoneSelect={handleZoneSelect}
            onZoneDelete={handleDeleteZone}
            onAddRegion={handleToggleDrawing}
          />
        </div>

        {/* Right side - Image viewer */}
        <div className="flex-1 order-1 lg:order-3 min-h-[50vh] lg:min-h-0 flex">
          <ImageViewer
            ref={containerRef}
            isDrawingEnabled={isDrawingEnabled}
            hasImage={!!currentPage?.graphic?.url}
          />
        </div>
      </div>

      {/* Save to GitHub Dialog */}
      <SaveToGitHubDialog
        open={showSaveToGitHubDialog}
        onClose={() => setShowSaveToGitHubDialog(false)}
        onSave={handleSaveToNewLocation}
        fileName={localFileName || 'document.xml'}
      />

      {/* Load XML Dialog */}
      <LoadXMLDialog
        open={showLoadXMLDialog}
        onClose={() => setShowLoadXMLDialog(false)}
        onLoad={handleLoadXML}
        onLoadBundle={handleLoadBundle}
      />

      {/* Load Options Dialog */}
      <LoadOptionsDialog
        open={showSaveOptionsDialog}
        onClose={() => setShowSaveOptionsDialog(false)}
        onOverwrite={handleOverwriteLoad}
        onLoadAsNew={handleLoadAsNew}
        currentFilePath={currentGitHubFile ? `${currentGitHubFile.repo}/${currentGitHubFile.path}` : undefined}
      />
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