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
import { downloadCsv } from '@/lib/books-csv'

let params = new URLSearchParams()
vi.mock('@/src/navigation', () => ({ useSearchParams: () => params }))
vi.mock('@/lib/session', () => ({ useSession: vi.fn(), signIn: vi.fn() }))
vi.mock('@/components/layout/SimpleHeader', () => ({ SimpleHeader: () => null }))
vi.mock('@/lib/editor-mode', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/editor-mode')>()),
  resolveEditorMode: vi.fn(),
}))
vi.mock('@/lib/books-csv', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/books-csv')>()),
  downloadCsv: vi.fn(),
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
  version: 2,
  books: {
    '001-10': { file: 'docs/001-10.xml', title: '大般若波羅蜜多經 46', pages: 100, status: 'done' },
    '001-02': { file: 'docs/001-02.xml', title: '大般若波羅蜜多經 6', pages: 107, status: 'in-progress' },
    '332': { file: 'docs/332.xml', title: '收録經典不明', pages: 0 },
  },
}

beforeEach(() => {
  sessionStorage.clear()
  vi.mocked(useSession).mockReturnValue({ data: null, status: 'authenticated', update: vi.fn() } as unknown as ReturnType<typeof useSession>)
  params = new URLSearchParams({ owner: 'toyo-bunko', repo: 'books-tei', branch: 'books' })
  mockResolve.mockResolvedValue(
    parseModeConfig('{"mode":"ocr","books":{"layout":"file-per-book","dir":"docs","index":"books-index.json"}}'),
  )
  mockIndex.mockReset()
})

it('lists books from the index in shelf-number order; the shelf number opens the OCR editor as before, and "Pages" the canvas list, both on the branch', async () => {
  mockIndex.mockResolvedValue(index)
  render(<Books />)
  const table = await screen.findByTestId('file-books-table')
  const rows = within(table).getAllByRole('row').slice(1)
  expect(rows.map((r) => within(r).getByTestId('file-books-name').textContent)).toEqual(['001-02', '001-10', '332'])
  const list = new URL(within(rows[0]).getByTestId('file-books-open').getAttribute('href')!, 'http://x')
  expect(list.pathname).toMatch(/\/books$/)
  expect(list.searchParams.get('file')).toBe('docs/001-02.xml')
  expect(list.searchParams.get('branch')).toBe('books')
  const href = new URL(within(rows[0]).getByTestId('file-books-name').getAttribute('href')!, 'http://x')
  expect(href.pathname).toMatch(/\/editor$/)
  expect(href.searchParams.get('gh_path')).toBe('docs/001-02.xml')
  expect(href.searchParams.get('gh_branch')).toBe('books')
  expect(mockIndex).toHaveBeenCalledWith('toyo-bunko', 'books-tei', 'books-index.json', undefined, 'books')
  // Read only: none of the folder-per-book reads or writes run.
  expect(listBooks).not.toHaveBeenCalled()
  expect(createBook).not.toHaveBeenCalled()
  expect(screen.queryByRole('button', { name: /add book/i })).toBeNull()
})

it('filters by status (with "not set") and by shelf number or title', async () => {
  mockIndex.mockResolvedValue(index)
  const { container, unmount } = render(<Books />)
  await screen.findByTestId('file-books-table')
  const rowNames = () =>
    within(screen.getByTestId('file-books-table'))
      .getAllByRole('row')
      .slice(1)
      .map((r) => within(r).getByTestId('file-books-name').textContent)

  fireEvent.click(container.querySelector('[data-filter="unset"]')!)
  expect(rowNames()).toEqual(['332'])
  // A second one is added to the first; pressing one again takes it out.
  fireEvent.click(container.querySelector('[data-filter="done"]')!)
  expect(rowNames()).toEqual(['001-10', '332'])
  fireEvent.click(container.querySelector('[data-filter="unset"]')!)
  expect(rowNames()).toEqual(['001-10'])
  // Opening a book and coming back keeps the choice.
  unmount()
  const again = render(<Books />)
  await screen.findByTestId('file-books-table')
  expect(rowNames()).toEqual(['001-10'])
  fireEvent.click(again.container.querySelector('[data-filter="all"]')!)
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

const toyoConfig = `{"mode":"ocr","books":{"layout":"file-per-book","dir":"docs"},"statuses":[
  {"id":"todo","label":{"ja":"準備済","en":"Ready"}},
  {"id":"in-progress","label":{"ja":"作業中","en":"In progress"}},
  {"id":"done","label":{"ja":"作業完了","en":"Work done"},"credit":true},
  {"id":"checked","label":"確認済"}]}`

describe('a status list of the repository\'s own (docs/plans/workflow-status.md)', () => {
  const custom: BooksIndex = {
    version: 2,
    books: {
      '001-01': { file: 'docs/001-01.xml', title: 'A', pages: 1, status: 'checked' },
      '001-02': { file: 'docs/001-02.xml', title: 'B', pages: 1, status: 'todo' },
      '001-03': { file: 'docs/001-03.xml', title: 'C', pages: 1, status: 'proofread' },
      '001-04': { file: 'docs/001-04.xml', title: 'D', pages: 1 },
    },
  }
  beforeEach(() => mockResolve.mockResolvedValue(parseModeConfig(toyoConfig)))

  it('filters in the order of the list, with a separate filter for a status that is not in it', async () => {
    mockIndex.mockResolvedValue(custom)
    const { container } = render(<Books />)
    await screen.findByTestId('file-books-table')
    const filters = [...container.querySelectorAll('[data-filter]')].map((b) => b.getAttribute('data-filter'))
    expect(filters).toEqual(['all', 'unset', 'todo', 'in-progress', 'done', 'checked', 'unknown'])
    const rowNames = () =>
      within(screen.getByTestId('file-books-table')).getAllByRole('row').slice(1).map((r) => within(r).getByTestId('file-books-name').textContent)
    fireEvent.click(container.querySelector('[data-filter="checked"]')!)
    expect(rowNames()).toEqual(['001-01'])
    fireEvent.click(container.querySelector('[data-filter="checked"]')!)
    fireEvent.click(container.querySelector('[data-filter="unknown"]')!)
    expect(rowNames()).toEqual(['001-03'])
    // The unknown value is shown as it is, marked as unknown.
    expect(within(screen.getByTestId('file-books-table')).getByText('proofread (statusUnknown)')).toBeInTheDocument()
  })

  it('shows no filter for unknown statuses when there are none', async () => {
    mockIndex.mockResolvedValue({ version: 2, books: { a: custom.books['001-01'] } })
    const { container } = render(<Books />)
    await screen.findByTestId('file-books-table')
    expect(container.querySelector('[data-filter="unknown"]')).toBeNull()
  })

  it('"Download CSV" writes the rows as shown: filtered, with labels of the screen language', async () => {
    mockIndex.mockResolvedValue(custom)
    const { container } = render(<Books />)
    await screen.findByTestId('file-books-table')
    fireEvent.click(container.querySelector('[data-filter="checked"]')!)
    fireEvent.click(screen.getByTestId('books-download-csv'))
    expect(downloadCsv).toHaveBeenCalledTimes(1)
    const [text, fileName] = vi.mocked(downloadCsv).mock.calls[0]
    const lines = text.slice(1).split('\r\n')
    expect(lines).toHaveLength(3) // header, one book, empty after the last CRLF
    expect(lines[1]).toMatch(/^001-01,docs\/001-01\.xml,A,1,checked,確認済,,,http/)
    expect(lines[1]).toContain('gh_branch=books')
    expect(fileName).toMatch(/^books-tei-books-\d{8}\.csv$/)
  })
})

describe('the credit column (a status with "credit": true)', () => {
  const credited: BooksIndex = {
    version: 2,
    books: {
      '001-01': {
        file: 'docs/001-01.xml',
        title: 'A',
        pages: 1,
        status: 'checked',
        statusBy: 'lead',
        statusAt: '2026-12-20T02:10:00Z',
        stages: { done: { by: 'corrector', at: '2026-12-18T07:31:12Z' }, checked: { by: 'lead', at: '2026-12-20T02:10:00Z' } },
      },
      '001-02': { file: 'docs/001-02.xml', title: 'B', pages: 1, status: 'done', stages: { done: { by: 'other', at: '2026-12-01T00:00:00Z' } } },
      '001-03': { file: 'docs/001-03.xml', title: 'C', pages: 1 },
    },
  }

  it('shows who set it (still visible after "checked"), filters by that person, and the CSV follows the filter', async () => {
    mockResolve.mockResolvedValue(parseModeConfig(toyoConfig))
    mockIndex.mockResolvedValue(credited)
    render(<Books />)
    await screen.findByTestId('file-books-table')
    expect(screen.getByTestId('file-books-credit-head')).toHaveTextContent('作業完了')
    const rowNames = () =>
      within(screen.getByTestId('file-books-table')).getAllByRole('row').slice(1).map((r) => within(r).getByTestId('file-books-name').textContent)
    const first = within(screen.getByTestId('file-books-table')).getAllByRole('row')[1]
    expect(within(first).getByTestId('file-books-credit')).toHaveTextContent('corrector')
    expect(rowNames()).toEqual(['001-01', '001-02', '001-03'])
    fireEvent.change(screen.getByTestId('file-books-credit-filter'), { target: { value: 'other' } })
    expect(rowNames()).toEqual(['001-02'])
    vi.mocked(downloadCsv).mockClear()
    fireEvent.click(screen.getByTestId('books-download-csv'))
    const lines = vi.mocked(downloadCsv).mock.calls[0][0].slice(1).split('\r\n')
    expect(lines[0]).toMatch(/,credit_status,credit_by,credit_at$/)
    expect(lines[1]).toMatch(/,done,other,2026-12-01T00:00:00Z$/)
  })

  it('has no such column or filter when no status has credit', async () => {
    mockIndex.mockResolvedValue(credited)
    render(<Books />)
    await screen.findByTestId('file-books-table')
    expect(screen.queryByTestId('file-books-credit-head')).toBeNull()
    expect(screen.queryByTestId('file-books-credit-filter')).toBeNull()
  })
})

it('the default list: Download CSV is there too, and a book with no status has empty status columns', async () => {
  vi.mocked(downloadCsv).mockClear()
  mockIndex.mockResolvedValue(index)
  render(<Books />)
  await screen.findByTestId('file-books-table')
  fireEvent.click(screen.getByTestId('books-download-csv'))
  const lines = vi.mocked(downloadCsv).mock.calls[0][0].slice(1).split('\r\n')
  expect(lines).toHaveLength(5)
  expect(lines[3]).toMatch(/^332,docs\/332\.xml,收録經典不明,0,,,,,http/)
})
