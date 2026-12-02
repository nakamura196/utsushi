import { render, screen, fireEvent } from '@testing-library/react'
import { Header } from '@/components/layout/Header'

// Isolate the Header from auth/theme/navigation children so the test only
// exercises the toolbar's own button wiring.
vi.mock('@/lib/session', () => ({
  useSession: () => ({ data: { user: { name: 'tester' } }, status: 'authenticated' }),
}))
vi.mock('@/components/auth/LoginButton', () => ({ LoginButton: () => null }))
vi.mock('@/components/auth/UserDropdown', () => ({ UserDropdown: () => null }))
vi.mock('@/components/ui/ThemeToggle', () => ({ ThemeToggle: () => null }))
vi.mock('@/components/ui/LanguageSwitcher', () => ({ LanguageSwitcher: () => null }))
vi.mock('@/src/i18n/navigation', () => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Link: ({ children }: any) => <>{children}</>,
}))

// use-intl is globally mocked to echo the key, so t('moreActions') === 'moreActions'.
function renderHeader(overrides: Partial<React.ComponentProps<typeof Header>> = {}) {
  const props = {
    onFileUpload: vi.fn(),
    onSave: vi.fn(),
    onGitHubSave: vi.fn(),
    onDownload: vi.fn(),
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

  it('omits branch badge and links to main when no branch is specified', () => {
    renderHeader({
      currentFile: { owner: 'toyo-bunko', repo: 'toyo_urenja_tei', path: 'docs/001-01.xml' },
    })
    expect(screen.queryByTestId('header-branch-badge')).not.toBeInTheDocument()
    expect(screen.getByTitle('View on GitHub')).toHaveAttribute(
      'href',
      'https://github.com/toyo-bunko/toyo_urenja_tei/blob/main/docs/001-01.xml',
    )
  })

  it('shows branch badge and links to that branch (including slashes) when branch is set', () => {
    renderHeader({
      currentFile: {
        owner: 'toyo-bunko',
        repo: 'toyo_urenja_tei',
        path: 'docs/001-01.xml',
        branch: 'feat/ocr-trial',
      },
    })
    expect(screen.getByTestId('header-branch-badge')).toHaveTextContent('feat/ocr-trial')
    expect(screen.getByTitle('View on GitHub')).toHaveAttribute(
      'href',
      'https://github.com/toyo-bunko/toyo_urenja_tei/blob/feat/ocr-trial/docs/001-01.xml',
    )
  })
})
