// Unit tests (Stage 2 of docs/plans/vite-spa.md: Jest → Vitest).
//   app    — components and lib in jsdom, with the stubs in vitest.setup.ts
//   worker — the API Worker and the browser save code in Node, no stubs
// The module stubs below replace the old Jest moduleNameMapper.
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.dirname(fileURLToPath(import.meta.url))
const mock = (p: string) => path.join(root, '__mocks__', p)

// The Node builtins xml2js needs (vite.config.mts aliases them for the browser)
// resolve natively here, since Vitest runs in Node.
const appAliases = [
  { find: /^next\/server$/, replacement: mock('next/server.js') },
  { find: /^use-intl$/, replacement: mock('use-intl.js') },
  { find: /^@nakamura196\/ndl-koten-ocr-web$/, replacement: mock('@nakamura196/ndl-koten-ocr-web.js') },
  { find: /^tesseract\.js$/, replacement: mock('tesseract.js.js') },
  { find: /^@nakamura196\/react-ui$/, replacement: mock('@nakamura196/react-ui.js') },
  { find: /^@\//, replacement: root + '/' },
]

export default defineConfig({
  plugins: [react()],
  test: {
    projects: [
      {
        extends: true,
        resolve: { alias: appAliases },
        test: {
          name: 'app',
          environment: 'jsdom',
          globals: true,
          setupFiles: ['./vitest.setup.js'],
          include: ['**/__tests__/**/*.test.{ts,tsx}', 'lib/**/*.test.{ts,tsx}', 'components/**/*.test.{ts,tsx}'],
          exclude: ['**/node_modules/**', 'e2e/**', 'worker/**', 'spike/**'],
        },
      },
      {
        extends: true,
        resolve: { alias: [{ find: /^@\//, replacement: root + '/' }] },
        test: {
          name: 'worker',
          environment: 'node',
          globals: true,
          // The real-GitHub smoke test (pnpm smoke:api) only when asked for.
          include: ['worker/test/**/*.test.ts', ...(process.env.SMOKE ? ['worker/test/**/*.smoke.ts'] : [])],
        },
      },
    ],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}', 'lib/**/*.{ts,tsx}', 'components/**/*.{ts,tsx}'],
    },
  },
})
