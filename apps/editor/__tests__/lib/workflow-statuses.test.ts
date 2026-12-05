// The status list a repository defines (docs/plans/workflow-status.md, (a)).

import {
  DEFAULT_STATUSES,
  finishedCount,
  finishedId,
  finishedPercent,
  isDefaultStatuses,
  isStatusId,
  middleRankOf,
  resolveStatusLabel,
  statusStageOf,
  tallyStatuses,
  type WorkflowStatus,
} from '@/lib/workflow-statuses'
import { effectivePageStatus } from '@/lib/ge-profile'
import { countProgress, summaryStatus } from '@/lib/books'
import { workflowStatusesOf } from '@/lib/editor-mode'

const toyo: WorkflowStatus[] = [
  { id: 'todo', label: { ja: '準備済', en: 'Ready' } },
  { id: 'in-progress', label: { ja: '作業中', en: 'In progress' } },
  { id: 'done', label: { ja: '作業完了', en: 'Work done' }, credit: true },
  { id: 'checked', label: { ja: '確認済', en: 'Checked' } },
]

describe('status ids', () => {
  it.each(['todo', 'in-progress', 'a1', 'checked-2'])('accepts %s', (id) => expect(isStatusId(id)).toBe(true))
  it.each(['', 'Todo', '1a', '-a', 'a_b', '準備済', 'a b', 'a"'])('rejects %j', (id) => expect(isStatusId(id)).toBe(false))
})

describe('labels', () => {
  it('a plain string is the label in every language', () => {
    expect(resolveStatusLabel({ id: 'x', label: 'Ready' }, 'ja')).toBe('Ready')
  })
  it('takes the language asked for', () => {
    expect(resolveStatusLabel(toyo[0], 'ja')).toBe('準備済')
    expect(resolveStatusLabel(toyo[0], 'en')).toBe('Ready')
  })
  it('falls back to the other language, then to the id', () => {
    expect(resolveStatusLabel({ id: 'x', label: { en: 'Only English' } }, 'ja')).toBe('Only English')
    expect(resolveStatusLabel({ id: 'x', label: { ja: '日本語のみ' } }, 'en')).toBe('日本語のみ')
    expect(resolveStatusLabel({ id: 'x' }, 'ja')).toBe('x')
  })
})

describe('the default list', () => {
  it('is the three built-in statuses, with no labels of its own (the messages give them)', () => {
    expect(DEFAULT_STATUSES.map((s) => s.id)).toEqual(['todo', 'in-progress', 'done'])
    expect(isDefaultStatuses(DEFAULT_STATUSES)).toBe(true)
    expect(workflowStatusesOf(undefined)).toBe(DEFAULT_STATUSES)
    expect(workflowStatusesOf({})).toBe(DEFAULT_STATUSES)
  })
  it('a list with the same ids but labels is not the default', () => {
    expect(isDefaultStatuses(toyo.slice(0, 3))).toBe(false)
  })
})

describe('colours of the stages in between', () => {
  it('numbers only the statuses between the first and the last', () => {
    expect(toyo.map((s) => middleRankOf(toyo, s.id))).toEqual([-1, 0, 1, -1])
    expect(DEFAULT_STATUSES.map((s) => middleRankOf(DEFAULT_STATUSES, s.id))).toEqual([-1, 0, -1])
    expect(middleRankOf(toyo, null)).toBe(-1)
    expect(middleRankOf(toyo, 'proofread')).toBe(-1)
  })
})

describe('tally and "finished"', () => {
  it('the last status of the list is finished', () => {
    expect(finishedId(toyo)).toBe('checked')
    const t = tallyStatuses(['todo', 'checked', 'done', 'checked', null, undefined, 'old'], toyo)
    expect(t).toEqual({ byId: { todo: 1, 'in-progress': 0, done: 1, checked: 2 }, unset: 2, unknown: 1, total: 7 })
    expect(finishedCount(t, toyo)).toBe(2)
    expect(finishedPercent(t, toyo)).toBe(29)
  })
  it('percent of an empty tally is 0', () => {
    expect(finishedPercent(tallyStatuses([], toyo), toyo)).toBe(0)
  })
  it('stages by position', () => {
    expect(statusStageOf(toyo, 'todo')).toBe('first')
    expect(statusStageOf(toyo, 'done')).toBe('middle')
    expect(statusStageOf(toyo, 'checked')).toBe('last')
    expect(statusStageOf(toyo, null)).toBe('unset')
    expect(statusStageOf(toyo, 'old')).toBe('unknown')
    expect(statusStageOf([{ id: 'only', label: 'x' }], 'only')).toBe('last')
  })
})

describe('genetic pages with a list', () => {
  it('infers "in progress" from signs only with the default list', () => {
    expect(effectivePageStatus(undefined, 3)).toBe('in-progress')
    expect(effectivePageStatus(undefined, 0)).toBe('todo')
    expect(effectivePageStatus(undefined, 3, toyo)).toBeNull()
    expect(effectivePageStatus('checked', 0, toyo)).toBe('checked')
    expect(summaryStatus({ signCount: 5 }, toyo)).toBeNull()
  })
  it('counts progress against the list: finished = last status', () => {
    const p = countProgress(['checked', 'done', null, 'old'], toyo)
    expect(p).toMatchObject({ total: 4, finished: 1, percent: 25, unset: 1, unknown: 1 })
    expect(p.byId.done).toBe(1)
  })
})
