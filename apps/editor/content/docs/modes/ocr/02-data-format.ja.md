# OCR 校正の TEI の形

OCR 校正の画面は、決まった構造の TEI（Text Encoding Initiative）XML を読み書きします。
ファイルには、メタデータを含む TEI ヘッダー、画像上の領域を定めた facsimile、翻刻を含む text の 3 つの部分が必要です。

## 想定する構造

部分は、次の順に書きます。

**teiHeader → text → facsimile**

### 1. XML 宣言とスキーマの参照

XML 宣言とスキーマの参照があると、検証がしやすく、TEI の標準との互換性も保てます。

```xml
<?xml version="1.0" encoding="UTF-8"?>
<?xml-model href="http://www.tei-c.org/release/xml/tei/custom/schema/relaxng/tei_all.rng"
            type="application/xml" schematypens="http://relaxng.org/ns/structure/1.0"?>
<?xml-model href="http://www.tei-c.org/release/xml/tei/custom/schema/relaxng/tei_all.rng"
            type="application/xml" schematypens="http://purl.oclc.org/dsdl/schematron"?>
<TEI xmlns="http://www.tei-c.org/ns/1.0">
```

### 2. TEI ヘッダー

TEI ヘッダーには、文書のメタデータを書きます。タイトル、転写とエンコーディングの責任表示、出版情報、資料の説明などです。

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

### 3. 本文（text）

text には、翻刻の本文を書きます。内容はすべて 1 つの `p` 要素の中に置き、`pb` でページを、`lb` で行を区切ります。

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

注意: 文字は、`lb` 要素のすぐ後ろに続けます。空の行は、後ろに文字の無い `lb` で表します。`corresp` 属性で、facsimile の領域の ID と結びつけます。

### 4. facsimile

facsimile には、ページ画像の上の矩形の領域を定めます。各領域には座標があり、text の行と結びつけられます。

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

注意: facsimile は、text の後ろに置きます。`surface` 要素には `lrx`、`lry`、`ulx`、`uly` の属性が必要です（0 でも書きます）。

## 主な要素

### zone（領域）

ページ画像の上の矩形の領域を定めます。

- `xml:id` — 領域の一意の ID
- `ulx`, `uly` — 左上の角の座標
- `lrx`, `lry` — 右下の角の座標
- `type` — 領域の種類（例: line、title、marginalia）
- `subtype` — さらに分けるときの種類（省略できます）

### pb（ページの区切り）

新しいページの始まりを示します。

- `n` — ページ番号
- `facs` — ページの画像のアドレス（IIIF でも、ふつうの画像でも）

### lb（行の区切り）

新しい行の始まりを示します。

- `n` — 行番号
- `type` — 行の種類（例: line、title、annotation）
- `subtype` — 種類をさらに分けるとき（省略できます）
- `corresp` — 対応する領域への参照（例: `#zone_001`）

## サンプルファイル

想定する構造は、次のサンプルで確かめられます。

- [日本語サンプル（sample-tei.xml）](/samples/sample-tei.xml)
- [英語サンプル（ocr-sample.xml）](/samples/ocr-sample/tei.xml)

## 互換性のある TEI を作るヒント

- facsimile と text の両方を入れてください。そうすると、すべての機能が使えます。
- `corresp` 属性で行を領域に結びつけると、画像の上に行が重なって表示されます。
- 領域の座標は、実際の画像の大きさと合わせてください。
- `pb` 要素に画像のアドレス（IIIF でも、ふつうの画像でも）があると、画像ビューアが使えます。
