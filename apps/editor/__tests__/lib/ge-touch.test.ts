import { describe, expect, it } from 'vitest'
import { canFinishPoints, canRemoveVertex, pointerRadii, pointsNeeded, withoutLastPoint } from '@/lib/ge-touch'

describe('pointerRadii', () => {
  it('keeps the small radii for mouse and pen', () => {
    expect(pointerRadii('mouse')).toEqual({ grab: 8, hit: 6 })
    expect(pointerRadii('pen')).toEqual({ grab: 8, hit: 6 })
    expect(pointerRadii(undefined)).toEqual({ grab: 8, hit: 6 })
  })
  it('uses larger radii for a finger', () => {
    const r = pointerRadii('touch')
    expect(r.grab).toBeGreaterThanOrEqual(20)
    expect(r.hit).toBeGreaterThanOrEqual(14)
  })
})

describe('finishing placed points', () => {
  it('needs 3 distinct points for a polygon and 2 for a line', () => {
    expect(pointsNeeded('polygon')).toBe(3)
    expect(pointsNeeded('polyline')).toBe(2)
    expect(canFinishPoints('polygon', [[0, 0], [1, 1]])).toBe(false)
    expect(canFinishPoints('polygon', [[0, 0], [1, 1], [2, 0]])).toBe(true)
    expect(canFinishPoints('polyline', [[0, 0], [5, 5]])).toBe(true)
  })
  it('does not count repeated points', () => {
    expect(canFinishPoints('polyline', [[3, 3], [3, 3]])).toBe(false)
  })
  it('takes back one point, then everything', () => {
    expect(withoutLastPoint({ points: [[0, 0], [1, 1]] })).toEqual({ points: [[0, 0]] })
    expect(withoutLastPoint({ points: [[0, 0]] })).toBeNull()
  })
})

describe('canRemoveVertex', () => {
  it('allows removal only while the shape keeps its minimum', () => {
    const tri = { kind: 'polygon', points: [[0, 0], [10, 0], [10, 10]] } as const
    const quad = { kind: 'polygon', points: [[0, 0], [10, 0], [10, 10], [0, 10]] } as const
    expect(canRemoveVertex(tri as never, 0)).toBe(false)
    expect(canRemoveVertex(quad as never, 0)).toBe(true)
  })
})
