import { renderHook, act } from '@testing-library/react'
import { editsApart, useHistory } from '@/lib/useHistory'

describe('useHistory', () => {
  it('starts with no undo/redo available', () => {
    const { result } = renderHook(() => useHistory(0))
    expect(result.current.state).toBe(0)
    expect(result.current.canUndo).toBe(false)
    expect(result.current.canRedo).toBe(false)
  })

  it('records edits and walks them back with undo (#236)', () => {
    const { result } = renderHook(() => useHistory(0))

    act(() => result.current.set(1))
    act(() => result.current.set(2))
    expect(result.current.state).toBe(2)
    expect(result.current.canUndo).toBe(true)

    act(() => result.current.undo())
    expect(result.current.state).toBe(1)
    act(() => result.current.undo())
    expect(result.current.state).toBe(0)
    expect(result.current.canUndo).toBe(false)
  })

  it('redoes an undone edit', () => {
    const { result } = renderHook(() => useHistory(0))

    act(() => result.current.set(1))
    act(() => result.current.undo())
    expect(result.current.state).toBe(0)
    expect(result.current.canRedo).toBe(true)

    act(() => result.current.redo())
    expect(result.current.state).toBe(1)
    expect(result.current.canRedo).toBe(false)
  })

  it('counts edits, takes them off on undo, and starts again with a new document', () => {
    const { result } = renderHook(() => useHistory(0))
    act(() => result.current.set(1))
    act(() => result.current.set(1)) // changes nothing
    act(() => result.current.set(2))
    expect(result.current.edits).toHaveLength(2)
    act(() => result.current.undo())
    expect(result.current.edits).toHaveLength(1)
    act(() => result.current.redo())
    expect(result.current.edits).toHaveLength(2)
    act(() => result.current.reset(5))
    expect(result.current.edits).toHaveLength(0)
  })

  it('tells how far a value is from the saved one, on whichever side of it', () => {
    const { result } = renderHook(() => useHistory('a'))
    const edit = (value: string) => act(() => result.current.set(value))
    const apart = () => editsApart(saved, result.current.edits)
    edit('b')
    edit('c')
    edit('d')
    const saved = result.current.edits
    expect(apart()).toBe(0)
    act(() => result.current.undo())
    expect(apart()).toBe(1)
    act(() => result.current.undo())
    expect(apart()).toBe(2)
    act(() => result.current.redo())
    act(() => result.current.redo())
    expect(apart()).toBe(0)
    // Two back and two others: four steps, although there are as many edits as when it was saved.
    act(() => result.current.undo())
    act(() => result.current.undo())
    edit('x')
    expect(apart()).toBe(3)
    edit('y')
    expect(apart()).toBe(4)
    act(() => result.current.undo())
    act(() => result.current.redo())
    expect(apart()).toBe(4)
  })

  it('accepts a functional updater', () => {
    const { result } = renderHook(() => useHistory(10))
    act(() => result.current.set(prev => prev + 5))
    expect(result.current.state).toBe(15)
    act(() => result.current.undo())
    expect(result.current.state).toBe(10)
  })

  it('clears the redo stack once a new edit is made', () => {
    const { result } = renderHook(() => useHistory(0))

    act(() => result.current.set(1))
    act(() => result.current.set(2))
    act(() => result.current.undo()) // back to 1, future = [2]
    expect(result.current.canRedo).toBe(true)

    act(() => result.current.set(9)) // a fresh edit invalidates the redo branch
    expect(result.current.canRedo).toBe(false)
    expect(result.current.state).toBe(9)
  })

  it('ignores a no-op set so it does not create an empty undo step', () => {
    const { result } = renderHook(() => useHistory(0))
    act(() => result.current.set(0))
    expect(result.current.canUndo).toBe(false)
  })

  it('reset replaces the value and clears history (new document load)', () => {
    const { result } = renderHook(() => useHistory<number>(0))

    act(() => result.current.set(1))
    act(() => result.current.set(2))
    expect(result.current.canUndo).toBe(true)

    act(() => result.current.reset(100))
    expect(result.current.state).toBe(100)
    // A freshly loaded document must not be undoable back into the old one.
    expect(result.current.canUndo).toBe(false)
    expect(result.current.canRedo).toBe(false)
  })
})
