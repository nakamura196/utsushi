# TEI format for the genetic edition

The genetic edition reads and writes TEI in the "GE Editor TEI profile".
Version 1 is the one in use. In the settings file, write `"profile": "ge-v1"`.

## Repository layout

```
.tei-editor.json
<book>/book.json
<book>/<page>.xml
<book>/images/<page>.jpg
```

- `.tei-editor.json` — the settings file: `{ "mode": "genetic", "profile": "ge-v1" }`.
- `<book>/book.json` — the book's title, holder and page order.
- `<book>/<page>.xml` — a page: one TEI file per page.
- `<book>/images/<page>.jpg` — only for uploaded images.

When the settings file is in a folder, the same layout sits under that folder (for example `genetic/<book>/book.json`).

Book and page names may use lower-case letters, digits, `.`, `_` and `-`. The first character is a letter or a digit.

### book.json

```json
{
  "title": "Letter 1",
  "holder": "Example Library",
  "shelfmark": "MS 12",
  "manifest": "https://example.org/iiif/ms12/manifest",
  "pages": ["p001", "p002"]
}
```

- `title` is required.
- `holder`, `shelfmark`, `manifest` (IIIF manifest) and `dimensions` (leaf size in mm) are optional.
- `pages` lists the page names (file names without `.xml`) in reading order.
- Keys that Utsushi does not know are kept when the file is rewritten.

## The TEI of a page

A page looks like this:

```xml
<TEI xmlns="http://www.tei-c.org/ns/1.0">
  <teiHeader>
    <fileDesc> … </fileDesc>
    <encodingDesc>
      <appInfo>
        <application ident="ge-editor-tei-profile" version="1">
          <label>GE Editor TEI profile</label>
        </application>
      </appInfo>
      <tagsDecl>
        <rendition xml:id="r_L_a" scheme="css">color: #ff0000</rendition>
      </tagsDecl>
    </encodingDesc>
    <profileDesc>
      <creation>
        <listChange ordered="true">
          <change xml:id="ch_L_a" n="Stage A"/>
        </listChange>
      </creation>
    </profileDesc>
    <revisionDesc status="in-progress"> … </revisionDesc>
  </teiHeader>
  <facsimile>
    <surface ulx="0" uly="0" lrx="1000" lry="2000">
      <graphic url="https://example.org/iiif/p1/full/full/0/default.jpg"/>
      <zone type="layer" xml:id="L_a" n="Stage A" change="#ch_L_a" rendition="#r_L_a">
        <zone type="sign" xml:id="z_1" ulx="10.5" uly="20" lrx="110.5" lry="70" ana="A B">
          <seg>Je suis</seg>
        </zone>
        <note corresp="#z_1">a note</note>
      </zone>
    </surface>
  </facsimile>
</TEI>
```

- A **layer** is a `zone` with `type="layer"`. Its name is `n`, and its colour is the CSS in the `tagsDecl` entry that `rendition` points to. The list of writing stages is the `change` elements in `profileDesc/creation/listChange`.
- A **sign** (region) is a `zone` with `type="sign"` inside a layer. A rectangle uses `ulx`, `uly`, `lrx` and `lry`. A polygon, a line or a freehand stroke uses `subtype` and `path/@points`.
- The **text** of a sign is its `seg`, its **tags** are `ana` (separated by spaces), and its **notes** are `note` elements whose `corresp` points to the sign's ID.
- The **status** of a page is `revisionDesc/@status`: `todo`, `in-progress` or `done`. Without it, a page with signs counts as in progress and an empty page as not started.
- Who changed the status, and when, is kept as `change[@type="status"]` in `revisionDesc`: each change adds one at the top (a history), so the first is the latest.

## Pages that open read-only

Utsushi reads a page, writes it back, and checks that the result is the same as the file.
A page where it is not the same (a comment, an element or an attribute Utsushi does not expect) opens read-only.
It also checks that each word of a line refers to exactly one text sign.
