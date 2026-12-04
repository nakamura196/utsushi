// /news lists the announcements newest first, each linking to /news/:id;
// the detail page shows one entry, and an unknown id gets a friendly message.

import { render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import NewsPage from '@/src/pages/News'
import NewsDetailPage from '@/src/pages/NewsDetail'
import { NEWS } from '@/content/news'

vi.mock('@/components/layout/SimpleHeader', () => ({ SimpleHeader: () => null }))

const App = ({ path }: { path: string }) => (
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/:locale/news" element={<NewsPage />} />
      <Route path="/:locale/news/:id" element={<NewsDetailPage />} />
    </Routes>
  </MemoryRouter>
)

it('lists every entry newest first, linking to its detail page', () => {
  render(<App path="/ja/news" />)
  const items = within(screen.getByTestId('news-list')).getAllByRole('listitem')
  const expected = [...NEWS].sort((a, b) => b.date.localeCompare(a.date))
  expect(items).toHaveLength(expected.length)
  items.forEach((item, i) => {
    expect(within(item).getByRole('link').getAttribute('href')).toBe(`/ja/news/${expected[i].id}`)
  })
})

it('shows the full entry and a link back to the list', () => {
  const entry = NEWS[0]
  render(<App path={`/ja/news/${entry.id}`} />)
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(entry.title.ja)
  expect(document.title).toBe(entry.title.ja)
  expect(screen.getByRole('link', { name: 'backToList' }).getAttribute('href')).toBe('/ja/news')
})

it('shows a not-found message with a link to the list for an unknown id', () => {
  render(<App path="/ja/news/no-such-entry" />)
  expect(screen.getByTestId('news-not-found')).toBeTruthy()
  expect(screen.getByRole('link', { name: 'backToList' }).getAttribute('href')).toBe('/ja/news')
})
