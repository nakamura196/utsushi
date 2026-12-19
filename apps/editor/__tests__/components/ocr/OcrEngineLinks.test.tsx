import { render, screen } from '@testing-library/react'
import { OcrEngineSelect } from '@/components/ocr/OcrEngineSelect'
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

function show(engines: OcrEngineMeta[], engineId: string) {
  render(
    <OcrEngineSelect
      engines={engines}
      engineId={engineId}
      onChange={() => {}}
    />,
  )
}

describe('OcrEngineSelect: where to get a local engine', () => {
  // The proofreader cannot use a local-server engine without first starting
  // that server, and neither Local OCR nor the launcher is on their machine yet.
  it('points to Local OCR first, and still offers the launcher', () => {
    show([browserEngine, localServerEngine], 'paddle-local')
    const app = screen.getByTestId('ocr-local-app')
    expect(app).toHaveAttribute('href', 'https://lo.ldas.jp/')
    expect(app).toHaveAttribute('target', '_blank')
    const link = screen.getByTestId('ocr-launcher-download')
    expect(link).toHaveAttribute('href', '/downloads/paddle-ocr-launcher.zip')
  })

  it('offers nothing to download for an engine that runs in the browser', () => {
    show([browserEngine, localServerEngine], 'ndl-koten')
    expect(screen.queryByTestId('ocr-local-app')).toBeNull()
    expect(screen.queryByTestId('ocr-launcher-download')).toBeNull()
  })
})
