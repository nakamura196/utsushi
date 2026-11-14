const createNextIntlPlugin = require('next-intl/plugin')
const webpack = require('webpack')

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts')

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Login, GitHub and the image proxy are served by the API Worker
  // (worker/src). In production its routes sit in front of this app; in
  // development `pnpm dev:api` runs it on :8787 and these rewrites forward to it.
  async rewrites() {
    if (process.env.NODE_ENV !== 'development') return { beforeFiles: [] }
    const api = process.env.API_WORKER_URL || 'http://localhost:8787'
    return {
      beforeFiles: [
        { source: '/api/auth/:path*', destination: `${api}/api/auth/:path*` },
        { source: '/api/gh/:path*', destination: `${api}/api/gh/:path*` },
        { source: '/api/iiif-proxy', destination: `${api}/api/iiif-proxy` },
      ],
    }
  },
  transpilePackages: [
    '@tei-iiif-editor/shared-types',
    '@tei-iiif-editor/storage-core',
    '@nakamura196/react-ui',
  ],
  images: {
    domains: ['*'],
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**',
      },
      {
        protocol: 'http',
        hostname: '**',
      },
    ],
  },
  // Client-side OCR (@nakamura196/ndl-koten-ocr-web) runs ONNX models in the
  // browser via WebAssembly. The ONNX runtime is loaded as the global
  // `window.ort` from a CDN on demand (see lib/ocr/engines/ndl-koten.ts), so we
  // externalise `onnxruntime-web` rather than bundling it.
  webpack: (config, { isServer }) => {
    config.experiments = {
      ...config.experiments,
      asyncWebAssembly: true,
      layers: true,
    }

    config.module.rules.push({ test: /\.wasm$/, type: 'asset/resource' })
    config.module.rules.push({ test: /\.onnx$/, type: 'asset/resource' })

    // The NDL package ships an optional web-worker entry we don't use.
    config.plugins.push(
      new webpack.IgnorePlugin({
        resourceRegExp: /\.\/ocr\.worker\.ts$/,
        // [\\/] so the path also matches on Windows (backslash separators).
        contextRegExp: /@nakamura196[\\/]ndl-koten-ocr-web/,
      }),
    )

    if (!isServer) {
      config.externals = {
        ...config.externals,
        'onnxruntime-web': 'ort',
      }
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
        path: false,
        crypto: false,
      }
      config.resolve.alias = {
        ...config.resolve.alias,
        'onnxruntime-node': false,
      }
    }

    return config
  },
}

module.exports = withNextIntl(nextConfig)