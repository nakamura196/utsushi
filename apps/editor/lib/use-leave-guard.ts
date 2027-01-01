import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { useBlocker, type BlockerFunction } from 'react-router'

/** The document in the URL. `page` and the language change without closing it. */
const documentOf = ({ pathname, search }: { pathname: string; search: string }) => {
  const q = new URLSearchParams(search)
  const keys = ['sample', 'gh_owner', 'gh_repo', 'gh_path', 'gh_branch', 'branch']
  return JSON.stringify([pathname.replace(/^\/[^/]+/, ''), ...keys.map((k) => q.get(k) ?? '')])
}

/** A line being typed reaches the document only when its box is left (DraggableLineItem). */
const isTyping = () => document.querySelector('[data-unsaved-text]') !== null

/** Ask before the editor is left with work that would be lost: by a link, by the
 *  browser's Back, or by closing the tab.
 *  - `letGo`: call before leaving on purpose with the work kept (sign-in).
 *  - `quietly`: run a navigation the editor makes itself, without asking. */
export function useLeaveGuard(losesWork: boolean, question: string) {
  const losesWorkRef = useRef(losesWork)
  losesWorkRef.current = losesWork
  const leaving = useRef(false)
  const quiet = useRef(false)
  // The blocker outlives the editor for a moment, with nobody left to ask: a quick Back would just be undone.
  const gone = useRef(false)
  useLayoutEffect(() => {
    gone.current = false
    return () => {
      gone.current = true
    }
  }, [])

  useEffect(() => {
    const ask = (e: BeforeUnloadEvent) => {
      if (!leaving.current && (losesWorkRef.current || isTyping())) e.preventDefault()
    }
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [])

  const blocker = useBlocker(
    useCallback<BlockerFunction>(
      ({ currentLocation, nextLocation }) =>
        !quiet.current && !gone.current && (losesWorkRef.current || isTyping()) && documentOf(currentLocation) !== documentOf(nextLocation),
      [],
    ),
  )
  useEffect(() => {
    if (blocker.state !== 'blocked') return
    if (confirm(question)) blocker.proceed()
    else blocker.reset()
  }, [blocker, question])

  return {
    letGo: useCallback(() => {
      leaving.current = true
    }, []),
    quietly: useCallback((navigate: () => void) => {
      quiet.current = true
      try {
        navigate()
      } finally {
        quiet.current = false
      }
    }, []),
  }
}
