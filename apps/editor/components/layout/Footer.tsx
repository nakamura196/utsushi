'use client'

export function Footer() {
  return (
    <footer className="bg-[var(--ds-surface)] border-t border-[var(--ds-border)]">
      <div className="px-4 py-3">
        <div className="flex items-center justify-center">
          {/* Status/Info */}
          <div className="text-xs text-[var(--ds-fg-muted)]">
            TEI/OCR Editor v1.0.0
          </div>
        </div>
      </div>
    </footer>
  )
}