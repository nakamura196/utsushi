import '@testing-library/jest-dom'
import { render, screen, fireEvent } from '@testing-library/react'
import { Header } from '@/components/layout/Header'

// Isolate the Header from auth/theme/navigation children so the test only
// exercises the toolbar's own button wiring.
jest.mock('next-auth/react', () => ({
  useSession: () => ({ data: { user: { name: 'tester' } }, status: 'authenticated' }),
}))
jest.mock('@/components/auth/LoginButton', () => ({ LoginButton: () => null }))
jest.mock('@/components/auth/UserDropdown', () => ({ UserDropdown: () => null }))
jest.mock('@/components/ui/ThemeToggle', () => ({ ThemeToggle: () => null }))
jest.mock('@/components/ui/LanguageSwitcher', () => ({ LanguageSwitcher: () => null }))
jest.mock('@/src/i18n/navigation', () => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Link: ({ children }: any) => <>{children}</>,
}))

// next-intl is globally mocked to echo the key, so t('moreActions') === 'moreActions'.
function renderHeader(overrides: Partial<React.ComponentProps<typeof Header>> = {}) {
  const props = {
    onFileUpload: jest.fn(),
    onSave: jest.fn(),
    onGitHubSave: jest.fn(),
    onDownload: jest.fn(),
    hasDocument: true,
    saveLabel: '上書き保存',
    downloadLabel: 'XMLをダウンロード',
    ...overrides,
  }
  render(<Header {...props} />)
  return props
}

describe('Header — file actions toolbar', () => {
  it('shows the primary save button and wires it to onSave', () => {
    const { onSave } = renderHeader()
    const saveBtn = screen.getByRole('button', { name: '上書き保存' })
    fireEvent.click(saveBtn)
    expect(onSave).toHaveBeenCalledTimes(1)
  })

  it('keeps "Save As…" and "Download" hidden until the More menu is opened', () => {
    renderHeader()
    // saveToGitHub is the "Save As…" key; downloadXML/label the download item.
    expect(screen.queryByText('saveToGitHub')).not.toBeInTheDocument()
    expect(screen.queryByText('XMLをダウンロード')).not.toBeInTheDocument()
  })

  it('reveals the secondary actions when More is clicked and fires their callbacks', () => {
    const { onGitHubSave, onDownload } = renderHeader()

    fireEvent.click(screen.getByRole('button', { name: 'moreActions' }))

    const saveAs = screen.getByRole('menuitem', { name: 'saveToGitHub' })
    const download = screen.getByRole('menuitem', { name: 'XMLをダウンロード' })
    expect(saveAs).toBeInTheDocument()
    expect(download).toBeInTheDocument()

    fireEvent.click(saveAs)
    expect(onGitHubSave).toHaveBeenCalledTimes(1)
    // Selecting an item closes the menu.
    expect(screen.queryByRole('menuitem', { name: 'XMLをダウンロード' })).not.toBeInTheDocument()
  })

  it('does not render the More menu when there are no secondary actions', () => {
    renderHeader({ onGitHubSave: undefined, onDownload: undefined })
    expect(screen.queryByRole('button', { name: 'moreActions' })).not.toBeInTheDocument()
  })
})
