import { describe, expect, it } from 'vitest'
import { formatWhen } from '@/lib/relative-time'

const NOW = Date.parse('2026-12-05T12:00:00Z')
const ago = (ms: number) => new Date(NOW - ms).toISOString()
const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

describe('formatWhen', () => {
  it('is relative within a week', () => {
    expect(formatWhen(ago(20_000), 'ja', NOW).short).toBe('1 分以内')
    expect(formatWhen(ago(3 * MIN), 'ja', NOW).short).toBe('3 分前')
    expect(formatWhen(ago(5 * HOUR + 10 * MIN), 'ja', NOW).short).toBe('5 時間前')
    expect(formatWhen(ago(DAY + HOUR), 'ja', NOW).short).toBe('1 日前')
    expect(formatWhen(ago(6 * DAY), 'en', NOW).short).toBe('6 days ago')
  })

  it('is the date alone from a week on', () => {
    const at = ago(7 * DAY)
    expect(formatWhen(at, 'ja', NOW).short).toBe(new Intl.DateTimeFormat('ja', { dateStyle: 'short' }).format(new Date(at)))
  })

  it('keeps the exact date with the time zone for the tooltip', () => {
    const at = ago(3 * MIN)
    expect(formatWhen(at, 'en', NOW).full).toBe(new Intl.DateTimeFormat('en', { dateStyle: 'long', timeStyle: 'long' }).format(new Date(at)))
  })

  it('treats a time a little ahead as now, and leaves a bad date as it is', () => {
    expect(formatWhen(new Date(NOW + 30_000).toISOString(), 'en', NOW).short).toBe('this minute')
    expect(formatWhen('not a date', 'ja', NOW)).toEqual({ short: 'not a date', full: 'not a date' })
  })
})
