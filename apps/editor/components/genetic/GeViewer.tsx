// The page image with the signs of the visible layers drawn over it.
//
// The signs are one SVG laid over the image as an OpenSeadragon overlay. Its
// viewBox is the surface size (the coordinate space of the TEI), and the overlay
// covers the image's bounds, so the shapes stay in place at any zoom. Pointer
// input is taken from OpenSeadragon (canvas-press / -drag / -release / -click)
// and hit-tested here, because OpenSeadragon captures the pointer and the SVG
// never sees it.
//
// Stage 3c: with a drawing tool, a drag draws a rectangle and clicks place the
// points of a polygon or line. With the select tool, the picked sign shows
// handles: drag a corner, edge or point to reshape it, or drag inside it to move
// it. While a drag lasts the shape is drawn from local state only; the page is
// changed once, on release.

import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type OpenSeadragonNS from 'openseadragon'
import type { GePage, GeShape } from '@/lib/ge-profile'
import { shapeBounds } from '@/lib/ge-profile'
import { geTileSource, hitsShape, layerColor, signAt } from '@/lib/ge-view'
import {
  dragHandle,
  fitShape,
  handleAt,
  handlePoints,
  isReshapable,
  isUsable,
  keepInside,
  rectFrom,
  removeVertex,
  type Handle,
  type Point,
} from '@/lib/ge-shape'

type OSD = typeof OpenSeadragonNS
type Viewer = OpenSeadragonNS.Viewer

export type GeTool = 'select' | 'rect' | 'polygon' | 'polyline'

export interface FocusRequest {
  id: string
  /** Increases on every request, so asking for the same sign again zooms again. */
  n: number
}

const HIGHLIGHT = '#ff5a00'
/** How near (screen pixels) a press must be to grab a handle, close a polygon or hit a line. */
const GRAB_PX = 8
const HIT_PX = 6

function ShapeEl({ shape, color, strong, dashed }: { shape: GeShape; color: string; strong: number; dashed?: boolean }) {
  // Layer colours from GE Editor are often pale; the picked sign gets a strong colour of its own.
  const common = {
    stroke: strong === 0 ? color : HIGHLIGHT,
    strokeWidth: strong === 2 ? 3.5 : strong === 1 ? 2.5 : 1.5,
    strokeDasharray: dashed ? '6 4' : undefined,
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

/** A drag in progress. `start` is where it began (image pixels). */
type Drag =
  | { kind: 'reshape'; id: string; handle: Handle; start: Point; from: GeShape; shape: GeShape }
  | { kind: 'rect'; start: Point; shape: GeShape }

/** Points of a polygon or line being placed, and where the pointer is now. */
interface Pending {
  points: Point[]
  hover: Point | null
}

export function GeViewer({
  page,
  imageUrl,
  visible,
  selectedId,
  hoverId,
  focus,
  tool,
  editable,
  onSelect,
  onDraw,
  onReshape,
  onImageError,
}: {
  page: GePage
  /** The graphic, resolved (an object URL for an image stored in the repository). */
  imageUrl: string
  visible: ReadonlySet<string>
  selectedId: string | null
  hoverId: string | null
  focus: FocusRequest | null
  /** Ignored (treated as "select") when the page is not editable. */
  tool: GeTool
  editable: boolean
  onSelect: (id: string | null) => void
  /** A finished new shape (rounded, inside the surface). */
  onDraw: (shape: GeShape) => void
  onReshape: (id: string, shape: GeShape) => void
  onImageError: () => void
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const viewerRef = useRef<Viewer | null>(null)
  const osdRef = useRef<OSD | null>(null)
  const [overlay, setOverlay] = useState<HTMLDivElement | null>(null)
  // Drag and pending points are read by the OpenSeadragon handlers between renders, so refs hold the truth
  // and the state copies only trigger drawing.
  const [drag, setDragState] = useState<Drag | null>(null)
  const dragRef = useRef<Drag | null>(null)
  const setDrag = (d: Drag | null) => {
    dragRef.current = d
    setDragState(d)
  }
  const [pending, setPendingState] = useState<Pending | null>(null)
  const pendingRef = useRef<Pending | null>(null)
  const setPending = (fn: Pending | null | ((p: Pending | null) => Pending | null)) => {
    pendingRef.current = typeof fn === 'function' ? fn(pendingRef.current) : fn
    setPendingState(pendingRef.current)
  }
  const finishRef = useRef<((points: Point[], kind: 'polygon' | 'polyline') => void) | null>(null)
  const moveCleanup = useRef<(() => void) | null>(null)
  /** Image pixels per screen pixel, for drawing handles at a fixed screen size. */
  const [scale, setScale] = useState(1)
  const activeTool: GeTool = editable ? tool : 'select'

  // The handlers are registered once; they read the latest values from here.
  const latest = useRef({ page, visible, selectedId, activeTool, editable, onSelect, onDraw, onReshape, onImageError })
  latest.current = { page, visible, selectedId, activeTool, editable, onSelect, onDraw, onReshape, onImageError }

  // A tool change drops points placed with the previous tool.
  useEffect(() => {
    pendingRef.current = null
    setPendingState(null)
  }, [activeTool])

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
        gestureSettingsMouse: { clickToZoom: false, dblClickToZoom: false },
      })
      viewerRef.current = viewer
      const v = viewer

      /** Image pixels for a screen position, and the size of `px` screen pixels in image pixels. */
      const toImage = (pos: OpenSeadragonNS.Point): Point | null => {
        const item = v.world.getItemAt(0)
        if (!item) return null
        const { page: p } = latest.current
        const b = item.getBounds()
        const vp = v.viewport.pointFromPixel(pos)
        return [((vp.x - b.x) / b.width) * p.width, ((vp.y - b.y) / b.height) * p.height]
      }
      const imagePx = (px: number) => {
        const item = v.world.getItemAt(0)
        if (!item) return px
        const b = item.getBounds()
        return (v.viewport.deltaPointsFromPixels(new OpenSeadragon.Point(px, 0)).x / b.width) * latest.current.page.width
      }
      const updateScale = () => setScale(imagePx(1))

      v.addHandler('open-failed', () => latest.current.onImageError())
      v.addHandler('open', () => {
        const item = v.world.getItemAt(0)
        const el = document.createElement('div')
        el.style.pointerEvents = 'none'
        el.dataset.testid = 'ge-overlay'
        v.addOverlay({ element: el, location: item.getBounds() })
        setOverlay(el)
        updateScale()
      })
      v.addHandler('zoom', updateScale)
      v.addHandler('resize', updateScale)

      v.addHandler('canvas-press', (e) => {
        const { page: p, selectedId: sel, activeTool: t, editable: ed } = latest.current
        const at = toImage(e.position)
        if (!at || !ed) return
        if (t === 'rect') {
          setDrag({ kind: 'rect', start: at, shape: rectFrom(at, at) })
          return
        }
        if (t !== 'select' || !sel) return
        const sign = p.layers.flatMap((l) => l.signs).find((s) => s.id === sel)
        if (!sign || !isReshapable(sign.shape)) return
        const handle =
          handleAt(sign.shape, at[0], at[1], imagePx(GRAB_PX)) ??
          (hitsShape(sign.shape, at[0], at[1], imagePx(HIT_PX)) ? ({ kind: 'body' } as const) : null)
        if (handle) setDrag({ kind: 'reshape', id: sign.id, handle, start: at, from: sign.shape, shape: sign.shape })
      })

      v.addHandler('canvas-drag', (e) => {
        const d = dragRef.current
        if (!d) return
        e.preventDefaultAction = true // no panning while drawing or reshaping
        const at = toImage(e.position)
        if (!at) return
        const { page: p } = latest.current
        let shape: GeShape
        if (d.kind === 'rect') shape = rectFrom(d.start, at)
        else {
          shape = dragHandle(d.from, d.handle, at[0] - d.start[0], at[1] - d.start[1])
          if (d.handle.kind === 'body') shape = keepInside(shape, p.width, p.height)
        }
        setDrag({ ...d, shape })
      })

      v.addHandler('canvas-release', () => {
        const d = dragRef.current
        if (!d) return
        setDrag(null)
        const { page: p } = latest.current
        const shape = fitShape(d.shape, p.width, p.height)
        if (d.kind === 'rect') {
          if (isUsable(shape)) latest.current.onDraw(shape)
        } else if (isUsable(shape) && JSON.stringify(shape) !== JSON.stringify(d.from)) {
          latest.current.onReshape(d.id, shape)
        }
      })

      v.addHandler('canvas-click', (e) => {
        if (!e.quick) return
        const { page: p, visible: vis, activeTool: t, selectedId: sel, editable: ed } = latest.current
        const pend = pendingRef.current
        const at = toImage(e.position)
        if (!at) return
        if (t === 'polygon' || t === 'polyline') {
          const pts = pend?.points ?? []
          // Clicking the first point again closes a polygon.
          const first = pts[0]
          if (t === 'polygon' && pts.length >= 3 && first && Math.hypot(first[0] - at[0], first[1] - at[1]) <= imagePx(GRAB_PX)) {
            finishPending(pts, t)
            return
          }
          setPending({ points: [...pts, at], hover: at })
          return
        }
        if (t !== 'select') return
        // Alt/Option-click on a point of the picked polygon or line removes that point.
        const orig = e.originalEvent as MouseEvent | undefined
        if (ed && orig?.altKey && sel) {
          const sign = p.layers.flatMap((l) => l.signs).find((s) => s.id === sel)
          const h = sign && handleAt(sign.shape, at[0], at[1], imagePx(GRAB_PX))
          if (sign && h?.kind === 'vertex') {
            const next = removeVertex(sign.shape, h.index)
            if (next !== sign.shape) latest.current.onReshape(sign.id, next)
            return
          }
        }
        latest.current.onSelect(signAt(p.layers, vis, at[0], at[1], imagePx(HIT_PX))?.id ?? null)
      })

      // A double click ends a polygon or line. Its two clicks have already placed
      // (nearly) the same point twice; finishPending drops such repeats.
      v.addHandler('canvas-double-click', (e) => {
        const { activeTool: t } = latest.current
        const pend = pendingRef.current
        if ((t === 'polygon' || t === 'polyline') && pend) {
          e.preventDefaultAction = true
          finishPending(pend.points, t)
        }
      })

      function finishPending(points: Point[], kind: 'polygon' | 'polyline') {
        const tol = imagePx(3)
        const pts: Point[] = []
        for (const pt of points) {
          const prev = pts[pts.length - 1]
          if (!prev || Math.hypot(prev[0] - pt[0], prev[1] - pt[1]) > tol) pts.push(pt)
        }
        setPending(null)
        const { page: p } = latest.current
        const shape = fitShape({ kind, points: pts }, p.width, p.height)
        if (isUsable(shape)) latest.current.onDraw(shape)
      }
      finishRef.current = finishPending

      // The rubber band from the last placed point to the pointer.
      const onMove = (ev: PointerEvent) => {
        if (!pendingRef.current || !containerRef.current) return
        const r = containerRef.current.getBoundingClientRect()
        const at = toImage(new OpenSeadragon.Point(ev.clientX - r.left, ev.clientY - r.top))
        if (at) setPending((pd) => (pd ? { ...pd, hover: at } : pd))
      }
      containerRef.current.addEventListener('pointermove', onMove)
      moveCleanup.current = () => containerRef.current?.removeEventListener('pointermove', onMove)
    })
    return () => {
      cancelled = true
      moveCleanup.current?.()
      setOverlay(null)
      viewer?.destroy()
      viewerRef.current = null
    }
    // setDrag/setPending only touch refs and state setters, which stay the same.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageUrl])

  // Keys while placing points: Enter finishes, Backspace takes back the last point, Escape cancels.
  useEffect(() => {
    if (!pending) return
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return
      if (e.key === 'Escape') {
        e.preventDefault()
        setPending(null)
      } else if (e.key === 'Enter' && (activeTool === 'polygon' || activeTool === 'polyline')) {
        e.preventDefault()
        finishRef.current?.(pending.points, activeTool)
      } else if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault()
        e.stopImmediatePropagation() // not "delete the sign"
        setPending((pd) => (pd && pd.points.length > 1 ? { ...pd, points: pd.points.slice(0, -1) } : null))
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [pending, activeTool])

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

  // The many unpicked signs do not change while zooming or dragging, so they are kept as one element.
  const drawn = useMemo(() => page.layers.filter((l) => visible.has(l.id)), [page, visible])
  const base = useMemo(
    () =>
      drawn.map((l) => (
        <g key={l.id} data-layer={l.id}>
          {l.signs.map((s) =>
            s.id === selectedId || s.id === hoverId ? null : <ShapeEl key={s.id} shape={s.shape} color={layerColor(l)} strong={0} />,
          )}
        </g>
      )),
    [drawn, selectedId, hoverId],
  )
  // The selected and hovered signs are drawn last, so they are on top; a sign being reshaped is drawn as dragged.
  const top = drawn.flatMap((l) =>
    l.signs
      .filter((s) => s.id === selectedId || s.id === hoverId)
      .map((s) => ({ s, shape: drag?.kind === 'reshape' && drag.id === s.id ? drag.shape : s.shape, color: layerColor(l) })),
  )
  const selectedTop = top.find((x) => x.s.id === selectedId)
  const handles =
    editable && activeTool === 'select' && selectedTop && isReshapable(selectedTop.shape) ? handlePoints(selectedTop.shape) : []
  const hs = 7 * scale // handle size in image pixels (7 screen pixels)
  const pendingShape: GeShape | null =
    pending && (activeTool === 'polygon' || activeTool === 'polyline')
      ? { kind: 'polyline', points: pending.hover ? [...pending.points, pending.hover] : pending.points }
      : null

  return (
    <div className="relative w-full h-full bg-[var(--ds-surface-2)]">
      <div
        ref={containerRef}
        className="w-full h-full"
        style={{ cursor: activeTool === 'select' ? undefined : 'crosshair' }}
        data-testid="ge-viewer"
        data-tool={activeTool}
      />
      {overlay &&
        createPortal(
          <svg
            viewBox={`0 0 ${page.width} ${page.height}`}
            preserveAspectRatio="none"
            width="100%"
            height="100%"
            style={{ display: 'block', overflow: 'visible' }}
          >
            {base}
            {top.map(({ s, shape, color }) => (
              <ShapeEl key={s.id} shape={shape} color={color} strong={s.id === selectedId ? 2 : 1} />
            ))}
            {handles.map(({ handle, at }, i) => (
              <rect
                key={i}
                data-testid="ge-handle"
                x={at[0] - hs / 2}
                y={at[1] - hs / 2}
                width={hs}
                height={hs}
                fill={handle.kind === 'edge' ? '#ffffff' : HIGHLIGHT}
                stroke={handle.kind === 'edge' ? HIGHLIGHT : '#ffffff'}
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {drag?.kind === 'rect' && <ShapeEl shape={drag.shape} color={HIGHLIGHT} strong={1} dashed />}
            {pendingShape && (
              <g data-testid="ge-pending">
                <ShapeEl shape={pendingShape} color={HIGHLIGHT} strong={1} dashed />
                {pending!.points.map(([x, y], i) => (
                  <circle key={i} cx={x} cy={y} r={hs / 2} fill={i === 0 ? '#ffffff' : HIGHLIGHT} stroke={HIGHLIGHT} vectorEffect="non-scaling-stroke" />
                ))}
              </g>
            )}
          </svg>,
          overlay,
        )}
    </div>
  )
}
