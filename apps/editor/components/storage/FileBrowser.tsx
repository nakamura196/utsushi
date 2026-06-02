'use client'

import { useState, useEffect } from 'react'
import { StorageFile, StorageFolder } from '@tei-iiif-editor/shared-types'

interface FileBrowserProps {
  onFileSelect: (file: StorageFile) => void
  currentPath?: string
}

export function FileBrowser({ onFileSelect, currentPath = '' }: FileBrowserProps) {
  const [files, setFiles] = useState<(StorageFile | StorageFolder)[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    loadFiles(currentPath)
  }, [currentPath])

  const loadFiles = async (path: string) => {
    setLoading(true)
    setError(null)
    
    try {
      const response = await fetch(`/api/storage/list?path=${encodeURIComponent(path)}`)
      if (!response.ok) {
        throw new Error('Failed to load files')
      }
      
      const data = await response.json()
      setFiles(data.files)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error')
    } finally {
      setLoading(false)
    }
  }

  const handleItemClick = (item: StorageFile | StorageFolder) => {
    if ('content' in item || ('size' in item && item.size !== undefined)) {
      // It's a file
      onFileSelect(item as StorageFile)
    } else {
      // It's a folder
      loadFiles(item.path)
    }
  }

  if (loading) {
    return <div className="p-4">Loading...</div>
  }

  if (error) {
    return <div className="p-4 text-red-600">Error: {error}</div>
  }

  return (
    <div className="max-h-96 overflow-y-auto">
      <div className="divide-y divide-gray-200">
        {files.map((item) => (
          <div
            key={item.id}
            className="p-3 hover:bg-[var(--ds-surface)] cursor-pointer flex items-center"
            onClick={() => handleItemClick(item)}
          >
            <span className="mr-2">
              {'content' in item || ('size' in item && item.size !== undefined) ? '📄' : '📁'}
            </span>
            <span className="flex-1">{item.name}</span>
            {'size' in item && item.size !== undefined && (
              <span className="text-sm text-[var(--ds-fg-muted)]">
                {(item.size / 1024).toFixed(1)} KB
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}