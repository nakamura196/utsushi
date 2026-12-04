// /books for an OCR repository whose books are one TEI file each (docs/plans/ocr-books.md, Stage 1):
// the list is read from the index, opens each book in the OCR editor, and writes nothing.

import { render, screen, fireEvent, within } from '@testing-library/react'
import type { MockedFunction } from 'vitest'
import { MemoryRouter } from 'react-router'
import BooksPage from '@/src/pages/Books'
import { resolveEditorMode, parseModeConfig } from '@/lib/editor-mode'
import { readBooksIndex, listBooks, createBook } from '@/lib/book-store'
import { useSession } from '@/lib/session'
import type { BooksIndex } from '@/lib/ocr-books'

let params = new URLSearchParams()
vi.mock('@/src/navigation', () => ({ useSearchParams: () => params }))
vi.mock('@/lib/session', () => ({ useSession: vi.fn(), signIn: vi.fn() }))
vi.mock('@/components/layout/SimpleHeader', () => ({ SimpleHeader: () => null }))
vi.mock('@/lib/editor-mode', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/editor-mode')>()),
  resolveEditorMode: vi.fn(),
}))
vi.mock('@/lib/book-store', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/book-store')>()),
  readBooksIndex: vi.fn(),
  listBooks: vi.fn(),
  createBook: vi.fn(),
}))

const Books = () => (
  <MemoryRouter initialEntries={['/ja/books']}>
    <BooksPage />
  </MemoryRouter>
)

const mockResolve = resolveEditorMode as MockedFunction<typeof resolveEditorMode>
const mockIndex = readBooksIndex as MockedFunction<typeof readBooksIndex>

const index: BooksIndex = {
  version: 1,
  books: {
    '001-10': { file: 'docs/001-10.xml', title: '大般若波羅蜜多經 46', pages: 100, status: 'done' },
    '001-02': { file: 'docs/001-02.xml', title: '大般若波羅蜜多經 6', pages: 107, status: 'in-progress' },
    '332': { file: 'docs/332.xml', title: '收録經典不明', pages: 0 },
  },
}

beforeEach(() => {
  vi.mocked(useSession).mockReturnValue({ data: null, status: 'authenticated', update: vi.fn() } as unknown as ReturnType<typeof useSession>)
  params = new URLSearchParams({ owner: 'toyo-bunko', repo: 'toyo_urenja_tei', branch: 'books' })
  mockResolve.mockResolvedValue(
    parseModeConfig('{"mode":"ocr","books":{"layout":"file-per-book","dir":"docs","index":"books-index.json"}}'),
  )
  mockIndex.mockReset()
})

it('lists books from the index in shelf-number order and links each to the OCR editor on the branch', async () => {
  mockIndex.mockResolvedValue(index)
  render(<Books />)
  const table = await screen.findByTestId('file-books-table')
  const rows = within(table).getAllByRole('row').slice(1)
  expect(rows.map((r) => within(r).getAllByRole('cell')[0].textContent)).toEqual(['001-02', '001-10', '332'])
  const link = within(rows[0]).getByRole('link')
  const href = new URL(link.getAttribute('href')!, 'http://x')
  expect(href.pathname).toMatch(/\/editor$/)
  expect(href.searchParams.get('gh_path')).toBe('docs/001-02.xml')
  expect(href.searchParams.get('gh_branch')).toBe('books')
  expect(mockIndex).toHaveBeenCalledWith('toyo-bunko', 'toyo_urenja_tei', 'books-index.json', undefined, 'books')
  // Read only: none of the folder-per-book reads or writes run.
  expect(listBooks).not.toHaveBeenCalled()
  expect(createBook).not.toHaveBeenCalled()
  expect(screen.queryByRole('button', { name: /add book/i })).toBeNull()
})

it('filters by status (with "not set") and by shelf number or title', async () => {
  mockIndex.mockResolvedValue(index)
  const { container } = render(<Books />)
  await screen.findByTestId('file-books-table')
  const rowNames = () =>
    within(screen.getByTestId('file-books-table'))
      .getAllByRole('row')
      .slice(1)
      .map((r) => within(r).getAllByRole('cell')[0].textContent)

  fireEvent.click(container.querySelector('[data-filter="unset"]')!)
  expect(rowNames()).toEqual(['332'])
  fireEvent.click(container.querySelector('[data-filter="done"]')!)
  expect(rowNames()).toEqual(['001-10'])
  fireEvent.click(container.querySelector('[data-filter="all"]')!)
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: '收録' } })
  expect(rowNames()).toEqual(['332'])
})

it('no index yet: says how to build it, instead of an empty list', async () => {
  mockIndex.mockResolvedValue(null)
  render(<Books />)
  // (the test stub returns message keys)
  expect(await screen.findByText('noIndex')).toBeInTheDocument()
  expect(screen.queryByTestId('file-books-table')).toBeNull()
})

it('an OCR repository without "books" still has no book view', async () => {
  mockResolve.mockResolvedValue(parseModeConfig('{"mode":"ocr"}'))
  render(<Books />)
  expect(await screen.findByText('notBookRepository')).toBeInTheDocument()
  expect(mockIndex).not.toHaveBeenCalled()
})
