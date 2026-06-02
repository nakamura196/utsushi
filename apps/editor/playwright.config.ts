import { defineConfig, devices } from '@playwright/test'

// End-to-end tests that double as demo-video recordings. Inspired by the
// recorder pipeline in /Users/nakamura/git/blog (Playwright drives the real app
// and captures video). Unlike the Jest unit suite, these run the real OCR
// engines in a real browser, so they need the dev server + network and are slow
// — run them with `pnpm e2e` (or `pnpm demo:video`), not in the unit CI.

const PORT = Number(process.env.E2E_PORT ?? 3100)
const HOST = `http://localhost:${PORT}`

export default defineConfig({
  testDir: './e2e',
  outputDir: './e2e/.artifacts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 180_000,
  expect: { timeout: 30_000 },
  reporter: [['list'], ['html', { outputFolder: 'e2e/.report', open: 'never' }]],
  use: {
    baseURL: HOST,
    locale: 'ja-JP',
    viewport: { width: 1440, height: 900 },
    video: 'on',
    trace: 'retain-on-failure',
    actionTimeout: 30_000,
    navigationTimeout: 60_000,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: 'pnpm dev',
    env: { PORT: String(PORT) },
    url: HOST,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    stdout: 'pipe',
    stderr: 'pipe',
  },
})
