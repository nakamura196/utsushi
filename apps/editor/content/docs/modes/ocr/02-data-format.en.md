# TEI format for OCR proofreading

The OCR proofreading screen reads and writes TEI (Text Encoding Initiative) XML with a fixed structure.
A file needs three main parts: a TEI header with metadata, a facsimile that defines regions on the page image, and a text with the transcribed content.

## Expected structure

The parts must appear in this order:

**teiHeader → text → facsimile**

### 1. XML declaration and schema references

The XML declaration and schema references allow validation and keep the file compatible with the TEI standard.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<?xml-model href="http://www.tei-c.org/release/xml/tei/custom/schema/relaxng/tei_all.rng"
            type="application/xml" schematypens="http://relaxng.org/ns/structure/1.0"?>
<?xml-model href="http://www.tei-c.org/release/xml/tei/custom/schema/relaxng/tei_all.rng"
            type="application/xml" schematypens="http://purl.oclc.org/dsdl/schematron"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">
```

### 2. TEI header

The TEI header holds metadata about the document: the title, responsibility statements for transcription and encoding, publication information and a description of the source.

```xml
<teiHeader>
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
</teiHeader>
```

### 3. Text body

The text holds the transcribed content. All of it goes inside a single `p` element, with `pb` for page breaks and `lb` for line breaks.

```xml
<text>
  <body>
    <p>
      <pb n="1"/>
      <lb corresp="#L0000_001" n="1" type="line"/>First line of text
      <lb corresp="" n="2" type="line"/>
      <lb corresp="#L0000_002" n="3" type="line"/>Third line with text
      <lb corresp="#L0000_003" n="4" type="annotation"/>Annotation text
    </p>
  </body>
</text>
```

Note: the text follows directly after the `lb` element. An empty line is an `lb` with no text after it. The `corresp` attribute links a line to a zone ID in the facsimile.

### 4. Facsimile

The facsimile defines rectangular zones on the page image. Each zone has coordinates and can be linked to lines of the text.

```xml
<facsimile>
  <surface lrx="0" lry="0" ulx="0" uly="0" xml:id="page-0" n="1">
    <graphic url="https://dl.ndl.go.jp/api/iiif/2585164/R0000005/full/full/0/default.jpg"
             width="8292px" height="4794px"/>
    <zone xml:id="L0000_001" ulx="4351" uly="889" lrx="4607" lry="3267"/>
    <zone xml:id="L0000_002" ulx="4148" uly="905" lrx="4408" lry="3241"/>
    <zone xml:id="L0000_003" ulx="3866" uly="914" lrx="4145" lry="3242"/>
  </surface>
</facsimile>
```

Note: the facsimile must come after the text. A `surface` element needs the attributes `lrx`, `lry`, `ulx` and `uly`, even when they are 0.

## Key elements

### zone

Defines a rectangular area on the page image.

- `xml:id` — unique identifier for the zone
- `ulx`, `uly` — upper-left corner coordinates
- `lrx`, `lry` — lower-right corner coordinates
- `type` — zone type (for example line, title, marginalia)
- `subtype` — optional subtype for further classification

### pb (page break)

Marks the beginning of a new page.

- `n` — page number
- `facs` — image address for the page (IIIF or an ordinary image)

### lb (line break)

Marks the beginning of a new line.

- `n` — line number
- `type` — line type (for example line, title, annotation)
- `subtype` — optional subtype
- `corresp` — reference to the corresponding zone (for example `#zone_001`)

## Sample files

Download these samples to see the expected structure:

- [Japanese sample (sample-tei.xml)](/samples/sample-tei.xml)
- [English sample (ocr-sample.xml)](/samples/ocr-sample/tei.xml)

## Tips for compatible TEI files

- Include both the facsimile and the text, so that every function works.
- Use the `corresp` attribute to link lines to zones, so that lines show as an overlay on the image.
- Zone coordinates should match the actual image dimensions.
- An image address (IIIF or an ordinary image) in a `pb` element enables the image viewer.
