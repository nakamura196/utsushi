import { panIntoView } from '@/lib/viewer-pan'

const view = { x: 0, y: 0, width: 100, height: 100 }

describe('panIntoView', () => {
  it('stays when the whole target is in view', () => {
    expect(panIntoView({ x: 0, y: 10, width: 100, height: 90 }, view)).toBeNull()
  })
  it('brings a target outside to the middle, along the axes it is outside of', () => {
    expect(panIntoView({ x: 120, y: 40, width: 10, height: 10 }, view)).toEqual({ x: 75, y: 0 })
    expect(panIntoView({ x: 40, y: -20, width: 10, height: 10 }, view)).toEqual({ x: 0, y: -65 })
  })
  it('shows the beginning of a target that does not fit', () => {
    expect(panIntoView({ x: 40, y: 50, width: 10, height: 300 }, view)).toEqual({ x: 0, y: 45 })
  })
})
