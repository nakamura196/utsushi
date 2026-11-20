// Vite SPA build (Stage 2 of docs/plans/vite-spa.md). Settings come from the spike
// (docs/notes/vite-spa.md, "Stage 2 spike").
//   pnpm dev       → vite on :3000, /api/* forwarded to the API Worker (`pnpm dev:api`, :8787)
//   pnpm build     → dist/
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.dirname(fileURLToPath(import.meta.url))

// Vite equivalent of the webpack IgnorePlugin: the NDL package has an optional
// `new Worker(new URL("./ocr.worker.ts", import.meta.url))` branch for a file it
// does not ship. Rolldown would try to resolve and bundle it, so replace the URL
// with a dummy string and the branch stays inert.
function ignoreNdlWorker(): Plugin {
  return {
    name: 'ignore-ndl-ocr-worker',
    enforce: 'pre',
    transform(code, id) {
      if (!id.includes('ndl-koten-ocr-web')) return
      if (!code.includes('./ocr.worker.ts')) return
      return code.replace(/new URL\("\.\/ocr\.worker\.ts",import\.meta\.url\)/g, '"about:blank"')
    },
  }
}

const api = process.env.API_WORKER_URL || 'http://localhost:8787'
const port = Number(process.env.PORT ?? 3000)

export default defineConfig({
  root,
  plugins: [react(), ignoreNdlWorker()],
  resolve: {
    alias: [
      // Same as webpack `externals: { 'onnxruntime-web': 'ort' }`: use the global
      // `window.ort` loaded from the CDN by ensureOrt().
      { find: /^onnxruntime-web$/, replacement: path.join(root, 'src/shims/onnxruntime-web.ts') },
      { find: /^@\//, replacement: root + '/' },
      // Node builtins used by xml2js (lib/tei-parser.ts). Next.js polyfilled these;
      // Vite does not. `events` is the browserify package Next used.
      { find: /^events$/, replacement: path.join(root, 'node_modules/events/events.js') },
      { find: /^timers$/, replacement: path.join(root, 'src/shims/timers.ts') },
      { find: /^stream$/, replacement: path.join(root, 'src/shims/stream.ts') },
    ],
  },
  define: {
    // Unset → '' → the engine falls back to '/models/' (copied by copy-ocr-models).
    // Production builds set the Hugging Face URL.
    'process.env.NEXT_PUBLIC_OCR_MODEL_BASE': JSON.stringify(process.env.NEXT_PUBLIC_OCR_MODEL_BASE ?? ''),
  },
  optimizeDeps: {
    // Pre-bundling runs before our transform; keep the NDL package out of it so
    // the plugin above sees it (and the alias to the global applies).
    exclude: ['@nakamura196/ndl-koten-ocr-web'],
  },
  build: { outDir: path.join(root, 'dist'), emptyOutDir: true },
  server: {
    port,
    strictPort: true,
    // Playwright writes traces (with .html files) under e2e/; watching them makes
    // Vite reload the page in the middle of a test, aborting in-flight requests.
    watch: { ignored: ['**/e2e/.artifacts/**', '**/e2e/.report/**', '**/coverage/**', '**/dist/**'] },
    proxy: {
      '/api/auth': api,
      '/api/gh': api,
      '/api/iiif-proxy': api,
      '/api/iiif-manifest': api,
    },
  },
  preview: { port, strictPort: true },
})
