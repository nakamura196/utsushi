# Pre-save Schematron check (prototype)

The editor checks a document against these schemas before it saves it
(`lib/validation/schematron.ts`, called from `handleSave` in
`app/[locale]/editor/page.tsx`). If a rule fails, the save stops and the
problems are listed; the user can go back or save anyway. If the checker
cannot run, the save goes ahead with a warning.

- `lb-taxonomy.sch` — `lb/@type` × `@subtype` must be a pair listed in the
  file's own `taxonomy[@xml:id='lb-types']`, and `lb/@corresp` must point to a
  `zone`. Copied from `digital-archive-papers`
  (`papers/tei-save-validation/schematron/`), where the rules and their tests
  live.

## How it runs

SaxonJS 2.7 (`public/vendor/saxon-js/SaxonJS2.rt.js`, loaded on the first
save) runs a compiled form of the schema, `public/schematron/<name>.sef.json`.
After changing a `.sch` file, rebuild the SEF:

    node scripts/build-schematron.mjs <path-to-schxslt2/transpile.xsl>

This uses SchXslt2 to turn the schema into XSLT and `xslt3` 2.7.0 (via `npx`)
to compile it. Both run on Node.

SaxonJS is not open source. Its license permits redistribution in binary form
as part of an application, with the copyright notice
(`public/vendor/saxon-js/LICENSE.txt`). Downloaded from
`https://downloads.saxonica.com/SaxonJS/2/SaxonJS-2.7.zip` on 2026-11-13
(zip SHA-256 `13cbd2e6eb0a80dcf64067e88cb5eab54a52c3a29e01fe0b156346895585845d`).
