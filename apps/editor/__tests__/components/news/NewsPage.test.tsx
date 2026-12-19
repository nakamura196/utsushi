import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import NewsPage from '@/src/pages/News'
import NewsDetailPage from '@/src/pages/NewsDetail'
import { NEWS } from '@/content/news'

// The page itself is what we verify; the header pulls in auth/theme machinery
// that is irrelevant here.
vi.mock('@/components/layout/SimpleHeader', () => ({ SimpleHeader: () => null }))

// use-intl is globally mocked: useLocale() returns 'ja', t(key) echoes the key.

const Detail = ({ id }: { id: string }) => (
  <MemoryRouter initialEntries={[`/ja/news/${id}`]}>
    <Routes>
      <Route path="/:locale/news/:id" element={<NewsDetailPage />} />
    </Routes>
  </MemoryRouter>
)

describe('NewsPage (お知らせ)', () => {
  it('lists every entry with its localized title and date', () => {
    render(<MemoryRouter><NewsPage /></MemoryRouter>)
    for (const entry of NEWS) {
      expect(screen.getByText(entry.title.ja)).toBeInTheDocument()
      expect(screen.getAllByText(entry.date).length).toBeGreaterThan(0)
    }
  })

  it('renders entry body paragraphs on the detail page', () => {
    for (const entry of NEWS) {
      const { unmount } = render(<Detail id={entry.id} />)
      for (const paragraph of entry.body.ja) {
        expect(screen.getByText((_, el) => el?.tagName === 'P' && el.textContent === paragraph)).toBeInTheDocument()
      }
      unmount()
    }
  })

  it('shows the demo GIF for entries that have one', () => {
    const withImages = NEWS.filter((e) => e.image)
    expect(withImages.length).toBeGreaterThan(0)
    for (const entry of withImages) {
      const { unmount } = render(<Detail id={entry.id} />)
      expect(screen.getByAltText(entry.image!.alt.ja)).toHaveAttribute('src', entry.image!.src)
      unmount()
    }
  })
})

describe('NEWS content invariants', () => {
  it('has unique ids and ISO dates, newest first', () => {
    const ids = NEWS.map((e) => e.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const entry of NEWS) {
      expect(entry.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    }
    const dates = NEWS.map((e) => e.date)
    expect([...dates].sort().reverse()).toEqual(dates)
  })

  it('provides both locales for every entry', () => {
    for (const entry of NEWS) {
      expect(entry.title.ja.trim()).not.toBe('')
      expect(entry.title.en.trim()).not.toBe('')
      expect(entry.body.ja.length).toBeGreaterThan(0)
      expect(entry.body.en.length).toBeGreaterThan(0)
    }
  })

  it('references images by app-served absolute paths (under public/)', () => {
    for (const entry of NEWS) {
      if (entry.image) {
        expect(entry.image.src).toMatch(/^\/(changelog|guide)\//)
      }
    }
  })
})
