import { render, screen, fireEvent } from '@testing-library/react'
import { PageNav } from '@/components/viewer/PageNav'

describe('PageNav', () => {
  beforeEach(() => localStorage.clear())

  function buttons() {
    return screen.getByTestId('page-nav').querySelectorAll('[data-testid$="-page-button"]')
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

  it('swaps the sides when reversed', () => {
    const onPageChange = vi.fn()
    render(<PageNav currentPageIndex={0} totalPages={5} onPageChange={onPageChange} reversed />)
    const [left] = Array.from(buttons())
    fireEvent.click(left)
    expect(onPageChange).toHaveBeenLastCalledWith(1)
    expect(screen.getByTestId('prev-page-button')).toBeDisabled()
  })

  describe('typing the page number', () => {
    const open = () => {
      const onPageChange = vi.fn()
      render(<PageNav currentPageIndex={2} totalPages={111} onPageChange={onPageChange} />)
      fireEvent.doubleClick(screen.getByTestId('page-number'))
      return { onPageChange, input: screen.getByTestId('page-number-input') }
    }

    it.each([['24', 23], ['２４', 23], ['111', 110]])('goes to %s', (value, index) => {
      const { onPageChange, input } = open()
      fireEvent.change(input, { target: { value } })
      fireEvent.keyDown(input, { key: 'Enter' })
      expect(onPageChange).toHaveBeenCalledWith(index)
      expect(screen.queryByTestId('page-number-input')).toBeNull()
    })

    it.each(['0', '112', 'x', ''])('stays on %j', (value) => {
      const { onPageChange, input } = open()
      fireEvent.change(input, { target: { value } })
      fireEvent.keyDown(input, { key: 'Enter' })
      expect(onPageChange).not.toHaveBeenCalled()
      expect(input).toHaveAttribute('aria-invalid', 'true')
    })

    it.each(['Escape', 'blur'])('leaves without moving on %s', (how) => {
      const { onPageChange, input } = open()
      fireEvent.change(input, { target: { value: '9' } })
      if (how === 'blur') fireEvent.blur(input)
      else fireEvent.keyDown(input, { key: 'Escape' })
      expect(onPageChange).not.toHaveBeenCalled()
      expect(screen.queryByTestId('page-number-input')).toBeNull()
    })
  })
})
