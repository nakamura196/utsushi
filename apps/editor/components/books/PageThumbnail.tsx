import { useEffect, useState } from 'react'
import { thumbnailFromImageUrl } from '@/lib/books'
import { repoImageObjectUrl } from '@/lib/book-store'

const isAbsolute = (url: string) => /^[a-z][a-z0-9+.-]*:/i.test(url)

/**
 * A page's image, small. IIIF images are asked for at thumbnail size; an
 * image uploaded into the (private) repository is read through the API.
 */
export function PageThumbnail({
  owner,
  repo,
  book,
  graphic,
  alt,
}: {
  owner: string
  repo: string
  book: string
  graphic?: string
  alt: string
}) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const local = Boolean(graphic && !isAbsolute(graphic))

  useEffect(() => {
    if (!graphic || !local) return
    let url: string | null = null
    let cancelled = false
    repoImageObjectUrl(owner, repo, `${book}/${graphic}`).then(
      (u) => {
        if (cancelled) URL.revokeObjectURL(u)
        else setObjectUrl((url = u))
      },
      () => !cancelled && setFailed(true),
    )
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [owner, repo, book, graphic, local])

  const src = !graphic ? null : local ? objectUrl : thumbnailFromImageUrl(graphic)
  return (
    <div className="w-16 h-20 shrink-0 flex items-center justify-center bg-[var(--ds-surface)] border border-[var(--ds-border)] rounded overflow-hidden">
      {src && !failed ? (
        <img src={src} alt={alt} loading="lazy" className="max-w-full max-h-full object-contain" onError={() => setFailed(true)} />
      ) : (
        <span className="text-[10px] text-[var(--ds-fg-muted)]">{graphic ? (failed ? '×' : '…') : '–'}</span>
      )}
    </div>
  )
}
