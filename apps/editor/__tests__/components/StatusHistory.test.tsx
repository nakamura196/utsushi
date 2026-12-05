// The history pop-up next to the status selectors (docs/plans/workflow-status.md, (b)).

import { render, screen, fireEvent, within } from '@testing-library/react'
import { StatusHistoryButton } from '@/components/books/StatusHistory'

const changes = [
  { status: 'done', when: '2026-12-18T07:31:12Z', by: 'corrector' },
  { when: '2026-12-10T01:02:03Z', by: 'lead' },
  { status: 'todo', when: '2026-12-01T00:00:00Z', who: '#nakamura' },
]

it('shows the number of records and lists all of them, newest first, when opened', () => {
  render(<StatusHistoryButton changes={changes} />)
  const button = screen.getByTestId('status-history-button')
  expect(button).toHaveTextContent('3')
  expect(screen.queryByTestId('status-history-list')).toBeNull()
  fireEvent.click(button)
  const rows = within(screen.getByTestId('status-history-list')).getAllByRole('listitem')
  expect(rows).toHaveLength(3)
  expect(rows[0]).toHaveTextContent('corrector')
  expect(rows[1]).toHaveTextContent('lead')
  expect(rows[2]).toHaveTextContent('#nakamura')
})
