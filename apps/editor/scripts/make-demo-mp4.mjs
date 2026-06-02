#!/usr/bin/env node
// Convert the latest Playwright recording (e2e/.artifacts/**/video.webm) into a
// shareable MP4, mirroring the ffmpeg step in /Users/nakamura/git/blog. Run via
// `pnpm demo:video` (which records first).

import { execSync } from 'node:child_process'
import { readdirSync, statSync, mkdirSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(fileURLToPath(import.meta.url)) // apps/editor/scripts
const editor = join(root, '..')
const artifacts = join(editor, 'e2e', '.artifacts')
const outDir = join(editor, 'e2e', 'demo')
const out = join(outDir, 'ocr-demo.mp4')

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
