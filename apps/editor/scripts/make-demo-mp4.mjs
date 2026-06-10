#!/usr/bin/env node
// Convert the latest Playwright recording (e2e/.artifacts/**/video.webm) into a
// shareable MP4 (and optionally a GIF for embedding in CHANGELOG.md — GitHub
// does not inline-play repo-hosted MP4s, but renders GIFs), mirroring the
// ffmpeg step in /Users/nakamura/git/blog. Run via `pnpm demo:video`
// (which records first), or directly:
//
//   node scripts/make-demo-mp4.mjs [name] [--gif]
//
//   name   output base name (default "ocr-demo") → e2e/demo/<name>.mp4
//   --gif  also write public/changelog/<name>.gif (committed, unlike the
//          gitignored MP4s) — embeddable from CHANGELOG.md by repo path and
//          served by the app at /changelog/<name>.gif for the news page

import { execSync } from 'node:child_process'
import { readdirSync, statSync, mkdirSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(fileURLToPath(import.meta.url)) // apps/editor/scripts
const editor = join(root, '..')
const artifacts = join(editor, 'e2e', '.artifacts')
const outDir = join(editor, 'e2e', 'demo')

const args = process.argv.slice(2)
const wantGif = args.includes('--gif')
const name = args.find((a) => !a.startsWith('--')) ?? 'ocr-demo'
const out = join(outDir, `${name}.mp4`)

function findWebms(dir) {
  const found = []
  if (!existsSync(dir)) return found
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name)
    if (entry.isDirectory()) found.push(...findWebms(p))
    else if (entry.name.endsWith('.webm')) found.push(p)
  }
  return found
}

const webms = findWebms(artifacts)
if (webms.length === 0) {
  console.error(`No .webm recordings found under ${artifacts}. Run \`pnpm e2e\` first.`)
  process.exit(1)
}
const newest = webms.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0]

mkdirSync(outDir, { recursive: true })
console.log(`Converting ${newest}\n        -> ${out}`)
execSync(
  `ffmpeg -y -i "${newest}" -vf "scale=1440:-2:flags=lanczos,fps=30" ` +
    `-c:v libx264 -preset medium -crf 22 -pix_fmt yuv420p -movflags +faststart "${out}"`,
  { stdio: 'inherit' },
)
console.log(`\nDemo video written to ${out}`)

if (wantGif) {
  // Two-pass palettegen keeps the GIF small and clean enough for a changelog.
  const gifDir = join(editor, 'public', 'changelog')
  mkdirSync(gifDir, { recursive: true })
  const gif = join(gifDir, `${name}.gif`)
  console.log(`Converting ${newest}\n        -> ${gif}`)
  execSync(
    `ffmpeg -y -i "${newest}" -filter_complex ` +
      `"[0:v]scale=900:-2:flags=lanczos,fps=8,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer:bayer_scale=4" ` +
      `"${gif}"`,
    { stdio: 'inherit' },
  )
  console.log(`\nChangelog GIF written to ${gif}`)
}
