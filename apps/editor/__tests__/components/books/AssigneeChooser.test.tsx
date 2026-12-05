import { render, screen, fireEvent } from '@testing-library/react'
import { AssigneeChooser } from '@/components/books/AssigneeChooser'

// use-intl is globally mocked to echo the key.
const select = () => screen.getByTestId('assignee-select') as HTMLSelectElement

describe('AssigneeChooser', () => {
  it('shows a collaborator as chosen when the list arrives after the first render', () => {
    const { rerender } = render(<AssigneeChooser collaborators={[]} current="alice" onApply={() => {}} />)
    // Before the list is read, the name can only be shown as free text.
    expect(select().value).toBe('__other')
    rerender(<AssigneeChooser collaborators={['Alice', 'bob']} current="alice" onApply={() => {}} />)
    expect(select().value).toBe('Alice')
    expect(screen.queryByTestId('assignee-text')).toBeNull()
  })

  it('shows a name that is not a collaborator as free text', () => {
    render(<AssigneeChooser collaborators={['bob']} current="山田" onApply={() => {}} />)
    expect(select().value).toBe('__other')
    expect((screen.getByTestId('assignee-text') as HTMLInputElement).value).toBe('山田')
  })

  it('keeps what the person picked when the list or the current assignee changes', () => {
    const { rerender } = render(<AssigneeChooser collaborators={['alice', 'bob']} onApply={() => {}} />)
    fireEvent.change(select(), { target: { value: 'bob' } })
    rerender(<AssigneeChooser collaborators={['alice', 'bob', 'carol']} current="alice" onApply={() => {}} />)
    expect(select().value).toBe('bob')
  })

  it('follows the saved assignee after Assign', async () => {
    const onApply = vi.fn(async () => {})
    const { rerender } = render(<AssigneeChooser collaborators={['alice', 'bob']} onApply={onApply} />)
    fireEvent.change(select(), { target: { value: 'bob' } })
    fireEvent.click(screen.getByTestId('assignee-apply'))
    await vi.waitFor(() => expect(onApply).toHaveBeenCalledWith({ login: 'bob' }))
    rerender(<AssigneeChooser collaborators={['alice', 'bob']} current="alice" onApply={onApply} />)
    await vi.waitFor(() => expect(select().value).toBe('alice'))
  })
})
