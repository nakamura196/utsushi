'use client'

// Notices for reading GitHub without signing in (docs/plans/public-trial.md, B): a repository that is
// missing or private, and GitHub's hourly limit (60 per IP) used up. lib/github-anonymous.ts fires the events.

import { useEffect } from 'react'
import { useFormatter, useTranslations } from 'use-intl'
import { useSnackbar } from '@/contexts/SnackbarContext'
import { RATE_LIMIT_EVENT, REPO_NOT_FOUND_EVENT } from '@/lib/github-anonymous'

/** The same notice again within this many ms is dropped (several reads fail together). */
const QUIET_MS = 10_000

export function GitHubNotices() {
  const t = useTranslations('Trial')
  const format = useFormatter()
  const { showSnackbar } = useSnackbar()

  useEffect(() => {
    const last = new Map<string, number>()
    const show = (message: string) => {
      const now = Date.now()
      if (now - (last.get(message) ?? 0) < QUIET_MS) return
      last.set(message, now)
      showSnackbar(message, 'error', 10_000)
    }
    const onLimit = (e: Event) => {
      const resetAt = (e as CustomEvent<{ resetAt: Date | null }>).detail?.resetAt
      show(
        resetAt
          ? t('rateLimited', { time: format.dateTime(resetAt, { hour: '2-digit', minute: '2-digit' }) })
          : t('rateLimitedNoTime'),
      )
    }
    const onNotFound = (e: Event) => {
      const path = (e as CustomEvent<{ path: string }>).detail?.path ?? ''
      show(t('notFound', { repo: path.replace(/^\/repos\//, '').replace(/\/$/, '') }))
    }
    window.addEventListener(RATE_LIMIT_EVENT, onLimit)
    window.addEventListener(REPO_NOT_FOUND_EVENT, onNotFound)
    return () => {
      window.removeEventListener(RATE_LIMIT_EVENT, onLimit)
      window.removeEventListener(REPO_NOT_FOUND_EVENT, onNotFound)
    }
  }, [t, format, showSnackbar])

  return null
}
