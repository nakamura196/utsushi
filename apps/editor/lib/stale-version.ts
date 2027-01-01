// A page that was open before a release asks for files the release replaced ("Failed to fetch dynamically imported
// module"). Reloading gives it the new version. That is done once, and never over work that is not saved.

import { useSyncExternalStore } from 'react'

const RELOADED_FROM = 'utsushi-reloaded-from'

/** What each browser says when a file of the app cannot be loaded (Chrome, Firefox, Safari). */
export const isMissingFileError = (error: unknown) =>
  error instanceof Error &&
  /dynamically imported module|Importing a module script failed|Unable to preload CSS/i.test(error.message)

/** Whether closing the page now would lose work. The editors already answer this to the browser (`beforeunload`). */
export function wouldLoseWork(): boolean {
  const asked = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(asked)
  return asked.defaultPrevented
}

let reloading = false
let noticed = false
const listeners = new Set<() => void>()
const setNoticed = (value: boolean) => {
  noticed = value
  listeners.forEach((listener) => listener())
}

/** Reload the page if that is safe and has not been tried from this version; otherwise show the notice.
 *  @returns whether the page is being reloaded. */
export function recoverFromMissingFile(reload = () => window.location.reload(), version = import.meta.url): boolean {
  if (reloading) return true
  if (navigator.onLine !== false && !wouldLoseWork()) {
    try {
      // The name of the built file changes with each version, so the next release may reload again.
      if (sessionStorage.getItem(RELOADED_FROM) !== version) {
        sessionStorage.setItem(RELOADED_FROM, version)
        reloading = true
        reload()
        return true
      }
    } catch {
      // Without the record the reload could go on for ever, so leave it to the person.
    }
  }
  setNoticed(true)
  return false
}

/** Files asked for outside a page change, such as a part of the editor. Vite sends this event in the built app. */
export function watchMissingFiles() {
  window.addEventListener('vite:preloadError', () => {
    recoverFromMissingFile()
  })
}

export const dismissMissingFileNotice = () => setNoticed(false)

export const useMissingFileNotice = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => noticed,
  )
