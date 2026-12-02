import { useEffect, useState } from 'react'
import { ImageOff } from 'lucide-react'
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
  branch,
  book,
  graphic,
  alt,
  className = 'w-16 h-20',
  px = 200,
}: {
  owner: string
  repo: string
  branch?: string
  book: string
  graphic?: string
  alt: string
  /** Size of the box (Tailwind classes). */
  className?: string
  /** Longest side asked of a IIIF image server. */
  px?: number
}) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const local = Boolean(graphic && !isAbsolute(graphic))

  useEffect(() => {
    if (!graphic || !local) return
    let url: string | null = null
    let cancelled = false
    repoImageObjectUrl(owner, repo, `${book}/${graphic}`, branch).then(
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
  }, [owner, repo, branch, book, graphic, local])

  const src = !graphic ? null : local ? objectUrl : thumbnailFromImageUrl(graphic, px)
  // Until the image arrives the box pulses, so a slow image server looks like "loading", not "no image".
  const waiting = Boolean(graphic) && !failed && !loaded
  return (
    <div
      className={`${className} shrink-0 flex items-center justify-center bg-[var(--ds-surface)] overflow-hidden${waiting ? ' animate-pulse' : ''}`}
    >
      {src && !failed ? (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          // A fixed box: an image with no size yet is slow to count as "on screen" for lazy loading.
          className="w-full h-full object-contain"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
        />
      ) : (
        // Failed or no image: a quiet picture icon, not a stray character.
        <ImageOff aria-hidden className={`w-6 h-6 text-[var(--ds-fg-muted)]${graphic && !failed ? ' opacity-0' : ' opacity-60'}`} />
      )}
    </div>
  )
}
