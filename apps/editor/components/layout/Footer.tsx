'use client'

export function Footer() {
  return (
    <footer className="bg-gray-50 border-t">
      <div className="px-4 py-3">
        <div className="flex items-center justify-center">
          {/* Status/Info */}
          <div className="text-xs text-gray-500">
            TEI/IIIF Editor v1.0.0
          </div>
        </div>
      </div>
    </footer>
  )
}