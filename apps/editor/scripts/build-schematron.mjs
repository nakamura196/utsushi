// Compile schematron/*.sch to SEF files that SaxonJS runs in the browser.
//
//   node scripts/build-schematron.mjs <path-to-schxslt2/transpile.xsl>
//
// Step 1: SchXslt2 turns the Schematron schema into an XSLT 3 stylesheet.
// Step 2: xslt3 (the SaxonJS compiler) exports that stylesheet as SEF.
// Both steps run on Node (xslt3 2.7.0 via npx); Java is not needed.
// Output: public/schematron/<name>.sef.json (committed, so a normal build does
// not need this script).
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, basename } from 'node:path'
import { fileURLToPath } from 'node:url'

const transpile = process.argv[2] || process.env.SCHXSLT2_TRANSPILE
if (!transpile) {
  console.error('usage: node scripts/build-schematron.mjs <schxslt2/transpile.xsl>')
  process.exit(1)
}
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const tmp = mkdtempSync(join(tmpdir(), 'sch-'))
const xslt3 = (...args) => execFileSync('npx', ['--yes', 'xslt3@2.7.0', ...args], { stdio: 'inherit' })
try {
  for (const f of readdirSync(join(root, 'schematron')).filter(f => f.endsWith('.sch'))) {
    const name = basename(f, '.sch')
    const xsl = join(tmp, name + '.xsl')
    xslt3(`-xsl:${transpile}`, `-s:${join(root, 'schematron', f)}`, `-o:${xsl}`)
    xslt3(`-xsl:${xsl}`, `-export:${join(root, 'public', 'schematron', name + '.sef.json')}`, '-nogo', '-relocate:on')
    console.log(`compiled ${f} -> public/schematron/${name}.sef.json`)
  }
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
