// The page image with the signs of the visible layers drawn over it (read-only, Stage 3a).
//
// The signs are one SVG laid over the image as an OpenSeadragon overlay. Its
// viewBox is the surface size (the coordinate space of the TEI), and the overlay
// covers the image's bounds, so the shapes stay in place at any zoom. Clicks are
// taken from OpenSeadragon ("canvas-click") and hit-tested here, because
// OpenSeadragon captures the pointer and the SVG never sees them.

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type OpenSeadragonNS from 'openseadragon'
import type { GePage, GeShape } from '@/lib/ge-profile'
import { shapeBounds } from '@/lib/ge-profile'
import { geTileSource, layerColor, signAt } from '@/lib/ge-view'

type OSD = typeof OpenSeadragonNS
type Viewer = OpenSeadragonNS.Viewer

export interface FocusRequest {
  id: string
  /** Increases on every request, so asking for the same sign again zooms again. */
  n: number
}

const HIGHLIGHT = '#ff5a00'

function ShapeEl({ shape, color, strong }: { shape: GeShape; color: string; strong: number }) {
  // Layer colours from GE Editor are often pale; the picked sign gets a strong colour of its own.
  const common = {
    stroke: strong === 0 ? color : HIGHLIGHT,
    strokeWidth: strong === 2 ? 3.5 : strong === 1 ? 2.5 : 1.5,
    vectorEffect: 'non-scaling-stroke' as const,
  }
  const fill = { fill: strong === 0 ? color : HIGHLIGHT, fillOpacity: strong === 2 ? 0.25 : strong === 1 ? 0.15 : 0.06 }
  if (shape.kind === 'rect') {
    return <rect x={shape.ulx} y={shape.uly} width={shape.lrx - shape.ulx} height={shape.lry - shape.uly} {...common} {...fill} />
  }
  const points = shape.points.map(([x, y]) => `${x},${y}`).join(' ')
  if (shape.kind === 'polygon') return <polygon points={points} {...common} {...fill} />
  return <polyline points={points} {...common} fill="none" />
}

export function GeViewer({
  page,
  imageUrl,
  visible,
  selectedId,
  hoverId,
  focus,
  onSelect,
  onImageError,
}: {
  page: GePage
  /** The graphic, resolved (an object URL for an image stored in the repository). */
  imageUrl: string
  visible: ReadonlySet<string>
  selectedId: string | null
  hoverId: string | null
  focus: FocusRequest | null
  onSelect: (id: string | null) => void
  onImageError: () => void
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const viewerRef = useRef<Viewer | null>(null)
  const osdRef = useRef<OSD | null>(null)
  const [overlay, setOverlay] = useState<HTMLDivElement | null>(null)
  // The click handler is registered once; it reads the latest props from here.
  const latest = useRef({ page, visible, onSelect, onImageError })
  latest.current = { page, visible, onSelect, onImageError }

  useEffect(() => {
    if (!containerRef.current) return
    let cancelled = false
    let viewer: Viewer | null = null
    import('openseadragon').then(({ default: OpenSeadragon }) => {
      if (cancelled || !containerRef.current) return
      osdRef.current = OpenSeadragon
      viewer = OpenSeadragon({
        element: containerRef.current,
        prefixUrl: 'https://cdn.jsdelivr.net/npm/openseadragon@5.0/build/openseadragon/images/',
        tileSources: geTileSource(imageUrl),
        showNavigator: true,
        navigatorPosition: 'BOTTOM_RIGHT',
        animationTime: 0.4,
        minZoomLevel: 0.3,
        maxZoomLevel: 20,
        gestureSettingsMouse: { clickToZoom: false },
      })
      viewerRef.current = viewer
      viewer.addHandler('open-failed', () => latest.current.onImageError())
      viewer.addHandler('open', () => {
        const item = viewer!.world.getItemAt(0)
        const el = document.createElement('div')
        el.style.pointerEvents = 'none'
        el.dataset.testid = 'ge-overlay'
        viewer!.addOverlay({ element: el, location: item.getBounds() })
        setOverlay(el)
      })
      viewer.addHandler('canvas-click', (e) => {
        if (!e.quick) return
        const item = viewer!.world.getItemAt(0)
        if (!item) return
        const { page: p, visible: v } = latest.current
        const b = item.getBounds()
        const vp = viewer!.viewport.pointFromPixel(e.position)
        const x = ((vp.x - b.x) / b.width) * p.width
        const y = ((vp.y - b.y) / b.height) * p.height
        const tol = (viewer!.viewport.deltaPointsFromPixels(new OpenSeadragon.Point(6, 0)).x / b.width) * p.width
        latest.current.onSelect(signAt(p.layers, v, x, y, tol)?.id ?? null)
      })
    })
    return () => {
      cancelled = true
      setOverlay(null)
      viewer?.destroy()
      viewerRef.current = null
    }
  }, [imageUrl])

  // Zoom to a sign picked in the list.
  useEffect(() => {
    const viewer = viewerRef.current
    const OpenSeadragon = osdRef.current
    if (!focus || !viewer || !OpenSeadragon || !overlay) return
    const sign = page.layers.flatMap((l) => l.signs).find((s) => s.id === focus.id)
    const item = viewer.world.getItemAt(0)
    if (!sign || !item) return
    const b = item.getBounds()
    const r = shapeBounds(sign.shape)
    const sx = b.width / page.width
    const sy = b.height / page.height
    const pad = Math.max(r.w, r.h) * 2 + page.width * 0.04
    viewer.viewport.fitBounds(
      new OpenSeadragon.Rect(b.x + (r.x - pad) * sx, b.y + (r.y - pad) * sy, (r.w + 2 * pad) * sx, (r.h + 2 * pad) * sy),
    )
  }, [focus, overlay, page])

  // The selected and hovered signs are drawn last, so they are on top.
  const drawn = page.layers.filter((l) => visible.has(l.id))
  const top = drawn.flatMap((l) =>
    l.signs.filter((s) => s.id === selectedId || s.id === hoverId).map((s) => ({ s, color: layerColor(l) })),
  )

  return (
    <div className="relative w-full h-full bg-[var(--ds-surface-2)]">
      <div ref={containerRef} className="w-full h-full" data-testid="ge-viewer" />
      {overlay &&
        createPortal(
          <svg
            viewBox={`0 0 ${page.width} ${page.height}`}
            preserveAspectRatio="none"
            width="100%"
            height="100%"
            style={{ display: 'block', overflow: 'visible' }}
          >
            {drawn.map((l) => (
              <g key={l.id} data-layer={l.id}>
                {l.signs.map((s) =>
                  s.id === selectedId || s.id === hoverId ? null : (
                    <ShapeEl key={s.id} shape={s.shape} color={layerColor(l)} strong={0} />
                  ),
                )}
              </g>
            ))}
            {top.map(({ s, color }) => (
              <ShapeEl key={s.id} shape={s.shape} color={color} strong={s.id === selectedId ? 2 : 1} />
            ))}
          </svg>,
          overlay,
        )}
    </div>
  )
}
