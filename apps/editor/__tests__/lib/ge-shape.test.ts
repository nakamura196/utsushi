import { describe, expect, it } from 'vitest'
import {
  dragHandle,
  fitShape,
  handleAt,
  handlePoints,
  isReshapable,
  isUsable,
  keepInside,
  newSignId,
  rectFrom,
  removeVertex,
} from '@/lib/ge-shape'
import type { GeShape } from '@/lib/ge-profile'

const rect: GeShape = { kind: 'rect', ulx: 10, uly: 20, lrx: 50, lry: 60 }
const tri: GeShape = { kind: 'polygon', points: [[0, 0], [10, 0], [5, 8]] }

describe('fitShape', () => {
  it('rounds to whole pixels and keeps inside the surface', () => {
    expect(fitShape({ kind: 'rect', ulx: -3.2, uly: 4.6, lrx: 120.4, lry: 9.4 }, 100, 50)).toEqual({
      kind: 'rect', ulx: 0, uly: 5, lrx: 100, lry: 9,
    })
    expect(fitShape({ kind: 'polyline', points: [[1.4, -2], [200, 30.5]] }, 100, 50)).toEqual({
      kind: 'polyline', points: [[1, 0], [100, 31]],
    })
  })

  it('puts the corners of a rectangle in order', () => {
    expect(fitShape({ kind: 'rect', ulx: 50, uly: 60, lrx: 10, lry: 20 }, 100, 100)).toEqual(rect)
  })
})

describe('rectFrom / isUsable', () => {
  it('makes a rectangle from two corners in any order', () => {
    expect(rectFrom([50, 20], [10, 60])).toEqual(rect)
  })
  it('drops shapes too small to keep', () => {
    expect(isUsable(rectFrom([5, 5], [5, 9]))).toBe(false)
    expect(isUsable(rect)).toBe(true)
    expect(isUsable({ kind: 'polygon', points: [[0, 0], [1, 1], [0, 0]] })).toBe(false)
    expect(isUsable(tri)).toBe(true)
    expect(isUsable({ kind: 'polyline', points: [[0, 0], [0, 0]] })).toBe(false)
    expect(isUsable({ kind: 'polyline', points: [[0, 0], [3, 0]] })).toBe(true)
  })
})

describe('handles', () => {
  it('has 4 corners and 4 edges for a rectangle, one per point otherwise, none for freehand', () => {
    expect(handlePoints(rect)).toHaveLength(8)
    expect(handlePoints(tri).map((h) => h.at)).toEqual(tri.points)
    expect(handlePoints({ kind: 'freehand', points: [[0, 0], [1, 1]] })).toEqual([])
    expect(isReshapable({ kind: 'freehand', points: [] })).toBe(false)
  })

  it('finds the nearest handle within the tolerance', () => {
    expect(handleAt(rect, 11, 21, 3)).toEqual({ kind: 'corner', corner: 'nw' })
    expect(handleAt(rect, 30, 61, 3)).toEqual({ kind: 'edge', edge: 's' })
    expect(handleAt(rect, 30, 40, 3)).toBeNull()
    expect(handleAt(tri, 9, 1, 2)).toEqual({ kind: 'vertex', index: 1 })
  })
})

describe('dragHandle', () => {
  it('moves a corner, an edge or the whole rectangle', () => {
    expect(dragHandle(rect, { kind: 'corner', corner: 'se' }, 5, -10)).toEqual({ kind: 'rect', ulx: 10, uly: 20, lrx: 55, lry: 50 })
    expect(dragHandle(rect, { kind: 'edge', edge: 'w' }, -4, 99)).toEqual({ kind: 'rect', ulx: 6, uly: 20, lrx: 50, lry: 60 })
    expect(dragHandle(rect, { kind: 'body' }, 1, 2)).toEqual({ kind: 'rect', ulx: 11, uly: 22, lrx: 51, lry: 62 })
  })

  it('flips a rectangle dragged past its opposite side', () => {
    expect(dragHandle(rect, { kind: 'edge', edge: 'e' }, -60, 0)).toEqual({ kind: 'rect', ulx: -10, uly: 20, lrx: 10, lry: 60 })
  })

  it('moves one point of a polygon, or all of them', () => {
    expect(dragHandle(tri, { kind: 'vertex', index: 2 }, 1, 1)).toEqual({ kind: 'polygon', points: [[0, 0], [10, 0], [6, 9]] })
    expect(dragHandle(tri, { kind: 'body' }, 2, 3)).toEqual({ kind: 'polygon', points: [[2, 3], [12, 3], [7, 11]] })
  })
})

describe('keepInside', () => {
  it('shifts a moved shape back inside without changing its size', () => {
    expect(keepInside({ kind: 'rect', ulx: -5, uly: 90, lrx: 15, lry: 110 }, 100, 100)).toEqual({
      kind: 'rect', ulx: 0, uly: 80, lrx: 20, lry: 100,
    })
    expect(keepInside(rect, 100, 100)).toBe(rect)
  })
})

describe('removeVertex', () => {
  it('removes a point but keeps the minimum', () => {
    const quad: GeShape = { kind: 'polygon', points: [[0, 0], [10, 0], [10, 10], [0, 10]] }
    expect(removeVertex(quad, 1)).toEqual({ kind: 'polygon', points: [[0, 0], [10, 10], [0, 10]] })
    expect(removeVertex(tri, 0)).toBe(tri)
    expect(removeVertex({ kind: 'polyline', points: [[0, 0], [1, 1]] }, 0)).toEqual({ kind: 'polyline', points: [[0, 0], [1, 1]] })
  })
})

describe('newSignId', () => {
  it('makes a z_ id not on the page', () => {
    const seq = [0, 0, 0, 0, 0, 0, 0, 0, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]
    let i = 0
    const id = newSignId(new Set(['z_aaaaaaaa']), () => seq[i++])
    expect(id).toBe('z_ssssssss')
    expect(newSignId(new Set())).toMatch(/^z_[a-z0-9]{8}$/)
  })
})
