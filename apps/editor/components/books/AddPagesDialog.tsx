// "Add pages" for a book: pick canvases from a IIIF manifest, paste an image
// address, or upload a photo. Pages go at the end of the book, in one commit.

import { useEffect, useMemo, useState } from 'react'
import { useTranslations } from 'use-intl'
import { errorText } from '@/lib/error-text'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  canvasThumbnail,
  isValidName,
  namesForCanvases,
  pageFromCanvas,
  slugify,
  uploadedImageRef,
  type CanvasPart,
  type ManifestCanvas,
  type ParsedManifest,
} from '@/lib/books'
import { addPages, type BookDetail, type PageToAdd } from '@/lib/book-store'
import { fetchManifest, prepareUpload, resolvePastedImage } from '@/lib/page-image'

type Tab = 'manifest' | 'url' | 'upload'
type PartChoice = CanvasPart | 'both'


const inputClass =
  'w-full px-2 py-1.5 text-sm border border-[var(--ds-border)] rounded bg-[var(--ds-bg)] text-[var(--ds-fg)] placeholder:text-[var(--ds-fg-muted)] placeholder:opacity-70'
const buttonClass =
  'px-3 py-1.5 text-sm rounded bg-[var(--ds-primary)] text-white hover:bg-[var(--ds-primary-hover)] disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed'
const subtleButton =
  'px-3 py-1.5 text-sm rounded border border-[var(--ds-border)] hover:bg-[var(--ds-surface)] cursor-pointer disabled:opacity-50'

export function AddPagesDialog({
  owner,
  repo,
  branch,
  book,
  usedCanvases,
  open,
  onClose,
  onAdded,
}: {
  owner: string
  repo: string
  branch?: string
  book: BookDetail
  /** Canvas URIs that already have a page in this book. */
  usedCanvases: Set<string>
  open: boolean
  onClose: () => void
  onAdded: () => void
}) {
  const t = useTranslations('Books')
  const te = useTranslations('BookErrors')
  const [tab, setTab] = useState<Tab>(book.meta.manifest ? 'manifest' : 'url')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const existingNames = useMemo(
    () => new Set([...book.pages.map((p) => p.name), ...book.unlisted.map((p) => p.name)]),
    [book],
  )

  const save = async (pages: PageToAdd[]) => {
    setSaving(true)
    setError(null)
    try {
      await addPages(owner, repo, book.name, pages, { branch })
      onAdded()
    } catch (e) {
      setError(errorText(e, te))
    } finally {
      setSaving(false)
    }
  }

  const tabs: [Tab, string][] = [
    ['manifest', t('fromManifest')],
    ['url', t('fromUrl')],
    ['upload', t('fromUpload')],
  ]

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !saving && onClose()}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('addPagesTitle', { title: book.meta.title })}</DialogTitle>
          <DialogDescription>{t('addPagesHint')}</DialogDescription>
        </DialogHeader>
        <div role="tablist" className="flex gap-1 border-b border-[var(--ds-border)]">
          {tabs.map(([key, label]) => (
            <button
              key={key}
              role="tab"
              type="button"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={`px-3 py-1.5 text-sm -mb-px border-b-2 cursor-pointer ${
                tab === key ? 'border-[var(--ds-primary)] font-semibold' : 'border-transparent text-[var(--ds-fg-muted)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === 'manifest' && (
          <ManifestTab
            initialUrl={book.meta.manifest ?? ''}
            usedCanvases={usedCanvases}
            existingNames={existingNames}
            saving={saving}
            onSave={save}
          />
        )}
        {tab === 'url' && <SingleImageTab kind="url" existingNames={existingNames} saving={saving} onSave={save} />}
        {tab === 'upload' && <SingleImageTab kind="upload" existingNames={existingNames} saving={saving} onSave={save} />}
        {saving && <p className="text-sm">{t('saving')}</p>}
        {error && (
          <p role="alert" className="text-sm text-red-600 break-words">
            {error}
          </p>
        )}
      </DialogContent>
    </Dialog>
  )
}

function ManifestTab({
  initialUrl,
  usedCanvases,
  existingNames,
  saving,
  onSave,
}: {
  initialUrl: string
  usedCanvases: Set<string>
  existingNames: Set<string>
  saving: boolean
  onSave: (pages: PageToAdd[]) => void
}) {
  const t = useTranslations('Books')
  const te = useTranslations('BookErrors')
  const [url, setUrl] = useState(initialUrl)
  const [manifest, setManifest] = useState<ParsedManifest | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [part, setPart] = useState<PartChoice>('whole')

  const load = async (target = url) => {
    setLoading(true)
    setError(null)
    setManifest(null)
    setSelected(new Set())
    try {
      setManifest(await fetchManifest(target))
    } catch (e) {
      setError(errorText(e, te))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (initialUrl) void load(initialUrl)
    // Load the book's manifest once when the tab opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const picks = useMemo(() => {
    if (!manifest) return []
    const parts: CanvasPart[] = part === 'both' ? ['left', 'right'] : [part]
    return [...selected]
      .sort((a, b) => a - b)
      .flatMap((index) => parts.map((p) => ({ canvas: manifest.canvases[index], index, part: p })))
  }, [manifest, selected, part])
  const names = useMemo(() => namesForCanvases(picks, existingNames), [picks, existingNames])

  const toggle = (index: number) =>
    setSelected((s) => {
      const next = new Set(s)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      return next
    })

  const add = () => {
    try {
      const pages = picks.map((p, i) => ({ page: pageFromCanvas(p.canvas, p.part, names[i], manifest?.id || url) }))
      onSave(pages)
    } catch (e) {
      setError(errorText(e, te))
    }
  }

  const usable = (c: ManifestCanvas) => c.width > 0 && c.height > 0 && (part === 'whole' || Boolean(c.service))

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        <input
          className={inputClass}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://…/manifest.json"
          aria-label={t('manifestUrl')}
        />
        <button type="button" className={subtleButton} disabled={!url || loading} onClick={() => load()}>
          {loading ? t('loading') : t('load')}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-600 break-words">
          {error}
        </p>
      )}
      {manifest && (
        <>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="font-semibold">{manifest.label}</span>
            <span className="text-[var(--ds-fg-muted)]">{t('canvasCount', { count: manifest.canvases.length })}</span>
            <label className="flex items-center gap-1">
              {t('part')}
              <select className={inputClass + ' w-auto'} value={part} onChange={(e) => setPart(e.target.value as PartChoice)}>
                <option value="whole">{t('partWhole')}</option>
                <option value="left">{t('partLeft')}</option>
                <option value="right">{t('partRight')}</option>
                <option value="both">{t('partBoth')}</option>
              </select>
            </label>
            <button
              type="button"
              className={subtleButton}
              onClick={() =>
                setSelected(new Set(manifest.canvases.flatMap((c, i) => (usedCanvases.has(c.id) || !usable(c) ? [] : [i]))))
              }
            >
              {t('selectNotAdded')}
            </button>
            <button type="button" className={subtleButton} onClick={() => setSelected(new Set())}>
              {t('clearSelection')}
            </button>
          </div>
          <ul className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 gap-2 max-h-[45vh] overflow-y-auto p-1">
            {manifest.canvases.map((c, i) => {
              const used = usedCanvases.has(c.id)
              const ok = usable(c)
              return (
                <li key={`${c.id}-${i}`}>
                  <label
                    className={`flex flex-col items-center gap-1 p-1 rounded border text-xs cursor-pointer ${
                      selected.has(i) ? 'border-[var(--ds-primary)] bg-[var(--ds-surface)]' : 'border-[var(--ds-border)]'
                    } ${ok ? '' : 'opacity-40 cursor-not-allowed'}`}
                  >
                    <img src={canvasThumbnail(c)} alt="" loading="lazy" className="h-24 object-contain" />
                    <span className="flex items-center gap-1">
                      <input type="checkbox" checked={selected.has(i)} disabled={!ok} onChange={() => toggle(i)} />
                      <span className="truncate max-w-[7rem]" title={c.label}>
                        {c.label || i + 1}
                      </span>
                    </span>
                    {used && <span className="text-[10px] text-green-700">{t('alreadyAdded')}</span>}
                  </label>
                </li>
              )
            })}
          </ul>
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-[var(--ds-fg-muted)] break-all">
              {names.length > 0 ? t('willAdd', { count: names.length, names: names.slice(0, 6).join(', ') + (names.length > 6 ? ', …' : '') }) : t('noneSelected')}
            </p>
            <button type="button" className={buttonClass} disabled={saving || names.length === 0} onClick={add}>
              {t('addPages', { count: names.length })}
            </button>
          </div>
        </>
      )}
    </div>
  )
}

function SingleImageTab({
  kind,
  existingNames,
  saving,
  onSave,
}: {
  kind: 'url' | 'upload'
  existingNames: Set<string>
  saving: boolean
  onSave: (pages: PageToAdd[]) => void
}) {
  const t = useTranslations('Books')
  const te = useTranslations('BookErrors')
  const [url, setUrl] = useState('')
  const [label, setLabel] = useState('')
  const [name, setName] = useState('')
  const [nameEdited, setNameEdited] = useState(false)
  const [image, setImage] = useState<{ graphic: string; width: number; height: number; preview: string; base64?: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => () => {
    if (image?.base64) URL.revokeObjectURL(image.preview)
  }, [image])

  const suggest = (text: string) => {
    if (!nameEdited) setName(slugify(text))
  }

  const check = async () => {
    setBusy(true)
    setError(null)
    setImage(null)
    try {
      const r = await resolvePastedImage(url)
      setImage({ graphic: r.url, width: r.width, height: r.height, preview: r.url })
    } catch (e) {
      setError(errorText(e, te))
    } finally {
      setBusy(false)
    }
  }

  const pick = async (file: File | undefined) => {
    if (!file) return
    setBusy(true)
    setError(null)
    setImage(null)
    try {
      const r = await prepareUpload(file)
      setImage({ graphic: '', width: r.width, height: r.height, preview: r.previewUrl, base64: r.base64 })
      if (!label) {
        const base = file.name.replace(/\.[^.]+$/, '')
        setLabel(base)
        suggest(base)
      }
    } catch (e) {
      setError(errorText(e, te))
    } finally {
      setBusy(false)
    }
  }

  const nameProblem = !name
    ? null
    : !isValidName(name)
      ? t('nameInvalid')
      : existingNames.has(name)
        ? t('nameTaken')
        : null

  const add = () => {
    if (!image || !name || nameProblem) return
    onSave([
      {
        page: {
          name,
          label: label || name,
          graphic: image.base64 ? uploadedImageRef(name) : image.graphic,
          width: image.width,
          height: image.height,
        },
        imageBase64: image.base64,
      },
    ])
  }

  return (
    <div className="flex flex-col gap-3">
      {kind === 'url' ? (
        <div className="flex flex-col gap-1">
          <label className="text-sm" htmlFor="page-image-url">
            {t('imageUrl')}
          </label>
          <div className="flex gap-2">
            <input
              id="page-image-url"
              className={inputClass}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://…/default.jpg  /  https://…/info.json"
            />
            <button type="button" className={subtleButton} disabled={!url || busy} onClick={check}>
              {busy ? t('loading') : t('checkImage')}
            </button>
          </div>
          <p className="text-xs text-[var(--ds-fg-muted)]">{t('imageUrlHint')}</p>
        </div>
      ) : (
        <div className="flex flex-col gap-1">
          <label className="text-sm" htmlFor="page-image-file">
            {t('imageFile')}
          </label>
          <input id="page-image-file" type="file" accept="image/*" onChange={(e) => pick(e.target.files?.[0])} disabled={busy} />
          <p className="text-xs text-[var(--ds-fg-muted)]">{t('uploadHint')}</p>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600 break-words">
          {error}
        </p>
      )}
      {image && (
        <div className="flex gap-4 items-start">
          <img src={image.preview} alt="" className="max-h-48 max-w-[40%] object-contain border border-[var(--ds-border)]" />
          <div className="flex-1 flex flex-col gap-2 text-sm">
            <p className="text-[var(--ds-fg-muted)]">
              {image.width} × {image.height} px
            </p>
            <label className="flex flex-col gap-1">
              {t('pageLabel')}
              <input
                className={inputClass}
                value={label}
                onChange={(e) => {
                  setLabel(e.target.value)
                  suggest(e.target.value)
                }}
                placeholder={t('pageLabelPlaceholder')}
              />
            </label>
            <label className="flex flex-col gap-1">
              {t('pageName')}
              <input
                className={inputClass}
                value={name}
                onChange={(e) => {
                  setName(e.target.value)
                  setNameEdited(true)
                }}
                placeholder={t('pageNamePlaceholder')}
              />
            </label>
            {nameProblem && <p className="text-xs text-red-600">{nameProblem}</p>}
            <div>
              <button type="button" className={buttonClass} disabled={saving || !name || Boolean(nameProblem)} onClick={add}>
                {t('addPages', { count: 1 })}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
