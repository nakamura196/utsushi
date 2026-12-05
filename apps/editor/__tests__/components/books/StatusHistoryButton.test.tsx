// The "History" button next to the status selector: lists every status change, newest first.

import { render, screen, fireEvent, within } from '@testing-library/react'
import { StatusHistoryButton } from '@/components/books/StatusHistoryButton'
import { DEFAULT_STATUSES } from '@/lib/workflow-statuses'

const changes = [
  { status: 'done', when: '2026-12-18T07:31:12Z', by: 'corrector' },
  { status: 'in-progress', when: '2026-12-10T01:02:03Z', by: 'corrector' },
  { when: '2026-12-01T00:00:00Z', who: '#nakamura' },
]

it('is closed until pressed, then lists all changes in the given order, and closes on Escape', () => {
  render(<StatusHistoryButton changes={changes} statuses={DEFAULT_STATUSES} />)
  expect(screen.queryByTestId('status-history')).toBeNull()
  fireEvent.click(screen.getByTestId('status-history-button'))
  const items = within(screen.getByTestId('status-history')).getAllByTestId('status-history-item')
  expect(items).toHaveLength(3)
  expect(items[0]).toHaveTextContent('corrector')
  expect(items[2]).toHaveTextContent('#nakamura')
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(screen.queryByTestId('status-history')).toBeNull()
})

it('says so when there is nothing recorded', () => {
  render(<StatusHistoryButton changes={[]} statuses={DEFAULT_STATUSES} />)
  fireEvent.click(screen.getByTestId('status-history-button'))
  expect(screen.queryAllByTestId('status-history-item')).toHaveLength(0)
  expect(screen.getByText('statusHistoryEmpty')).toBeInTheDocument()
})
