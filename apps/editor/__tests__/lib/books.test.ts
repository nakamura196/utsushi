import {
  buildPageTei,
  countProgress,
  iiifImageUrl,
  isValidName,
  namesForCanvases,
  pageFromCanvas,
  parseBook,
  parseManifest,
  serializeBook,
  slugify,
  summarizePageTei,
  summaryStatus,
  thumbnailFromImageUrl,
  pageDisplay,
  BookFormatError,
  type ManifestCanvas,
} from '@/lib/books'

describe('book.json', () => {
  it('round-trips and keeps keys it does not know', () => {
    const text = JSON.stringify({
      title: 'P 7075 (1)',
      manifest: 'https://m',
      dimensions: { width: 165, height: 220, unit: 'mm' },
      note: { a: 1 },
      pages: ['f001r', 'f001v'],
    })
    const { meta, extra } = parseBook(text)
    expect(meta).toEqual({
      title: 'P 7075 (1)',
      manifest: 'https://m',
      dimensions: { width: 165, height: 220, unit: 'mm' },
      pages: ['f001r', 'f001v'],
    })
    expect(extra).toEqual({ note: { a: 1 } })
    const again = parseBook(serializeBook({ ...meta, pages: [...meta.pages, 'f002r'] }, extra))
    expect(again.meta.pages).toEqual(['f001r', 'f001v', 'f002r'])
    expect(again.meta.dimensions).toEqual({ width: 165, height: 220, unit: 'mm' })
    expect(again.extra).toEqual({ note: { a: 1 } })
  })

  it('writes pages last so diffs of book.json stay at the end', () => {
    const out = serializeBook({ title: 'T', shelfmark: 'S', pages: ['a'] }, { x: 1 })
    expect(Object.keys(JSON.parse(out))).toEqual(['title', 'shelfmark', 'x', 'pages'])
  })

  it.each([
    ['not json', '{'],
    ['no title', '{"pages":[]}'],
    ['bad page name', '{"title":"T","pages":["../x"]}'],
    ['pages not a list', '{"title":"T","pages":"a"}'],
    ['holder not a string', '{"title":"T","holder":3}'],
  ])('rejects %s', (_, text) => expect(() => parseBook(text)).toThrow(BookFormatError))

  it('treats a missing page list as empty', () => {
    expect(parseBook('{"title":"T"}').meta.pages).toEqual([])
  })
})

describe('names', () => {
  it.each([
    ['Ms. fr. 225', 'ms-fr-225'],
    ['f. 1r', 'f-1r'],
    ['Fol. 154 recto', 'fol-154-recto'],
    ['Genève — Bibliothèque', 'geneve-bibliotheque'],
    ['  NP  ', 'np'],
    ['ms_fr_00225_f001v', 'ms_fr_00225_f001v'],
    ['日本', ''],
  ])('slugify(%j) = %j', (input, out) => expect(slugify(input)).toBe(out))

  it.each(['f001r', 'ms_fr_225', 'a.b-c', '1'])('accepts %s', (n) => expect(isValidName(n)).toBe(true))
  it.each(['', 'F001r', '-a', 'a/b', 'a..b', 'a b', 'x'.repeat(81)])('refuses %j', (n) => expect(isValidName(n)).toBe(false))
})

const v2 = {
  '@context': 'http://iiif.io/api/presentation/2/context.json',
  '@id': 'https://gallica.bnf.fr/iiif/ark:/12148/btv1b8447158w/manifest.json',
  label: 'P 7075 (1)',
  sequences: [
    {
      canvases: [
        {
          '@id': 'https://gallica.bnf.fr/iiif/ark:/12148/btv1b8447158w/canvas/f1',
          label: 'NP',
          width: 4000,
          height: 3000,
          images: [
            {
              resource: {
                '@id': 'https://gallica.bnf.fr/iiif/ark:/12148/btv1b8447158w/f1/full/full/0/native.jpg',
                width: 4000,
                height: 3000,
                service: { '@id': 'https://gallica.bnf.fr/iiif/ark:/12148/btv1b8447158w/f1', profile: 'http://iiif.io/api/image/2/level1.json' },
              },
            },
          ],
        },
        { '@id': 'https://x/canvas/empty', label: 'no image', images: [] },
      ],
    },
  ],
}

const v3 = {
  '@context': 'http://iiif.io/api/presentation/3/context.json',
  id: 'https://example.org/manifest',
  type: 'Manifest',
  label: { fr: ['Ms. fr. 225'] },
  items: [
    {
      id: 'https://example.org/canvas/1',
      type: 'Canvas',
      label: { none: ['f. 1r'] },
      width: 3000,
      height: 4000,
      items: [
        {
          type: 'AnnotationPage',
          items: [
            {
              type: 'Annotation',
              body: {
                id: 'https://example.org/iiif/img1/full/max/0/default.jpg',
                type: 'Image',
                width: 3000,
                height: 4000,
                service: [{ id: 'https://example.org/iiif/img1', type: 'ImageService3' }],
              },
            },
          ],
        },
      ],
    },
  ],
}

describe('parseManifest', () => {
  it('reads Presentation 2 and leaves out canvases without an image', () => {
    const m = parseManifest(v2)
    expect(m.label).toBe('P 7075 (1)')
    expect(m.canvases).toHaveLength(1)
    expect(m.canvases[0]).toMatchObject({
      id: 'https://gallica.bnf.fr/iiif/ark:/12148/btv1b8447158w/canvas/f1',
      label: 'NP',
      width: 4000,
      height: 3000,
      service: { id: 'https://gallica.bnf.fr/iiif/ark:/12148/btv1b8447158w/f1', version: 2 },
    })
  })

  it('reads Presentation 3', () => {
    const m = parseManifest(v3)
    expect(m.label).toBe('Ms. fr. 225')
    expect(m.canvases[0]).toMatchObject({ label: 'f. 1r', width: 3000, height: 4000, service: { id: 'https://example.org/iiif/img1', version: 3 } })
  })

  it('rejects something that is not an object', () => {
    expect(() => parseManifest([])).toThrow(BookFormatError)
  })
})

describe('pages from canvases', () => {
  const canvas = parseManifest(v2).canvases[0]

  it('uses the whole image as the manifest gives it, through the image service', () => {
    const page = pageFromCanvas(canvas, 'whole', 'np', 'https://m')
    expect(page).toMatchObject({
      graphic: 'https://gallica.bnf.fr/iiif/ark:/12148/btv1b8447158w/f1/full/full/0/default.jpg',
      width: 4000,
      height: 3000,
      canvas: canvas.id,
      manifest: 'https://m',
    })
  })

  it('cuts spreads into halves with region URLs; the halves add up to the width', () => {
    const odd: ManifestCanvas = { ...canvas, width: 6873 }
    const l = pageFromCanvas(odd, 'left', 'a')
    const r = pageFromCanvas(odd, 'right', 'b')
    expect(l.graphic).toMatch(/\/0,0,3436,3000\/full\/0\/default\.jpg$/)
    expect(r.graphic).toMatch(/\/3436,0,3437,3000\/full\/0\/default\.jpg$/)
    expect(l.width + r.width).toBe(6873)
    expect(l.label).toBe('NP (left)')
  })

  it('uses "max" for Image API 3', () => {
    expect(iiifImageUrl({ id: 'https://s/i', version: 3 }, null)).toBe('https://s/i/full/max/0/default.jpg')
  })

  it('cannot cut an image without a service, or use one without a size', () => {
    expect(() => pageFromCanvas({ ...canvas, service: undefined }, 'left', 'a')).toThrow(BookFormatError)
    expect(() => pageFromCanvas({ ...canvas, width: 0 }, 'whole', 'a')).toThrow(BookFormatError)
  })

  it('names pages after the labels, avoiding names already in the book', () => {
    const c = (label: string): ManifestCanvas => ({ ...canvas, label })
    const names = namesForCanvases(
      [
        { canvas: c('f. 1r'), index: 0, part: 'whole' },
        { canvas: c('f. 1r'), index: 1, part: 'whole' },
        { canvas: c(''), index: 41, part: 'left' },
        { canvas: c(''), index: 41, part: 'right' },
        { canvas: c('NP'), index: 3, part: 'whole' },
      ],
      ['np'],
    )
    // An empty label falls back to the image file name (here the Gallica service id "f1").
    expect(names).toEqual(['f-1r', 'f-1r-2', 'f1-l', 'f1-r', 'np-2'])
  })

  it('uses the image file name when the label is only a counter (BGE)', () => {
    const bge: ManifestCanvas = {
      ...canvas,
      label: 'Image 1 sur 86',
      service: { id: 'https://archives.bge-geneve.ch/iiif/rousseau_jeanjacquesead/ms_fr_225/ms_fr_00225_0001_plat_superieur.jpg', version: 2 },
    }
    const noName: ManifestCanvas = { ...canvas, label: 'Page 3 of 9', service: undefined, imageUrl: 'https://x/' }
    expect(namesForCanvases([{ canvas: bge, index: 0, part: 'whole' }, { canvas: noName, index: 2, part: 'whole' }], [])).toEqual([
      'ms_fr_00225_0001_plat_superieur',
      'p0003',
    ])
  })
})

describe('thumbnailFromImageUrl', () => {
  it.each([
    ['https://s/iiif/x/full/full/0/default.jpg', 'https://s/iiif/x/full/!200,200/0/default.jpg'],
    ['https://s/iiif/x/0,0,3436,4000/max/0/default.jpg', 'https://s/iiif/x/0,0,3436,4000/!200,200/0/default.jpg'],
    ['https://site/images/MsCH_96r.jpg', 'https://site/images/MsCH_96r.jpg'],
    ['images/f1.jpg', 'images/f1.jpg'],
  ])('%s', (input, out) => expect(thumbnailFromImageUrl(input)).toBe(out))
  it('takes a size', () =>
    expect(thumbnailFromImageUrl('https://s/iiif/x/full/full/0/default.jpg', 400)).toBe('https://s/iiif/x/full/!400,400/0/default.jpg'))
})

describe('pageDisplay', () => {
  it('drops the book title and splits off the half', () => {
    expect(pageDisplay('Ms. fr. 225, Image 12 sur 86 (left)', 'Ms. fr. 225', 'x-l')).toEqual({ label: 'Image 12 sur 86', side: 'left' })
    expect(pageDisplay('Ms. fr. 225, f. 1r', 'Ms. fr. 225', 'f-1r')).toEqual({ label: 'f. 1r', side: undefined })
  })
  it('keeps a title written by someone else, and falls back to the file name', () => {
    expect(pageDisplay('Another title', 'Ms. fr. 225', 'p1')).toEqual({ label: 'Another title', side: undefined })
    expect(pageDisplay(undefined, 'Ms. fr. 225', 'p1')).toEqual({ label: 'p1', side: undefined })
  })
})

describe('page TEI', () => {
  const xml = buildPageTei(
    { name: 'ms-fr-225', title: 'Ms. fr. 225 & co' },
    { name: 'f-1r', label: 'f. 1r', graphic: 'https://s/i/full/full/0/default.jpg?a=1&b=2', width: 3000, height: 4000, canvas: 'https://c/1', manifest: 'https://m' },
    new Date('2026-11-18T12:00:00.123Z'),
  )

  it('is well-formed, carries the profile marker, and escapes', () => {
    const doc = new DOMParser().parseFromString(xml, 'application/xml')
    expect(doc.getElementsByTagName('parsererror')).toHaveLength(0)
    expect(xml).toContain('<application ident="ge-editor-tei-profile" version="1">')
    expect(xml).toContain('<title>Ms. fr. 225 &amp; co, f. 1r</title>')
    expect(xml).toContain('<idno type="ge-editor">ms-fr-225/f-1r</idno>')
    expect(xml).toContain('<change type="created" when="2026-11-18T12:00:00Z"/>')
    expect(xml).toContain('<facsimile sameAs="https://m">')
    expect(xml).toContain('<surface ulx="0" uly="0" lrx="3000" lry="4000" sameAs="https://c/1">')
    expect(xml).toContain('url="https://s/i/full/full/0/default.jpg?a=1&amp;b=2"')
    // listChange may not be empty, so there is no profileDesc until a layer exists.
    expect(xml).not.toContain('profileDesc')
  })

  it('reads back image, canvas and title', () => {
    expect(summarizePageTei(xml)).toEqual({
      graphic: 'https://s/i/full/full/0/default.jpg?a=1&b=2',
      canvas: 'https://c/1',
      title: 'Ms. fr. 225 & co, f. 1r',
      wordCount: 0,
      signCount: 0,
      lineCount: 0,
      layerCount: 0,
    })
  })

  it('leaves out sameAs when there is no manifest', () => {
    const plain = buildPageTei({ name: 'b', title: 'B' }, { name: 'p', label: '', graphic: 'images/p.jpg', width: 1, height: 2 })
    expect(plain).toContain('<facsimile>')
    expect(plain).not.toContain('sameAs')
    expect(summarizePageTei(plain)).toEqual({
      graphic: 'images/p.jpg',
      canvas: undefined,
      title: 'B, p',
      wordCount: 0,
      signCount: 0,
      lineCount: 0,
      layerCount: 0,
    })
  })

  it('extracts status, word/sign/line/layer counts and tallies progress', () => {
    const rich = `<?xml version="1.0" encoding="UTF-8"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">
  <teiHeader>
    <fileDesc><titleStmt><title>f. 1r</title></titleStmt></fileDesc>
    <revisionDesc status="done"><change type="modified" when="2026-12-01T00:00:00Z"/></revisionDesc>
  </teiHeader>
  <facsimile>
    <surface ulx="0" uly="0" lrx="100" lry="100">
      <graphic url="images/f1.jpg"/>
      <zone type="layer" xml:id="L_1" n="base">
        <zone type="sign" xml:id="z_1" ulx="0" uly="0" lrx="10" lry="10"><seg>word</seg></zone>
        <zone type="sign" xml:id="z_2" ulx="10" uly="0" lrx="20" lry="10"><seg type="label">line_strike</seg></zone>
      </zone>
      <zone type="layer" subtype="unlisted" xml:id="L_u" n="old">
        <zone type="sign" xml:id="z_u" ulx="0" uly="0" lrx="5" lry="5"><seg>ignored</seg></zone>
      </zone>
      <zone type="lines">
        <zone type="line" xml:id="ln_1" n="1">
          <path type="baseline" points="0,10 100,10"/>
          <zone type="word" corresp="#z_1"/>
        </zone>
      </zone>
    </surface>
  </facsimile>
</TEI>`
    const s = summarizePageTei(rich)
    expect(s).toEqual({
      graphic: 'images/f1.jpg',
      canvas: undefined,
      title: 'f. 1r',
      status: 'done',
      lastSave: { at: '2026-12-01T00:00:00Z' },
      wordCount: 1,
      signCount: 2,
      lineCount: 1,
      layerCount: 1,
    })
    expect(summaryStatus(s)).toBe('done')
    expect(summaryStatus({ signCount: 5 })).toBe('in-progress')
    expect(summaryStatus({ signCount: 0 })).toBe('todo')
    expect(summaryStatus({ status: 'todo', signCount: 5 })).toBe('todo')
    expect(countProgress(['done', 'in-progress', 'todo', 'done'])).toEqual({
      total: 4,
      byId: { todo: 1, 'in-progress': 1, done: 2 },
      unset: 0,
      unknown: 0,
      finished: 2,
      percent: 50,
    })
    expect(countProgress([])).toEqual({ total: 0, byId: { todo: 0, 'in-progress': 0, done: 0 }, unset: 0, unknown: 0, finished: 0, percent: 0 })
  })

  it('returns nothing for broken XML', () => {
    expect(summarizePageTei('<TEI')).toEqual({})
  })
})
