'use client'

interface FooterProps {
  currentPage?: number
  totalPages?: number
  onPageChange?: (page: number) => void
}

export function Footer({ currentPage, totalPages, onPageChange }: FooterProps) {
  return (
    <footer className="bg-gray-50 border-t">
      <div className="px-4 py-3">
        <div className="flex items-center justify-between">
          {/* Page navigation */}
          {currentPage !== undefined && totalPages !== undefined && onPageChange && (
            <div className="flex items-center space-x-4">
              <button
                onClick={() => onPageChange(Math.max(0, currentPage - 1))}
                disabled={currentPage === 0}
                className="px-3 py-1.5 text-sm bg-white border rounded disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50 transition-colors"
              >
                Previous Page
              </button>
              
              <span className="text-sm text-gray-600 font-medium">
                Page {currentPage + 1} of {totalPages}
              </span>
              
              <button
                onClick={() => onPageChange(Math.min(totalPages - 1, currentPage + 1))}
                disabled={currentPage === totalPages - 1}
                className="px-3 py-1.5 text-sm bg-white border rounded disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50 transition-colors"
              >
                Next Page
              </button>
            </div>
          )}

          {/* Status/Info */}
          <div className="text-xs text-gray-500">
            TEI/IIIF Editor v1.0.0
          </div>
        </div>
      </div>
    </footer>
  )
}