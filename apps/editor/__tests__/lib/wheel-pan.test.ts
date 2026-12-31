import { wheelPan } from '@/lib/wheel-pan'

const turn = (over: Partial<WheelEvent>) =>
  ({ deltaX: 0, deltaY: 0, deltaMode: 0, shiftKey: false, ctrlKey: false, metaKey: false, ...over }) as WheelEvent

describe('wheelPan', () => {
  it('zooms with the plain wheel unless the setting says otherwise', () => {
    expect(wheelPan(turn({ deltaY: 100 }), false)).toBeNull()
    expect(wheelPan(turn({ deltaY: 100 }), true)).toEqual({ x: 0, y: 100 })
  })
  it('always zooms with Ctrl', () => {
    expect(wheelPan(turn({ deltaY: 100, ctrlKey: true }), true)).toBeNull()
  })
  it('moves sideways with a sideways turn or with Shift, whatever the setting', () => {
    for (const pans of [true, false]) {
      expect(wheelPan(turn({ deltaX: 100 }), pans)).toEqual({ x: 100, y: 0 })
      expect(wheelPan(turn({ deltaX: 100, shiftKey: true }), pans)).toEqual({ x: 100, y: 0 })
      expect(wheelPan(turn({ deltaY: 100, shiftKey: true }), pans)).toEqual({ x: 100, y: 0 })
    }
  })
  it('counts lines as pixels', () => {
    expect(wheelPan(turn({ deltaY: 3, deltaMode: 1 }), true)).toEqual({ x: 0, y: 120 })
  })
})
