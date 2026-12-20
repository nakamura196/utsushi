import { describe, expect, it } from 'vitest'
import { createTranslator } from 'use-intl/core' // `use-intl` itself is mocked in these tests
import ja from '@/messages/ja.json'
import en from '@/messages/en.json'

// The real texts: what is skipped when re-reading many pages, and why.
describe('Ocr.book messages', () => {
  const of = (locale: string, messages: typeof ja | typeof en) =>
    createTranslator({ locale, messages: messages as typeof ja, namespace: 'Ocr.book' })

  it('says how many pages are skipped for each reason, and nothing when none are', () => {
    expect(of('ja', ja)('targets', { count: 12, skipped: 55, byStatus: 50, byType: 5 })).toBe(
      '12 ページを読みます。55 ページは飛ばします（状態によるもの 50、タイプの付いた行があるもの 5）。',
    )
    expect(of('ja', ja)('targets', { count: 12, skipped: 0, byStatus: 0, byType: 0 })).toBe('12 ページを読みます。')
    expect(of('en', en)('targets', { count: 1, skipped: 3, byStatus: 2, byType: 1 })).toBe(
      '1 page will be read. Skipping 3 (2 for their status, 1 for typed lines).',
    )
  })
})
