import { useEffect, useRef, useState } from 'react'

/** Files dropped anywhere on the window. Returns whether files are being dragged
 *  over it. Where `onDrop` does nothing, the browser still must not leave the page
 *  to show the dropped file, so the drop is always taken. */
export function useFileDrop(onDrop: (data: DataTransfer) => void): boolean {
  const [dragging, setDragging] = useState(false)
  const callback = useRef(onDrop)
  callback.current = onDrop

  useEffect(() => {
    // An image dragged from this page also counts as "Files"; it is not one to open.
    let fromPage = false
    const start = () => {
      fromPage = true
    }
    const end = () => {
      fromPage = false
    }
    const isFiles = (e: DragEvent) => !fromPage && !!e.dataTransfer?.types.includes('Files')
    const over = (e: DragEvent) => {
      if (!isFiles(e)) return
      e.preventDefault()
      e.dataTransfer!.dropEffect = 'copy'
      setDragging(true)
    }
    const leave = (e: DragEvent) => {
      if (e.relatedTarget === null) setDragging(false)
    }
    const drop = (e: DragEvent) => {
      setDragging(false)
      if (!isFiles(e)) return
      e.preventDefault()
      callback.current(e.dataTransfer!)
    }
    window.addEventListener('dragstart', start)
    window.addEventListener('dragend', end)
    window.addEventListener('dragover', over)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragstart', start)
      window.removeEventListener('dragend', end)
      window.removeEventListener('dragover', over)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
    }
  }, [])

  return dragging
}
