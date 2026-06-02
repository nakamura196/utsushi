import { useTranslations } from 'next-intl'
import { SimpleHeader } from '@/components/layout/SimpleHeader'
import { Footer } from '@/components/layout/Footer'

export default function DocumentationPage() {
  const t = useTranslations('Documentation')

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 flex flex-col">
      <SimpleHeader />
      
      <main className="flex-1 container mx-auto px-4 py-8 max-w-4xl">
        <h1 className="text-3xl font-bold mb-8 text-gray-900 dark:text-white">
          {t('title')}
        </h1>

        {/* Introduction */}
        <section className="mb-12">
          <h2 className="text-2xl font-semibold mb-4 text-gray-800 dark:text-gray-200">
            {t('introduction.title')}
          </h2>
          <p className="text-gray-700 dark:text-gray-300 leading-relaxed">
            {t('introduction.description')}
          </p>
        </section>

        {/* TEI Structure */}
        <section className="mb-12">
          <h2 className="text-2xl font-semibold mb-4 text-gray-800 dark:text-gray-200">
            {t('structure.title')}
          </h2>
          
          <div className="bg-blue-50 dark:bg-blue-900/20 border-l-4 border-blue-500 p-4 mb-6 rounded">
            <p className="text-blue-800 dark:text-blue-200 font-medium">
              {t('structure.order')}
            </p>
          </div>
          
          <div className="bg-white dark:bg-gray-800 rounded-lg shadow-md p-6 mb-6">
            <h3 className="text-xl font-medium mb-3 text-gray-800 dark:text-gray-200">
              1. XML Declaration & Schema References
            </h3>
            <p className="text-gray-700 dark:text-gray-300 mb-4">
              {t('structure.xml.description')}
            </p>
            <pre className="bg-gray-100 dark:bg-gray-900 p-4 rounded overflow-x-auto">
              <code className="text-sm">{`<?xml version="1.0" encoding="UTF-8"?>
<?xml-model href="http://www.tei-c.org/release/xml/tei/custom/schema/relaxng/tei_all.rng" 
            type="application/xml" schematypens="http://relaxng.org/ns/structure/1.0"?>
<?xml-model href="http://www.tei-c.org/release/xml/tei/custom/schema/relaxng/tei_all.rng" 
            type="application/xml" schematypens="http://purl.oclc.org/dsdl/schematron"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">`}</code>
            </pre>
          </div>

          <div className="bg-white dark:bg-gray-800 rounded-lg shadow-md p-6 mb-6">
            <h3 className="text-xl font-medium mb-3 text-gray-800 dark:text-gray-200">
              2. TEI Header
            </h3>
            <p className="text-gray-700 dark:text-gray-300 mb-4">
              {t('structure.header.description')}
            </p>
            <pre className="bg-gray-100 dark:bg-gray-900 p-4 rounded overflow-x-auto">
              <code className="text-sm">{`<teiHeader>
  <fileDesc>
    <titleStmt>
      <title>Title</title>
      <respStmt>
        <resp>Automated Transcription</resp>
        <name ref="https://github.com/ndl-lab/ndlkotenocr-lite">
          NDL古典籍OCR-Liteアプリケーション
        </name>
      </respStmt>
      <respStmt>
        <resp>Conversion to TEI encoding</resp>
        <name>Editor Name</name>
      </respStmt>
    </titleStmt>
    <publicationStmt>
      <p>Publication Information</p>
    </publicationStmt>
    <sourceDesc>
      <p>Information about the source</p>
    </sourceDesc>
  </fileDesc>
</teiHeader>`}</code>
            </pre>
          </div>

          <div className="bg-white dark:bg-gray-800 rounded-lg shadow-md p-6 mb-6">
            <h3 className="text-xl font-medium mb-3 text-gray-800 dark:text-gray-200">
              3. Text Body
            </h3>
            <p className="text-gray-700 dark:text-gray-300 mb-4">
              {t('structure.text.description')}
            </p>
            <pre className="bg-gray-100 dark:bg-gray-900 p-4 rounded overflow-x-auto">
              <code className="text-sm">{`<text>
  <body>
    <p>
      <pb n="1"/>
      <lb corresp="#L0000_001" n="1" type="line"/>First line of text
      <lb corresp="" n="2" type="line"/>
      <lb corresp="#L0000_002" n="3" type="line"/>Third line with text
      <lb corresp="#L0000_003" n="4" type="annotation"/>Annotation text
    </p>
  </body>
</text>`}</code>
            </pre>
            <div className="mt-4 p-4 bg-yellow-50 dark:bg-yellow-900/20 rounded">
              <p className="text-yellow-800 dark:text-yellow-200 text-sm">
                <strong>{t('structure.text.note')}</strong> {t('structure.text.noteText')}
              </p>
            </div>
          </div>

          <div className="bg-white dark:bg-gray-800 rounded-lg shadow-md p-6 mb-6">
            <h3 className="text-xl font-medium mb-3 text-gray-800 dark:text-gray-200">
              4. Facsimile Section
            </h3>
            <p className="text-gray-700 dark:text-gray-300 mb-4">
              {t('structure.facsimile.description')}
            </p>
            <pre className="bg-gray-100 dark:bg-gray-900 p-4 rounded overflow-x-auto">
              <code className="text-sm">{`<facsimile>
  <surface lrx="0" lry="0" ulx="0" uly="0" xml:id="page-0" n="1">
    <graphic url="https://dl.ndl.go.jp/api/iiif/2585164/R0000005/full/full/0/default.jpg" 
             width="8292px" height="4794px"/>
    <zone xml:id="L0000_001" ulx="4351" uly="889" lrx="4607" lry="3267"/>
    <zone xml:id="L0000_002" ulx="4148" uly="905" lrx="4408" lry="3241"/>
    <zone xml:id="L0000_003" ulx="3866" uly="914" lrx="4145" lry="3242"/>
  </surface>
</facsimile>`}</code>
            </pre>
            <div className="mt-4 p-4 bg-yellow-50 dark:bg-yellow-900/20 rounded">
              <p className="text-yellow-800 dark:text-yellow-200 text-sm">
                <strong>{t('structure.facsimile.note')}</strong> {t('structure.facsimile.noteText')}
              </p>
            </div>
          </div>
        </section>

        {/* Key Elements */}
        <section className="mb-12">
          <h2 className="text-2xl font-semibold mb-4 text-gray-800 dark:text-gray-200">
            {t('elements.title')}
          </h2>
          
          <div className="space-y-4">
            <div className="bg-white dark:bg-gray-800 rounded-lg shadow-md p-6">
              <h3 className="text-lg font-medium mb-2 text-gray-800 dark:text-gray-200">
                &lt;zone&gt; {t('elements.zone.title')}
              </h3>
              <p className="text-gray-700 dark:text-gray-300 mb-3">
                {t('elements.zone.description')}
              </p>
              <ul className="list-disc list-inside text-gray-700 dark:text-gray-300 space-y-1">
                <li><code className="bg-gray-100 dark:bg-gray-700 px-1 rounded">xml:id</code> - {t('elements.zone.id')}</li>
                <li><code className="bg-gray-100 dark:bg-gray-700 px-1 rounded">ulx, uly</code> - {t('elements.zone.upperLeft')}</li>
                <li><code className="bg-gray-100 dark:bg-gray-700 px-1 rounded">lrx, lry</code> - {t('elements.zone.lowerRight')}</li>
                <li><code className="bg-gray-100 dark:bg-gray-700 px-1 rounded">type</code> - {t('elements.zone.type')}</li>
                <li><code className="bg-gray-100 dark:bg-gray-700 px-1 rounded">subtype</code> - {t('elements.zone.subtype')}</li>
              </ul>
            </div>

            <div className="bg-white dark:bg-gray-800 rounded-lg shadow-md p-6">
              <h3 className="text-lg font-medium mb-2 text-gray-800 dark:text-gray-200">
                &lt;pb&gt; {t('elements.pb.title')}
              </h3>
              <p className="text-gray-700 dark:text-gray-300 mb-3">
                {t('elements.pb.description')}
              </p>
              <ul className="list-disc list-inside text-gray-700 dark:text-gray-300 space-y-1">
                <li><code className="bg-gray-100 dark:bg-gray-700 px-1 rounded">n</code> - {t('elements.pb.number')}</li>
                <li><code className="bg-gray-100 dark:bg-gray-700 px-1 rounded">facs</code> - {t('elements.pb.facs')}</li>
              </ul>
            </div>

            <div className="bg-white dark:bg-gray-800 rounded-lg shadow-md p-6">
              <h3 className="text-lg font-medium mb-2 text-gray-800 dark:text-gray-200">
                &lt;lb&gt; {t('elements.lb.title')}
              </h3>
              <p className="text-gray-700 dark:text-gray-300 mb-3">
                {t('elements.lb.description')}
              </p>
              <ul className="list-disc list-inside text-gray-700 dark:text-gray-300 space-y-1">
                <li><code className="bg-gray-100 dark:bg-gray-700 px-1 rounded">n</code> - {t('elements.lb.number')}</li>
                <li><code className="bg-gray-100 dark:bg-gray-700 px-1 rounded">type</code> - {t('elements.lb.type')}</li>
                <li><code className="bg-gray-100 dark:bg-gray-700 px-1 rounded">subtype</code> - {t('elements.lb.subtype')}</li>
                <li><code className="bg-gray-100 dark:bg-gray-700 px-1 rounded">corresp</code> - {t('elements.lb.corresp')}</li>
              </ul>
            </div>
          </div>
        </section>

        {/* Sample Files */}
        <section className="mb-12">
          <h2 className="text-2xl font-semibold mb-4 text-gray-800 dark:text-gray-200">
            {t('samples.title')}
          </h2>
          <p className="text-gray-700 dark:text-gray-300 mb-4">
            {t('samples.description')}
          </p>
          <div className="flex flex-wrap gap-3">
            <a
              href="/samples/sample-tei.xml"
              download
              className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M9 19l3 3m0 0l3-3m-3 3V10" />
              </svg>
              {t('samples.japanese')}
            </a>
            <a
              href="/samples/ocr-sample/tei.xml"
              download="ocr-sample.xml"
              className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M9 19l3 3m0 0l3-3m-3 3V10" />
              </svg>
              {t('samples.english')}
            </a>
          </div>
        </section>

        {/* Tips */}
        <section className="mb-12">
          <h2 className="text-2xl font-semibold mb-4 text-gray-800 dark:text-gray-200">
            {t('tips.title')}
          </h2>
          <div className="bg-yellow-50 dark:bg-yellow-900/20 border-l-4 border-yellow-500 p-4 rounded">
            <ul className="list-disc list-inside text-gray-700 dark:text-gray-300 space-y-2">
              <li>{t('tips.tip1')}</li>
              <li>{t('tips.tip2')}</li>
              <li>{t('tips.tip3')}</li>
              <li>{t('tips.tip4')}</li>
            </ul>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  )
}