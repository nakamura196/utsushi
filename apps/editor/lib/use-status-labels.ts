// Labels of the statuses in the repository's list, in the language of the screen (lib/workflow-statuses.ts).

import { useCallback } from 'react'
import { useLocale, useTranslations } from 'use-intl'
import { DEFAULT_LABEL_KEYS, resolveStatusLabel, statusIndexOf, type WorkflowStatus } from '@/lib/workflow-statuses'

export interface StatusLabels {
  /** For the screen: the label; "Not set" for none; "<id> (unknown status)" for a value not in the list. */
  label: (id: string | null | undefined) => string
  /** For files: the label of a status in the list; "" for not set and for a value not in the list. */
  plain: (id: string | null | undefined) => string
}

export function useStatusLabels(list: readonly WorkflowStatus[]): StatusLabels {
  const t = useTranslations('Books')
  const locale = useLocale()
  const plain = useCallback(
    (id: string | null | undefined) => {
      if (!id) return ''
      const i = statusIndexOf(list, id)
      if (i < 0) return ''
      const status = list[i]
      if (status.label === undefined && DEFAULT_LABEL_KEYS[id]) return t(DEFAULT_LABEL_KEYS[id])
      return resolveStatusLabel(status, locale)
    },
    [list, locale, t],
  )
  const label = useCallback(
    (id: string | null | undefined) => {
      if (!id) return t('statusUnset')
      return plain(id) || `${id} (${t('statusUnknown')})`
    },
    [plain, t],
  )
  return { label, plain }
}
