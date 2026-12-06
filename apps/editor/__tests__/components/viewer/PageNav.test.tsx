import { render, screen, fireEvent } from '@testing-library/react'
import { PageNav } from '@/components/viewer/PageNav'

describe('PageNav', () => {
  beforeEach(() => localStorage.clear())

  function buttons() {
    return screen.getByTestId('page-nav').querySelectorAll('button')
  }

  it('puts previous on the left and next on the right by default', () => {
    const onPageChange = vi.fn()
    render(<PageNav currentPageIndex={2} totalPages={5} onPageChange={onPageChange} />)
    const [left, right] = Array.from(buttons())
    fireEvent.click(left)
    expect(onPageChange).toHaveBeenLastCalledWith(1)
    fireEvent.click(right)
    expect(onPageChange).toHaveBeenLastCalledWith(3)
  })

  it('swaps the sides and remembers the choice', () => {
    const onPageChange = vi.fn()
    const { unmount } = render(<PageNav currentPageIndex={2} totalPages={5} onPageChange={onPageChange} />)
    fireEvent.click(screen.getByTestId('page-nav-reverse-button'))
    const [left, right] = Array.from(buttons())
    fireEvent.click(left)
    expect(onPageChange).toHaveBeenLastCalledWith(3)
    fireEvent.click(right)
    expect(onPageChange).toHaveBeenLastCalledWith(1)
    expect(localStorage.getItem('tei-editor-page-nav-reverse')).toBe('1')

    unmount()
    render(<PageNav currentPageIndex={0} totalPages={5} onPageChange={onPageChange} />)
    expect(screen.getByTestId('page-nav-reverse-button')).toHaveAttribute('aria-pressed', 'true')
    // On the first page, "previous" (now on the right) is disabled and "next" (left) is not.
    expect(screen.getByTestId('prev-page-button')).toBeDisabled()
    expect(screen.getByTestId('next-page-button')).not.toBeDisabled()
  })
})
