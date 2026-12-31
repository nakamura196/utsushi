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
//
// Moving the image follows common drawing apps (Photoshop, Figma, Procreate):
// - the "pan" tool (H), or Space + drag with any tool;
// - while drawing or reshaping, the pointer near the edge of the viewer scrolls the image;
// - on a tablet, once a pen (Apple Pencil) has been used, the pen draws and a
//   finger moves the image; two fingers always pinch and move the image, and
//   drop a drag that the first finger had begun.

import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslations } from 'use-intl'
import type OpenSeadragonNS from 'openseadragon'
import type { GeLine, GePage, GeShape } from '@/lib/ge-profile'
import { shapeBounds } from '@/lib/ge-profile'
import { tileFallbackSource } from '@/lib/tile-fallback'
import { geTileSource, hitsShape, layerColor, signAt } from '@/lib/ge-view'
import {
  effectiveFontSize,
  fitBaseline,
  lineBaselineY,
  measureTypesetWidth,
  signById,
  TYPESET_FONT_FAMILY,
  wordDisplayX,
  type ProposedLine,
} from '@/lib/ge-lines'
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
import { TOUCH_TARGET, canFinishPoints, canRemoveVertex, pointerRadii, withoutLastPoint } from '@/lib/ge-touch'

type OSD = typeof OpenSeadragonNS
type Viewer = OpenSeadragonNS.Viewer

export type GeTool = 'select' | 'pan' | 'rect' | 'polygon' | 'polyline' | 'baseline'

export interface FocusRequest {
  id: string
  /** Increases on every request, so asking for the same sign again zooms again. */
  n: number
}

/** Buttons on the bars over the image: finger-sized on a touch screen. */
const BAR_BUTTON = `px-3 py-1 text-sm rounded border cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${TOUCH_TARGET}`
const HIGHLIGHT = '#ff5a00'
const BASELINE_COLOR = '#0f766e'
const BASELINE_SELECTED = '#0284c7'
// How near (screen pixels) a press must be to grab a handle, close a polygon or hit a line:
// pointerRadii() gives the small radii for mouse and pen, larger ones for a finger.
/** Within this many screen pixels of the viewer's edge, a drag scrolls the image. */
const EDGE_PX = 40
/** The fastest edge scroll, in screen pixels per frame. */
const EDGE_SPEED = 16
/** Keys typed into a field are not for the image. */
function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el || !el.tagName) return false
  return /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable
}

function distToSegment(x: number, y: number, [x1, y1]: Point, [x2, y2]: Point): number {
  const dx = x2 - x1
  const dy = y2 - y1
  const len2 = dx * dx + dy * dy
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / len2))
  return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy))
}

function baselineHit(line: GeLine, x: number, y: number, grabTol: number, hitTol: number): 'start' | 'end' | 'body' | null {
  const pts = line.baseline
  if (pts.length < 2) return null
  if (Math.hypot(pts[0][0] - x, pts[0][1] - y) <= grabTol) return 'start'
  const last = pts[pts.length - 1]
  if (Math.hypot(last[0] - x, last[1] - y) <= grabTol) return 'end'
  for (let i = 1; i < pts.length; i++) {
    if (distToSegment(x, y, pts[i - 1], pts[i]) <= hitTol) return 'body'
  }
  return null
}

function typesetWordHit(
  page: GePage,
  visibleSignIds: ReadonlySet<string>,
  x: number,
  y: number,
): { lineId: string; signId: string; x: number } | null {
  const lines = page.lines ?? []
  // Walk in reverse paint order so the word drawn on top is picked when words overlap.
  for (let li = lines.length - 1; li >= 0; li--) {
    const line = lines[li]
    const wy = lineBaselineY(line)
    for (let wi = line.words.length - 1; wi >= 0; wi--) {
      const w = line.words[wi]
      if (!visibleSignIds.has(w.signId)) continue
      const sign = signById(page, w.signId)
      if (!sign || !sign.text) continue
      const fs = effectiveFontSize(page, line, w)
      const wx = wordDisplayX(w, sign)
      const width = Math.max(measureTypesetWidth(sign.text, fs), fs * 0.5)
      if (x >= wx && x <= wx + width && y >= wy - fs && y <= wy + fs * 0.25) {
        return { lineId: line.id, signId: w.signId, x: wx }
      }
    }
  }
  return null
}

function ShapeEl({
  shape,
  color,
  strong,
  dashed,
  lineMember,
}: {
  shape: GeShape
  color: string
  strong: number
  dashed?: boolean
  lineMember?: boolean
}) {
  // Layer colours from GE Editor are often pale; the picked sign gets a strong colour of its own.
  const strokeColor = strong > 0 ? HIGHLIGHT : lineMember ? BASELINE_SELECTED : color
  const common = {
    stroke: strokeColor,
    strokeWidth: strong === 2 ? 3.5 : strong === 1 ? 2.5 : lineMember ? 2.2 : 1.5,
    strokeDasharray: dashed ? '6 4' : undefined,
    vectorEffect: 'non-scaling-stroke' as const,
  }
  const fill = {
    fill: strokeColor,
    fillOpacity: strong === 2 ? 0.25 : strong === 1 ? 0.15 : lineMember ? 0.12 : 0.06,
  }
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
  | { kind: 'baseline'; start: Point; end: Point }
  | { kind: 'move-baseline'; lineId: string; mode: 'body' | 'start' | 'end'; start: Point; from: Point[]; current: Point[] }
  | { kind: 'move-word'; lineId: string; signId: string; startX: number; fromX: number; currentX: number }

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
  selectedLineId,
  hoverId,
  focus,
  tool,
  editable,
  typeset,
  lineToggleMode = false,
  overlayOpacity = 1,
  proposedLines = [],
  overlaps,
  onSelect,
  onSelectLine,
  onToggleSignInLine,
  onDraw,
  onDrawBaseline,
  onMoveBaseline,
  onMoveTypesetWord,
  onReshape,
  onImageError,
}: {
  page: GePage
  /** The graphic, resolved (an object URL for an image stored in the repository). */
  imageUrl: string
  visible: ReadonlySet<string>
  selectedId: string | null
  selectedLineId: string | null
  hoverId: string | null
  focus: FocusRequest | null
  /** Ignored (treated as "select") when the page is not editable. */
  tool: GeTool
  editable: boolean
  typeset: boolean
  /** While on, a plain click or tap on a sign toggles it in the selected line (like Shift+click). */
  lineToggleMode?: boolean
  overlayOpacity?: number
  proposedLines?: ProposedLine[]
  overlaps: ReadonlySet<string>
  onSelect: (id: string | null) => void
  onSelectLine: (id: string | null) => void
  onToggleSignInLine: (signId: string) => void
  /** A finished new shape (rounded, inside the surface). */
  onDraw: (shape: GeShape) => void
  onDrawBaseline: (baseline: [Point, Point]) => void
  onMoveBaseline: (lineId: string, baseline: Point[]) => void
  onMoveTypesetWord: (lineId: string, signId: string, ulx: number) => void
  onReshape: (id: string, shape: GeShape) => void
  onImageError: () => void
}) {
  const t = useTranslations('Genetic')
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
  // The vertex last tapped on the picked polygon or line: the "delete point" button removes it.
  const [selVertex, setSelVertex] = useState<{ id: string; index: number } | null>(null)
  const finishRef = useRef<((points: Point[], kind: 'polygon' | 'polyline') => void) | null>(null)
  const moveCleanup = useRef<(() => void) | null>(null)
  /** Image pixels per screen pixel, for drawing handles at a fixed screen size. */
  const [scale, setScale] = useState(1)
  const activeTool: GeTool = editable ? tool : 'select'
  // While Space is held, a drag moves the image whatever the tool.
  const spaceRef = useRef(false)
  const [spaceDown, setSpaceDown] = useState(false)
  // A pen has been used on this page: from then on, a finger moves the image instead of drawing.
  const penSeenRef = useRef(false)
  // Fingers on the image now; with two or more the gesture belongs to OpenSeadragon (pinch, move).
  const touchesRef = useRef(new Set<number>())
  const multiTouchRef = useRef(false)

  const visibleSignIds = useMemo(() => {
    const ids = new Set<string>()
    for (const l of page.layers) {
      if (!visible.has(l.id)) continue
      for (const s of l.signs) ids.add(s.id)
    }
    return ids
  }, [page, visible])

  // The handlers are registered once; they read the latest values from here.
  const latest = useRef({
    page,
    visible,
    visibleSignIds,
    selectedId,
    selectedLineId,
    activeTool,
    editable,
    typeset,
    lineToggleMode,
    onSelect,
    onSelectLine,
    onToggleSignInLine,
    onDraw,
    onDrawBaseline,
    onMoveBaseline,
    onMoveTypesetWord,
    onReshape,
    onImageError,
  })
  latest.current = {
    page,
    visible,
    visibleSignIds,
    selectedId,
    selectedLineId,
    activeTool,
    editable,
    typeset,
    lineToggleMode,
    onSelect,
    onSelectLine,
    onToggleSignInLine,
    onDraw,
    onDrawBaseline,
    onMoveBaseline,
    onMoveTypesetWord,
    onReshape,
    onImageError,
  }

  // A tool change drops points placed with the previous tool.
  useEffect(() => {
    pendingRef.current = null
    setPendingState(null)
    setSelVertex(null)
  }, [activeTool])

  // A marked vertex belongs to one picked sign and one shape; drop it when either changes.
  useEffect(() => {
    setSelVertex(null)
  }, [selectedId])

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
        zoomPerSecond: 2, // holding the + or - button; the default (1) does nothing
        minZoomLevel: 0.3,
        maxZoomLevel: 20,
        gestureSettingsMouse: { clickToZoom: false, dblClickToZoom: false },
        // OpenSeadragon zooms on a pen click by default, so every Apple Pencil tap
        // (placing a point, selecting a vertex) would also zoom the image.
        gestureSettingsPen: { clickToZoom: false, dblClickToZoom: false },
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

      // A IIIF-looking URL whose server has no info.json: retry once with the picture itself, then report.
      let retried = false
      v.addHandler('open-failed', () => {
        const fallback = retried ? null : tileFallbackSource(imageUrl, geTileSource(imageUrl))
        retried = true
        if (fallback) v.open(fallback)
        else latest.current.onImageError()
      })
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

      /** True when this press or click should move the image rather than draw or edit. */
      const navigates = (pointerType: string | undefined) => {
        if (pointerType === 'pen') penSeenRef.current = true
        if (spaceRef.current || multiTouchRef.current || latest.current.activeTool === 'pan') return true
        return pointerType === 'touch' && penSeenRef.current
      }

      v.addHandler('canvas-press', (e) => {
        if (navigates(e.pointerType)) return // OpenSeadragon moves the image
        const { page: p, visibleSignIds: visSigns, selectedId: sel, selectedLineId: selLineId, activeTool: t, editable: ed, typeset: ts } =
          latest.current
        const at = toImage(e.position)
        if (!at || !ed) return
        if (t === 'rect') {
          setDrag({ kind: 'rect', start: at, shape: rectFrom(at, at) })
          return
        }
        if (t === 'baseline') {
          setDrag({ kind: 'baseline', start: at, end: at })
          return
        }
        if (t !== 'select') return
        const orig = e.originalEvent as MouseEvent | undefined
        if (orig?.shiftKey || (latest.current.lineToggleMode && selLineId)) return
        const rad = pointerRadii(e.pointerType)
        if (ts) {
          const hitWord = typesetWordHit(p, visSigns, at[0], at[1])
          if (hitWord) {
            latest.current.onSelect(hitWord.signId)
            latest.current.onSelectLine(hitWord.lineId)
            setDrag({ kind: 'move-word', lineId: hitWord.lineId, signId: hitWord.signId, startX: at[0], fromX: hitWord.x, currentX: hitWord.x })
            return
          }
        }
        const selLine = selLineId ? (p.lines ?? []).find((l) => l.id === selLineId) : undefined
        const bHit = selLine ? baselineHit(selLine, at[0], at[1], imagePx(rad.grab), imagePx(rad.hit)) : null
        // Priority: baseline endpoints -> selected sign handles -> baseline body -> selected sign body.
        if (selLine && (bHit === 'start' || bHit === 'end')) {
          setDrag({ kind: 'move-baseline', lineId: selLine.id, mode: bHit, start: at, from: selLine.baseline, current: selLine.baseline })
          return
        }
        const sign = sel ? p.layers.flatMap((l) => l.signs).find((s) => s.id === sel) : undefined
        if (sign && isReshapable(sign.shape) && !ts) {
          const signHandle = handleAt(sign.shape, at[0], at[1], imagePx(rad.grab))
          if (signHandle) {
            setDrag({ kind: 'reshape', id: sign.id, handle: signHandle, start: at, from: sign.shape, shape: sign.shape })
            return
          }
        }
        if (selLine && bHit === 'body') {
          setDrag({ kind: 'move-baseline', lineId: selLine.id, mode: 'body', start: at, from: selLine.baseline, current: selLine.baseline })
          return
        }
        if (sign && isReshapable(sign.shape) && !ts && hitsShape(sign.shape, at[0], at[1], imagePx(rad.hit))) {
          setDrag({ kind: 'reshape', id: sign.id, handle: { kind: 'body' }, start: at, from: sign.shape, shape: sign.shape })
        }
      })

      // Where the pointer is during a drag (viewer pixels), for scrolling at the edge.
      let dragPos: OpenSeadragonNS.Point | null = null
      let edgeFrame = 0
      const edgeSpeed = (dist: number) => (dist < EDGE_PX ? Math.ceil(((EDGE_PX - Math.max(0, dist)) / EDGE_PX) * EDGE_SPEED) : 0)
      const stopEdgeScroll = () => {
        if (edgeFrame) cancelAnimationFrame(edgeFrame)
        edgeFrame = 0
        dragPos = null
      }
      // Near the edge, scroll a little every frame and redraw the drag at the same screen spot,
      // so a line can be drawn past what was on screen when it began.
      const edgeScroll = () => {
        edgeFrame = 0
        const el = containerRef.current
        if (!dragRef.current || !dragPos || !el) return
        const dx = edgeSpeed(el.clientWidth - dragPos.x) - edgeSpeed(dragPos.x)
        const dy = edgeSpeed(el.clientHeight - dragPos.y) - edgeSpeed(dragPos.y)
        if (dx === 0 && dy === 0) return
        v.viewport.panBy(v.viewport.deltaPointsFromPixels(new OpenSeadragon.Point(dx, dy)), true)
        updateDrag(dragPos)
        edgeFrame = requestAnimationFrame(edgeScroll)
      }

      v.addHandler('canvas-drag', (e) => {
        if (!dragRef.current || multiTouchRef.current) return
        e.preventDefaultAction = true // no panning while drawing or reshaping
        dragPos = e.position
        updateDrag(e.position)
        if (!edgeFrame) edgeFrame = requestAnimationFrame(edgeScroll)
      })

      function updateDrag(pos: OpenSeadragonNS.Point) {
        const d = dragRef.current
        if (!d) return
        const at = toImage(pos)
        if (!at) return
        const { page: p } = latest.current
        if (d.kind === 'baseline') {
          setDrag({ ...d, end: [at[0], d.start[1]] })
          return
        }
        if (d.kind === 'move-word') {
          const nextX = Math.max(0, Math.min(p.width, d.fromX + (at[0] - d.startX)))
          setDrag({ ...d, currentX: nextX })
          return
        }
        if (d.kind === 'move-baseline') {
          const dx = at[0] - d.start[0]
          const dy = at[1] - d.start[1]
          let nextPts: Point[]
          if (d.mode === 'body') {
            nextPts = d.from.map(([x, y]) => [x, Math.max(0, Math.min(p.height, y + dy))])
          } else if (d.mode === 'start') {
            nextPts = d.from.map(([x, y], idx) => (idx === 0 ? [Math.max(0, Math.min(p.width, x + dx)), y] : [x, y]))
          } else {
            const lastIdx = d.from.length - 1
            nextPts = d.from.map(([x, y], idx) => (idx === lastIdx ? [Math.max(0, Math.min(p.width, x + dx)), y] : [x, y]))
          }
          setDrag({ ...d, current: nextPts })
          return
        }
        let shape: GeShape
        if (d.kind === 'rect') shape = rectFrom(d.start, at)
        else {
          shape = dragHandle(d.from, d.handle, at[0] - d.start[0], at[1] - d.start[1])
          if (d.handle.kind === 'body') shape = keepInside(shape, p.width, p.height)
        }
        setDrag({ ...d, shape })
      }

      v.addHandler('canvas-release', () => {
        stopEdgeScroll()
        const d = dragRef.current
        if (!d) return
        setDrag(null)
        const { page: p } = latest.current
        if (d.kind === 'baseline') {
          if (Math.abs(d.end[0] - d.start[0]) >= 2) {
            const fitted = fitBaseline([d.start, d.end], p.width, p.height)
            if (fitted.length >= 2 && fitted[0][0] !== fitted[1][0]) {
              latest.current.onDrawBaseline([fitted[0], fitted[1]])
            }
          }
          return
        }
        if (d.kind === 'move-word') {
          const rounded = Math.round(d.currentX)
          if (rounded !== Math.round(d.fromX)) {
            latest.current.onMoveTypesetWord(d.lineId, d.signId, rounded)
          }
          return
        }
        if (d.kind === 'move-baseline') {
          const fitted = fitBaseline(d.current, p.width, p.height)
          const nonDegenerate =
            fitted.length >= 2 &&
            Math.hypot(fitted[fitted.length - 1][0] - fitted[0][0], fitted[fitted.length - 1][1] - fitted[0][1]) >= 2
          if (nonDegenerate && JSON.stringify(fitted) !== JSON.stringify(d.from)) {
            latest.current.onMoveBaseline(d.lineId, fitted)
          }
          return
        }
        const shape = fitShape(d.shape, p.width, p.height)
        if (d.kind === 'rect') {
          if (isUsable(shape)) latest.current.onDraw(shape)
        } else if (isUsable(shape) && JSON.stringify(shape) !== JSON.stringify(d.from)) {
          latest.current.onReshape(d.id, shape)
        }
      })

      v.addHandler('canvas-click', (e) => {
        if (!e.quick || navigates((e.originalEvent as PointerEvent | undefined)?.pointerType)) return
        const {
          page: p,
          visible: vis,
          visibleSignIds: visSigns,
          activeTool: t,
          selectedId: sel,
          selectedLineId: selLineId,
          editable: ed,
          typeset: ts,
          lineToggleMode: toggleMode,
        } = latest.current
        const pend = pendingRef.current
        const rad = pointerRadii((e.originalEvent as PointerEvent | undefined)?.pointerType)
        const at = toImage(e.position)
        if (!at) return
        if (t === 'polygon' || t === 'polyline') {
          const pts = pend?.points ?? []
          // Clicking the first point again closes a polygon.
          const first = pts[0]
          if (t === 'polygon' && pts.length >= 3 && first && Math.hypot(first[0] - at[0], first[1] - at[1]) <= imagePx(rad.grab)) {
            finishPending(pts, t)
            return
          }
          setPending({ points: [...pts, at], hover: at })
          return
        }
        if (t !== 'select') return
        const orig = e.originalEvent as MouseEvent | undefined
        // Shift-click (or any click while the line-toggle mode is on) on a sign toggles its membership in the selected line.
        if (ed && (orig?.shiftKey || toggleMode) && selLineId) {
          const hitSign = signAt(p.layers, vis, at[0], at[1], imagePx(rad.hit))
          if (hitSign) {
            latest.current.onToggleSignInLine(hitSign.id)
            return
          }
        }
        // Alt/Option-click on a point of the picked polygon or line removes that point.
        if (ed && orig?.altKey && sel) {
          const sign = p.layers.flatMap((l) => l.signs).find((s) => s.id === sel)
          const h = sign && handleAt(sign.shape, at[0], at[1], imagePx(rad.grab))
          if (sign && h?.kind === 'vertex') {
            const next = removeVertex(sign.shape, h.index)
            if (next !== sign.shape) latest.current.onReshape(sign.id, next)
            return
          }
        }
        // A tap on a vertex of the picked polygon or line marks it, for the "delete point" button.
        if (ed && sel && !ts) {
          const sign = p.layers.flatMap((l) => l.signs).find((s) => s.id === sel)
          const h = sign && isReshapable(sign.shape) ? handleAt(sign.shape, at[0], at[1], imagePx(rad.grab)) : null
          if (sign && h?.kind === 'vertex') {
            setSelVertex({ id: sign.id, index: h.index })
            return
          }
        }
        if (ts) {
          const hitWord = typesetWordHit(p, visSigns, at[0], at[1])
          if (hitWord) {
            latest.current.onSelect(hitWord.signId)
            latest.current.onSelectLine(hitWord.lineId)
            return
          }
        }
        const hitSign = signAt(p.layers, vis, at[0], at[1], imagePx(rad.hit))
        if (hitSign) {
          latest.current.onSelect(hitSign.id)
          return
        }
        const hitLine = (p.lines ?? []).find((ln) => baselineHit(ln, at[0], at[1], imagePx(rad.grab), imagePx(rad.hit)) !== null)
        if (hitLine) {
          latest.current.onSelectLine(hitLine.id)
          return
        }
        latest.current.onSelect(null)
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

      // Count fingers. A second finger hands the gesture to OpenSeadragon: drop the drag the first one began.
      const onTouchDown = (ev: PointerEvent) => {
        if (ev.pointerType !== 'touch') return
        touchesRef.current.add(ev.pointerId)
        if (touchesRef.current.size >= 2 && !multiTouchRef.current) {
          multiTouchRef.current = true
          stopEdgeScroll()
          setDrag(null)
        }
      }
      const onTouchUp = (ev: PointerEvent) => {
        if (ev.pointerType !== 'touch') return
        touchesRef.current.delete(ev.pointerId)
        if (touchesRef.current.size === 0) multiTouchRef.current = false
      }
      const el = containerRef.current
      el.addEventListener('pointerdown', onTouchDown, true)
      for (const type of ['pointerup', 'pointercancel'] as const) window.addEventListener(type, onTouchUp, true)
      moveCleanup.current = () => {
        stopEdgeScroll()
        el.removeEventListener('pointermove', onMove)
        el.removeEventListener('pointerdown', onTouchDown, true)
        for (const type of ['pointerup', 'pointercancel'] as const) window.removeEventListener(type, onTouchUp, true)
      }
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

  // Space held: a drag moves the image, with every tool.
  useEffect(() => {
    const setSpace = (down: boolean) => {
      spaceRef.current = down
      setSpaceDown(down)
    }
    const onDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return
      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault() // not "scroll the page" or "press the focused button"
        if (!spaceRef.current) setSpace(true)
      }
    }
    const onUp = (e: KeyboardEvent) => {
      if (e.key !== ' ' && e.code !== 'Space') return
      if (!isTypingTarget(e.target)) e.preventDefault()
      setSpace(false)
    }
    const onBlur = () => setSpace(false)
    window.addEventListener('keydown', onDown, true)
    window.addEventListener('keyup', onUp, true)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onDown, true)
      window.removeEventListener('keyup', onUp, true)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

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
        setPending((pd) => (pd ? withoutLastPoint(pd) : null))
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
  const selectedLineWords = useMemo(() => {
    const ln = selectedLineId ? (page.lines ?? []).find((l) => l.id === selectedLineId) : undefined
    return new Set(ln?.words.map((w) => w.signId) ?? [])
  }, [page.lines, selectedLineId])

  const drawn = useMemo(() => page.layers.filter((l) => visible.has(l.id)), [page, visible])
  const base = useMemo(
    () =>
      drawn.map((l) => (
        <g key={l.id} data-layer={l.id}>
          {l.signs.map((s) =>
            s.id === selectedId || s.id === hoverId ? null : (
              <ShapeEl key={s.id} shape={s.shape} color={layerColor(l)} strong={0} lineMember={selectedLineWords.has(s.id)} />
            ),
          )}
        </g>
      )),
    [drawn, selectedId, hoverId, selectedLineWords],
  )
  // The selected and hovered signs are drawn last, so they are on top; a sign being reshaped is drawn as dragged.
  const top = drawn.flatMap((l) =>
    l.signs
      .filter((s) => s.id === selectedId || s.id === hoverId)
      .map((s) => ({ s, shape: drag?.kind === 'reshape' && drag.id === s.id ? drag.shape : s.shape, color: layerColor(l) })),
  )
  const selectedTop = top.find((x) => x.s.id === selectedId)
  const handles =
    editable && activeTool === 'select' && !typeset && selectedTop && isReshapable(selectedTop.shape)
      ? handlePoints(selectedTop.shape)
      : []
  // Handles are drawn larger on a touch screen, where they are also grabbed from further away.
  const coarse = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches
  const hs = (coarse ? 12 : 7) * scale // handle size in image pixels (screen pixels times the scale)
  const markedVertex =
    selVertex && handles.length > 0 && selectedTop?.s.id === selVertex.id && 'points' in selectedTop.shape && selVertex.index < selectedTop.shape.points.length
      ? selVertex.index
      : null
  const canDeleteVertex = markedVertex !== null && canRemoveVertex(selectedTop!.shape, markedVertex)
  const pendingShape: GeShape | null =
    pending && (activeTool === 'polygon' || activeTool === 'polyline')
      ? { kind: 'polyline', points: pending.hover ? [...pending.points, pending.hover] : pending.points }
      : null

  const lines = page.lines ?? []

  return (
    <div className="relative w-full h-full bg-[var(--ds-surface-2)]">
      <div
        ref={containerRef}
        className="w-full h-full"
        style={{ cursor: spaceDown || activeTool === 'pan' ? 'grab' : activeTool === 'select' ? undefined : 'crosshair' }}
        data-testid="ge-viewer"
        data-tool={activeTool}
        data-typeset={typeset ? 'true' : 'false'}
      />
      {pending && (activeTool === 'polygon' || activeTool === 'polyline') && (
        <div
          className="absolute left-1/2 -translate-x-1/2 bottom-3 z-10 flex items-center gap-2 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg)]/95 p-1.5 shadow-lg"
          role="toolbar"
          aria-label={t('pointsBar')}
          data-testid="ge-pending-bar"
        >
          <button
            type="button"
            className={`${BAR_BUTTON} bg-[var(--ds-primary)] text-white border-[var(--ds-primary)]`}
            disabled={!canFinishPoints(activeTool, pending.points)}
            onClick={() => finishRef.current?.(pending.points, activeTool)}
            data-testid="ge-pending-finish"
          >
            {t('pointsFinish')}
          </button>
          <button
            type="button"
            className={`${BAR_BUTTON} border-[var(--ds-border)] hover:bg-[var(--ds-surface)]`}
            onClick={() => setPending((pd) => (pd ? withoutLastPoint(pd) : null))}
            data-testid="ge-pending-undo"
          >
            {t('pointsUndo')}
          </button>
          <button
            type="button"
            className={`${BAR_BUTTON} border-[var(--ds-border)] hover:bg-[var(--ds-surface)]`}
            onClick={() => setPending(null)}
            data-testid="ge-pending-cancel"
          >
            {t('pointsCancel')}
          </button>
        </div>
      )}
      {!pending && canDeleteVertex && selectedTop && (
        <div
          className="absolute left-1/2 -translate-x-1/2 bottom-3 z-10 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg)]/95 p-1.5 shadow-lg"
          data-testid="ge-vertex-bar"
        >
          <button
            type="button"
            className={`${BAR_BUTTON} border-red-600 text-red-700 dark:text-red-400 hover:bg-[var(--ds-surface)]`}
            onClick={() => {
              const next = removeVertex(selectedTop.shape, markedVertex!)
              setSelVertex(null)
              if (next !== selectedTop.shape) onReshape(selectedTop.s.id, next)
            }}
            data-testid="ge-vertex-delete"
          >
            {t('deletePoint')}
          </button>
        </div>
      )}
      {overlay &&
        createPortal(
          <svg
            viewBox={`0 0 ${page.width} ${page.height}`}
            preserveAspectRatio="none"
            width="100%"
            height="100%"
            style={{ display: 'block', overflow: 'visible' }}
          >
            <g opacity={typeset ? Math.min(overlayOpacity, 0.32) : overlayOpacity}>
              {base}
              {top.map(({ s, shape, color }) => (
                <ShapeEl key={s.id} shape={shape} color={color} strong={s.id === selectedId ? 2 : 1} />
              ))}
            </g>

            {lines.length > 0 && (
              <g data-testid="ge-baselines">
                {lines.map((ln) => {
                  const pts = drag?.kind === 'move-baseline' && drag.lineId === ln.id ? drag.current : ln.baseline
                  if (pts.length < 2) return null
                  const isSel = ln.id === selectedLineId
                  const ptsStr = pts.map(([x, y]) => `${x},${y}`).join(' ')
                  const badgeSize = Math.max(12 * scale, 10)
                  return (
                    <g key={ln.id} data-testid="ge-baseline" data-line={ln.id}>
                      <polyline
                        points={ptsStr}
                        fill="none"
                        stroke={isSel ? BASELINE_SELECTED : BASELINE_COLOR}
                        strokeWidth={isSel ? 3 : 1.75}
                        strokeDasharray={typeset && !isSel ? '4 4' : undefined}
                        vectorEffect="non-scaling-stroke"
                      />
                      {ln.n && (
                        <g transform={`translate(${pts[0][0]}, ${pts[0][1]})`}>
                          <rect
                            x={-badgeSize * 1.95}
                            y={-badgeSize * 0.6}
                            width={badgeSize * 1.25}
                            height={badgeSize * 1.15}
                            rx={badgeSize * 0.25}
                            fill={isSel ? BASELINE_SELECTED : BASELINE_COLOR}
                            fillOpacity={0.92}
                          />
                          <text
                            x={-badgeSize * 1.325}
                            y={badgeSize * 0.22}
                            textAnchor="middle"
                            fontSize={badgeSize * 0.8}
                            fontFamily="sans-serif"
                            fontWeight="bold"
                            fill="#ffffff"
                          >
                            {ln.n}
                          </text>
                        </g>
                      )}
                      {editable && activeTool === 'select' && isSel && (
                        <>
                          <circle
                            cx={pts[0][0]}
                            cy={pts[0][1]}
                            r={hs * 0.65}
                            fill="#ffffff"
                            stroke={BASELINE_SELECTED}
                            strokeWidth={2}
                            vectorEffect="non-scaling-stroke"
                            data-testid="ge-baseline-handle"
                          />
                          <circle
                            cx={pts[pts.length - 1][0]}
                            cy={pts[pts.length - 1][1]}
                            r={hs * 0.65}
                            fill="#ffffff"
                            stroke={BASELINE_SELECTED}
                            strokeWidth={2}
                            vectorEffect="non-scaling-stroke"
                            data-testid="ge-baseline-handle"
                          />
                        </>
                      )}
                    </g>
                  )
                })}
              </g>
            )}

            {drag?.kind === 'baseline' && (
              <line
                x1={drag.start[0]}
                y1={drag.start[1]}
                x2={drag.end[0]}
                y2={drag.end[1]}
                stroke={BASELINE_SELECTED}
                strokeWidth={2.5}
                strokeDasharray="6 4"
                vectorEffect="non-scaling-stroke"
                data-testid="ge-baseline-pending"
              />
            )}

            {proposedLines.length > 0 && (
              <g data-testid="ge-proposed-baselines">
                {proposedLines.map((prop, idx) => (
                  <line
                    key={idx}
                    x1={prop.baseline[0][0]}
                    y1={prop.baseline[0][1]}
                    x2={prop.baseline[1][0]}
                    y2={prop.baseline[1][1]}
                    stroke="#d97706"
                    strokeWidth={2.25}
                    strokeDasharray="8 5"
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
              </g>
            )}

            {typeset && lines.length > 0 && (
              <g data-testid="ge-typeset-layer">
                {lines.map((ln) => {
                  const pts = drag?.kind === 'move-baseline' && drag.lineId === ln.id ? drag.current : ln.baseline
                  const wy = pts.length > 0 ? pts.reduce((s, [, y]) => s + y, 0) / pts.length : 0
                  return ln.words.map((w) => {
                    if (!visibleSignIds.has(w.signId)) return null
                    const sign = signById(page, w.signId)
                    if (!sign || !sign.text) return null
                    const fs = effectiveFontSize(page, ln, w)
                    const wx = drag?.kind === 'move-word' && drag.signId === w.signId ? drag.currentX : wordDisplayX(w, sign)
                    const width = measureTypesetWidth(sign.text, fs)
                    const isOverlap = overlaps.has(w.signId)
                    const isSel = w.signId === selectedId
                    const pad = fs * 0.08
                    return (
                      <g
                        key={`${ln.id}:${w.signId}`}
                        data-testid="ge-typeset-word"
                        data-sign={w.signId}
                        data-overlap={isOverlap ? 'true' : undefined}
                      >
                        <rect
                          x={wx - pad}
                          y={wy - fs * 0.92}
                          width={Math.max(width + pad * 2, fs * 0.4)}
                          height={fs * 1.15}
                          rx={fs * 0.08}
                          fill={isOverlap ? 'rgba(254, 226, 226, 0.72)' : 'rgba(255, 255, 255, 0.94)'}
                          stroke={isSel ? BASELINE_SELECTED : isOverlap ? '#dc2626' : 'rgba(15, 23, 42, 0.16)'}
                          strokeWidth={isSel ? 2 : isOverlap ? 1.5 : 0.75}
                          strokeDasharray={isOverlap && !isSel ? '4 2' : undefined}
                          vectorEffect="non-scaling-stroke"
                        />
                        <text
                          x={wx}
                          y={wy}
                          fontSize={fs}
                          fontFamily={TYPESET_FONT_FAMILY}
                          dominantBaseline="alphabetic"
                          fill={isOverlap ? '#991b1b' : '#111827'}
                        >
                          {sign.text}
                        </text>
                      </g>
                    )
                  })
                })}
              </g>
            )}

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
                strokeWidth={handle.kind === 'vertex' && handle.index === markedVertex ? 3 : 1}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {drag?.kind === 'rect' && <ShapeEl shape={drag.shape} color={HIGHLIGHT} strong={1} dashed />}
            {pendingShape && (
              <g data-testid="ge-pending">
                <ShapeEl shape={pendingShape} color={HIGHLIGHT} strong={1} dashed />
                {pending!.points.map(([x, y], i) => (
                  <circle key={i} cx={x} cy={y} r={(i === 0 && coarse ? hs * 1.4 : hs) / 2} fill={i === 0 ? '#ffffff' : HIGHLIGHT} stroke={HIGHLIGHT} vectorEffect="non-scaling-stroke" />
                ))}
              </g>
            )}
          </svg>,
          overlay,
        )}
    </div>
  )
}
