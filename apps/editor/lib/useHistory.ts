import { useReducer, useCallback } from 'react'

// Generic undo/redo history for a single piece of immutable state.
//
// Implemented as a reducer so every transition is pure — this is
// StrictMode-safe, unlike the "push onto a ref inside a setState updater"
// approach, which double-records when React invokes updaters twice in dev.
//
// `set` records the prior value before applying an edit (this is what later
// `undo` walks back). `reset` replaces the value AND clears history — use it
// when a brand-new document is loaded, so the previous document's edits are not
// reachable via undo.

type Updater<T> = T | ((prev: T) => T)

interface HistoryState<T> {
  past: T[]
  present: T
  future: T[]
  /** A number for each edit between the value that was loaded and the present one. */
  edits: number[]
  /** The same for the edits that were undone, the next one to redo first. */
  undone: number[]
  lastEdit: number
}

type Action<T> =
  | { type: 'set'; updater: Updater<T> }
  | { type: 'reset'; value: T }
  | { type: 'undo' }
  | { type: 'redo' }

// Bound the stack so a long correction session cannot grow memory without
// limit. 100 steps is far more than the "1つ前に戻したい" the request asks for.
const LIMIT = 100

function isUpdaterFn<T>(u: Updater<T>): u is (prev: T) => T {
  return typeof u === 'function'
}

function reducer<T>(state: HistoryState<T>, action: Action<T>): HistoryState<T> {
  switch (action.type) {
    case 'set': {
      const next = isUpdaterFn(action.updater)
        ? action.updater(state.present)
        : action.updater
      // No-op edits must not create an empty undo step.
      if (Object.is(next, state.present)) return state
      const past = [...state.past, state.present]
      if (past.length > LIMIT) past.shift()
      const lastEdit = state.lastEdit + 1
      return { past, present: next, future: [], edits: [...state.edits, lastEdit], undone: [], lastEdit }
    }
    case 'reset': {
      if (
        Object.is(action.value, state.present) &&
        state.past.length === 0 &&
        state.future.length === 0 &&
        state.edits.length === 0
      ) {
        return state
      }
      return { past: [], present: action.value, future: [], edits: [], undone: [], lastEdit: 0 }
    }
    case 'undo': {
      if (state.past.length === 0) return state
      const previous = state.past[state.past.length - 1]
      return {
        ...state,
        edits: state.edits.slice(0, -1),
        undone: [...state.edits.slice(-1), ...state.undone],
        past: state.past.slice(0, -1),
        present: previous,
        future: [state.present, ...state.future],
      }
    }
    case 'redo': {
      if (state.future.length === 0) return state
      const next = state.future[0]
      return {
        ...state,
        edits: [...state.edits, ...state.undone.slice(0, 1)],
        undone: state.undone.slice(1),
        past: [...state.past, state.present],
        present: next,
        future: state.future.slice(1),
      }
    }
    default:
      return state
  }
}

export interface History<T> {
  /** The current value. */
  state: T
  /** Apply an edit, recording the prior value for undo. */
  set: (updater: Updater<T>) => void
  /** Replace the value and clear all history (e.g. a new document loaded). */
  reset: (value: T) => void
  undo: () => void
  redo: () => void
  canUndo: boolean
  canRedo: boolean
  /** A number for each edit between the value that was loaded and this one, for `editsApart`. */
  edits: number[]
}

/** How many steps lie between two values of one history, given their `edits`: back to where they part, and on from there. */
export function editsApart(a: number[], b: number[]): number {
  let shared = 0
  while (shared < a.length && shared < b.length && a[shared] === b[shared]) shared++
  return a.length + b.length - 2 * shared
}

export function useHistory<T>(initial: T): History<T> {
  const [state, dispatch] = useReducer(reducer<T>, {
    past: [],
    present: initial,
    future: [],
    edits: [],
    undone: [],
    lastEdit: 0,
  })

  // Stable identities so callers can list these in dependency arrays without
  // re-running effects every render.
  const set = useCallback((updater: Updater<T>) => dispatch({ type: 'set', updater }), [])
  const reset = useCallback((value: T) => dispatch({ type: 'reset', value }), [])
  const undo = useCallback(() => dispatch({ type: 'undo' }), [])
  const redo = useCallback(() => dispatch({ type: 'redo' }), [])

  return {
    state: state.present,
    set,
    reset,
    undo,
    redo,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    edits: state.edits,
  }
}
