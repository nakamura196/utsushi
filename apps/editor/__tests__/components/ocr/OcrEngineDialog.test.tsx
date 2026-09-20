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
  // that server, and the launcher is not on their machine yet.
  it('offers the launcher download when an engine needs a local server', () => {
    show([browserEngine, localServerEngine])
    const link = screen.getByTestId('ocr-launcher-download')
    expect(link).toHaveAttribute('href', '/downloads/paddle-ocr-launcher.zip')
  })

  it('offers nothing to download when every engine runs in the browser', () => {
    show([browserEngine])
    expect(screen.queryByTestId('ocr-launcher-download')).toBeNull()
  })
})
