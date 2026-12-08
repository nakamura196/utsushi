'use client'

// The canvas list (docs/plans/workflow-status.md, Stage 5b): one row per canvas of a book, with its status, assignee
// and last change, shared by both layouts. Rows can be filtered, ticked (Shift-click for a range) and changed in one
// go: one bar changes the assignee and/or the status of the ticked rows, and the caller writes them in ONE commit.
// A click on a row opens the editor at that canvas (`href`).

import { useMemo, useState, type ReactNode } from 'react'
import { useTranslations } from 'use-intl'
import { Link, useRouter } from '@/src/i18n/navigation'
import { AssigneeChooser } from '@/components/books/AssigneeChooser'
import { StatusBadge } from '@/components/books/StatusBadge'
import { StatusChangeLabel } from '@/components/books/StatusChangeLabel'
import { useStatusLabels } from '@/lib/use-status-labels'
import { clickSelect, selectedInOrder, setAllShown } from '@/lib/workflow/selection'
import { middleRankOf, statusIndexOf, statusStageOf, type WorkflowStatus } from '@/lib/workflow-statuses'
import type { Assignee } from '@/lib/assignment-change'
import type { CanvasEditValues } from '@/lib/workflow/adapter'

export interface CanvasListRow {
  /** What is written to / selected by: the surface id (OCR) or the page file path (genetic). */
  key: string
  index: number
  label: string
  /** Second line under the label (the id or the file name). */
  sub?: string
  /** The effective status (null = not set). */
  status: string | null
  /** False until the row's data has been read (genetic pages arrive one by one): no status is shown yet. */
  loaded: boolean
  assignee?: string
  last?: { by?: string; at: string }
  /** When the page was last saved, and by whom (genetic pages only). */
  saved?: { by?: string; at: string }
  /** Where a click opens the editor; absent = not openable. */
  href?: string
  /** Why this row cannot be ticked (no xml:id, file missing). */
  disabledReason?: string
  /** For the thumbnail. */
  graphic?: string
}

const STATUS_UNKNOWN = '__unknown'
const KEEP = '__keep'
const selectClass = 'rounded border border-[var(--ds-border)] bg-[var(--ds-bg)] px-2 py-1 text-xs text-[var(--ds-fg)]'

export function CanvasTable({
  rows,
  statuses,
  assignment,
  lastSave = false,
  canWrite,
  collaborators,
  renderThumb,
  onApply,
  note,
  toolbar,
}: {
  rows: readonly CanvasListRow[]
  statuses: readonly WorkflowStatus[]
  /** `"assignment": true`: the assignee column, the filter and the assignee choice in the bar. */
  assignment: boolean
  /** Show the "last saved" column (genetic pages, which record saves). */
  lastSave?: boolean
  /** Signed in with write access: tick boxes and the bar are shown. */
  canWrite: boolean
  collaborators: readonly string[]
  renderThumb?: (row: CanvasListRow) => ReactNode
  /** Write the values for the ticked rows (ONE commit). Rejects when nothing was saved; returns the keys that changed. */
  onApply: (keys: string[], values: CanvasEditValues) => Promise<string[]>
  /** The result of the last change: shown under the bar. */
  note?: { kind: 'ok' | 'error'; text: string } | null
  /** Buttons for the right of the filters (CSV, view toggle). */
  toolbar?: ReactNode
}) {
  const t = useTranslations('Books')
  const router = useRouter()
  const labels = useStatusLabels(statuses)
  const [statusFilter, setStatusFilter] = useState('all')
  const [assigneeFilter, setAssigneeFilter] = useState('')
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [anchor, setAnchor] = useState<string | null>(null)
  const [bulkStatus, setBulkStatus] = useState(KEEP)
  const [busy, setBusy] = useState(false)
  const [hint, setHint] = useState<string | null>(null)

  const hasUnknown = rows.some((r) => r.loaded && r.status && statusIndexOf(statuses, r.status) < 0)
  const people = useMemo(() => [...new Set(rows.map((r) => r.assignee).filter((a): a is string => !!a))].sort((a, b) => a.localeCompare(b)), [rows])
  const visible = useMemo(
    () =>
      rows.filter((r) => {
        if (statusFilter !== 'all') {
          if (!r.loaded) return false
          if (statusFilter === 'unset') {
            if (r.status) return false
          } else if (statusFilter === STATUS_UNKNOWN) {
            if (!r.status || statusIndexOf(statuses, r.status) >= 0) return false
          } else if (r.status !== statusFilter) {
            return false
          }
        }
        if (assignment && assigneeFilter) {
          if (assigneeFilter === '__none' ? !!r.assignee : r.assignee !== assigneeFilter) return false
        }
        return true
      }),
    [rows, statusFilter, assigneeFilter, assignment, statuses],
  )
  const order = useMemo(() => visible.filter((r) => !r.disabledReason).map((r) => r.key), [visible])
  const picked = selectedInOrder(selected, order)
  const allShown = order.length > 0 && picked.length === order.length

  const tick = (key: string, checked: boolean, shift: boolean) => {
    const r = clickSelect(selected, anchor, order, key, checked, shift)
    setSelected(r.selected)
    setAnchor(r.anchor)
  }
  const apply = async (assignee: Assignee | null | undefined) => {
    const values: CanvasEditValues = {}
    if (bulkStatus !== KEEP) values.status = bulkStatus === 'unset' ? null : bulkStatus
    if (assignee !== undefined) values.assignee = assignee
    if (values.status === undefined && values.assignee === undefined) {
      setHint(t('bulkNothing'))
      return
    }
    if (picked.length === 0) {
      setHint(t('selectCanvasesFirst'))
      return
    }
    setHint(null)
    setBusy(true)
    try {
      await onApply(picked, values)
      setSelected(new Set())
      setAnchor(null)
      setBulkStatus(KEEP)
    } finally {
      setBusy(false)
    }
  }

  const statusSelect = (
    <label className="flex items-center gap-1.5 text-sm">
      <span className="whitespace-nowrap">{t('status')}</span>
      <select
        value={bulkStatus}
        onChange={(e) => setBulkStatus(e.target.value)}
        disabled={busy}
        className="border border-[var(--ds-border)] rounded px-1.5 py-0.5 bg-[var(--ds-surface)] text-[var(--ds-fg)] disabled:opacity-50"
        data-testid="canvas-bulk-status"
      >
        <option value={KEEP}>{t('bulkKeep')}</option>
        <option value="unset">{t('statusUnset')}</option>
        {statuses.map((s) => (
          <option key={s.id} value={s.id}>
            {labels.label(s.id)}
          </option>
        ))}
      </select>
    </label>
  )
  const applyLabel = t('bulkChange', { count: picked.length })

  const statusChips = ['all', 'unset', ...statuses.map((s) => s.id), ...(hasUnknown ? [STATUS_UNKNOWN] : [])]
  const countOf = (f: string) =>
    rows.filter((r) => (f === 'all' ? true : !r.loaded ? false : f === 'unset' ? !r.status : f === STATUS_UNKNOWN ? !!r.status && statusIndexOf(statuses, r.status) < 0 : r.status === f)).length

  return (
    <div className="flex flex-col gap-3" data-testid="canvas-list">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap items-center gap-1.5 text-xs" role="group" aria-label={t('filterAll')}>
          {statusChips.map((f) => {
            const active = statusFilter === f
            return (
              <button
                key={f}
                type="button"
                onClick={() => setStatusFilter(f)}
                aria-pressed={active}
                data-filter={f === STATUS_UNKNOWN ? 'unknown' : f}
                className={`px-2.5 py-1 rounded-full border cursor-pointer transition ${
                  active ? 'bg-[var(--ds-primary)] text-white border-[var(--ds-primary)]' : 'border-[var(--ds-border)] text-[var(--ds-fg-muted)] hover:bg-[var(--ds-surface)]'
                }`}
              >
                {f === 'all' ? t('filterAll') : f === STATUS_UNKNOWN ? t('statusUnknown') : labels.label(f === 'unset' ? null : f)} ({countOf(f)})
              </button>
            )
          })}
        </div>
        {assignment && (
          <label className="flex items-center gap-1.5 text-xs text-[var(--ds-fg-muted)]">
            {t('assignee')}
            <select value={assigneeFilter} onChange={(e) => setAssigneeFilter(e.target.value)} className={selectClass} data-testid="canvas-assignee-filter">
              <option value="">{t('assigneeFilterAll')}</option>
              <option value="__none">{t('assigneeFilterNone')}</option>
              {people.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </label>
        )}
        {toolbar && <span className="ml-auto flex items-center gap-2">{toolbar}</span>}
      </div>

      {canWrite && (
        <div className="flex flex-wrap items-center gap-3 rounded border border-[var(--ds-border)] bg-[var(--ds-surface)] px-3 py-2" data-testid="canvas-bulk-bar">
          <span className="text-sm" data-testid="canvas-selected-count">
            {t('selectedCountCanvases', { count: picked.length })}
          </span>
          {assignment ? (
            <AssigneeChooser
              collaborators={collaborators}
              busy={busy}
              label={t('assignee')}
              keepLabel={t('bulkKeep')}
              applyLabel={applyLabel}
              extra={statusSelect}
              onApply={apply}
            />
          ) : (
            <>
              {statusSelect}
              <button
                type="button"
                onClick={() => void apply(undefined).catch(() => undefined)}
                disabled={busy}
                data-testid="assignee-apply"
                className="px-2 py-0.5 rounded border border-[var(--ds-border)] hover:bg-[var(--ds-surface)] cursor-pointer disabled:opacity-50 text-sm"
              >
                {applyLabel}
              </button>
            </>
          )}
          {picked.length === 0 && <span className="text-xs text-[var(--ds-fg-muted)]">{t('selectCanvasesFirst')}</span>}
        </div>
      )}
      {(hint || note) && (
        <p className={`text-sm ${!hint && note?.kind === 'error' ? 'text-red-600' : 'text-[var(--ds-fg-muted)]'}`} role="status" data-testid="canvas-note">
          {hint ?? note?.text}
        </p>
      )}

      {visible.length === 0 ? (
        <p className="text-sm text-[var(--ds-fg-muted)] py-4">{t('noMatchingPages')}</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-[var(--ds-border)]">
          <table className="w-full text-sm" data-testid="canvas-table">
            <thead className="bg-[var(--ds-surface)] text-xs text-[var(--ds-fg-muted)] text-left">
              <tr>
                {canWrite && (
                  <th className="px-3 py-2 w-8">
                    <input
                      type="checkbox"
                      aria-label={t('selectAllShown')}
                      checked={allShown}
                      onChange={(e) => setSelected(setAllShown(selected, order, e.target.checked))}
                      data-testid="canvas-select-all"
                    />
                  </th>
                )}
                <th className="px-3 py-2 font-medium">{t('canvasColumn')}</th>
                <th className="px-3 py-2 font-medium whitespace-nowrap">{t('status')}</th>
                {assignment && <th className="px-3 py-2 font-medium whitespace-nowrap">{t('assignee')}</th>}
                <th className="px-3 py-2 font-medium whitespace-nowrap">{t('canvasLastChange')}</th>
                {lastSave && <th className="px-3 py-2 font-medium whitespace-nowrap" data-testid="canvas-last-save-head">{t('canvasLastSave')}</th>}
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => (
                <tr
                  key={r.key}
                  className={`border-t border-[var(--ds-border)] hover:bg-[var(--ds-surface)] ${r.href ? 'cursor-pointer' : ''}`}
                  data-testid="canvas-row"
                  data-canvas={r.key}
                  onClick={(e) => {
                    if (!r.href || (e.target as HTMLElement).closest('a,input,button,label,select')) return
                    router.push(r.href)
                  }}
                >
                  {canWrite && (
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        aria-label={t('selectCanvas', { name: r.label })}
                        checked={selected.has(r.key)}
                        disabled={!!r.disabledReason}
                        title={r.disabledReason}
                        onChange={() => undefined}
                        onClick={(e) => tick(r.key, !selected.has(r.key), e.shiftKey)}
                        data-testid="canvas-select"
                      />
                    </td>
                  )}
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-3 min-w-0">
                      {renderThumb?.(r)}
                      <div className="min-w-0">
                        {r.href ? (
                          <Link href={r.href} className="font-medium text-[var(--ds-primary)] hover:underline">
                            {r.label}
                          </Link>
                        ) : (
                          <span className="font-medium">{r.label}</span>
                        )}
                        {r.sub && <div className="text-[11px] text-[var(--ds-fg-muted)] font-mono truncate">{r.sub}</div>}
                        {r.disabledReason && <div className="text-[11px] text-amber-700">{r.disabledReason}</div>}
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    {r.loaded ? (
                      <StatusBadge status={r.status} stage={statusStageOf(statuses, r.status)} middleRank={middleRankOf(statuses, r.status)} label={labels.label(r.status)} />
                    ) : (
                      <span className="text-[11px] text-[var(--ds-fg-muted)]">…</span>
                    )}
                  </td>
                  {assignment && (
                    <td className="px-3 py-2 whitespace-nowrap" data-testid="canvas-assignee">
                      {r.assignee ?? <span className="text-[11px] text-[var(--ds-fg-muted)]">—</span>}
                    </td>
                  )}
                  <td className="px-3 py-2 max-w-48">
                    {r.last ? <StatusChangeLabel by={r.last.by} at={r.last.at} className="flex-wrap" /> : <span className="text-[11px] text-[var(--ds-fg-muted)]">—</span>}
                  </td>
                  {lastSave && (
                    <td className="px-3 py-2 max-w-48" data-testid="canvas-last-save">
                      {r.saved ? <StatusChangeLabel by={r.saved.by} at={r.saved.at} className="flex-wrap" kind="save" /> : <span className="text-[11px] text-[var(--ds-fg-muted)]">—</span>}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
