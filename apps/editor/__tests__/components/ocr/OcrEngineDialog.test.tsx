import { render, screen } from '@testing-library/react'
import { OcrEngineDialog } from '@/components/ocr/OcrEngineDialog'
import type { OcrEngineMeta } from '@/lib/ocr/types'

const browserEngine: OcrEngineMeta = {
  id: 'ndl-koten',
  labelKey: 'engines.ndlKoten',
  scripts: ['ja-classical'],
  modelLoad: { kind: 'public-assets', basePath: '/models/' },
}
const localServerEngine: OcrEngineMeta = {
  id: 'paddle-local',
  labelKey: 'engines.paddleLocal',
  scripts: ['ja-classical'],
  modelLoad: {
    kind: 'local-server',
    endpoint: 'http://127.0.0.1:8080',
    app: 'https://lo.ldas.jp/',
    launcher: '/downloads/paddle-ocr-launcher.zip',
  },
}

function show(engines: OcrEngineMeta[]) {
  render(
    <OcrEngineDialog
      open
      onClose={() => {}}
      engines={engines}
      engineId={engines[0].id}
      onChange={() => {}}
    />,
  )
}

describe('OcrEngineDialog', () => {
  // The proofreader cannot use a local-server engine without first starting
  // that server, and neither Local OCR nor the launcher is on their machine yet.
  it('points to Local OCR first, and still offers the launcher', () => {
    show([browserEngine, localServerEngine])
    const app = screen.getByTestId('ocr-local-app')
    expect(app).toHaveAttribute('href', 'https://lo.ldas.jp/')
    expect(app).toHaveAttribute('target', '_blank')
    const link = screen.getByTestId('ocr-launcher-download')
    expect(link).toHaveAttribute('href', '/downloads/paddle-ocr-launcher.zip')
  })

  it('offers nothing to download when every engine runs in the browser', () => {
    show([browserEngine])
    expect(screen.queryByTestId('ocr-local-app')).toBeNull()
    expect(screen.queryByTestId('ocr-launcher-download')).toBeNull()
  })
})
