'use client'

export function Footer() {
  return (
    <footer className="bg-gray-50 dark:bg-gray-800 border-t border-gray-200 dark:border-gray-700">
      <div className="px-4 py-3">
        <div className="flex items-center justify-center">
          {/* Status/Info */}
          <div className="text-xs text-gray-500 dark:text-gray-400">
            TEI/OCR Editor v1.0.0
          </div>
        </div>
      </div>
    </footer>
  )
}