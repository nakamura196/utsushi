// Stage 2 spike: do OCR (onnx/wasm) and Annotorious/OpenSeadragon work under Vite?
// Run: pnpm exec vite -c spike/vite.config.ts  (dev)  /  ... build + preview
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'

const editorRoot = path.resolve(__dirname, '..')

// Vite equivalent of the webpack IgnorePlugin: the NDL package has an optional
// `new Worker(new URL("./ocr.worker.ts", import.meta.url))` branch for a file it
// does not ship. Vite (and its dep optimizer) would try to resolve and bundle it.
// Replace the URL with a dummy string so the branch stays inert.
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

export default defineConfig({
  root: __dirname,
  publicDir: path.join(editorRoot, 'public'),
  plugins: [react(), ignoreNdlWorker()],
  resolve: {
    alias: [
      // Same as webpack `externals: { 'onnxruntime-web': 'ort' }`: use the global
      // `window.ort` loaded from the CDN by ensureOrt().
      { find: /^onnxruntime-web$/, replacement: path.join(__dirname, 'src/ort-global.ts') },
      { find: /^@\//, replacement: editorRoot + '/' },
    ],
  },
  define: {
    'process.env.NEXT_PUBLIC_OCR_MODEL_BASE': JSON.stringify(
      process.env.NEXT_PUBLIC_OCR_MODEL_BASE ||
        'https://huggingface.co/nakamura196/ndl-koten-ocr-web-models/resolve/main/',
    ),
  },
  optimizeDeps: {
    // Pre-bundling runs esbuild before our transform; keep the NDL package out of it
    // so the plugin above sees it (and the alias to the global applies).
    exclude: ['@nakamura196/ndl-koten-ocr-web'],
  },
  build: { outDir: path.join(__dirname, 'dist'), emptyOutDir: true },
  server: { port: 5199, strictPort: true },
})
