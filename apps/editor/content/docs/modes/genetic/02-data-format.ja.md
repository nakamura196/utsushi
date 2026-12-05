# 生成論的編集の TEI の形

生成論的編集は、「GE Editor TEI プロファイル」の TEI を読み書きします。
いま使うのはバージョン 1 です。設定ファイルでは `"profile": "ge-v1"` と書きます。

## リポジトリの構成

```
.tei-editor.json
<book>/book.json
<book>/<page>.xml
<book>/images/<page>.jpg
```

- `.tei-editor.json` — 設定ファイル。`{ "mode": "genetic", "profile": "ge-v1" }` と書きます。
- `<book>/book.json` — 本の題名、所蔵、頁の順。
- `<book>/<page>.xml` — 頁。1 頁 1 ファイルの TEI です。
- `<book>/images/<page>.jpg` — アップロードした画像だけ。

設定ファイルをフォルダの中に置いたときは、そのフォルダの下が同じ形になります（例: `genetic/<book>/book.json`）。

本と頁の名前には、小文字の英字、数字、`.`、`_`、`-` が使えます。先頭は英字か数字です。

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

- `title` は必須です。
- `holder`（所蔵）、`shelfmark`（請求記号）、`manifest`（IIIF マニフェスト）、`dimensions`（葉の大きさ、mm）は省略できます。
- `pages` は、頁の名前（`.xml` を除いたファイル名）を読む順に並べます。
- 知らない項目は、書き換えても消えずに残ります。

## 頁の TEI

頁の TEI は、次のような形です。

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

- **レイヤー**は、`type="layer"` の `zone` です。名前は `n`、色は `rendition` が指す `tagsDecl` の CSS で決まります。書かれた段階の一覧は、`profileDesc/creation/listChange` の `change` に入ります。
- **領域**は、レイヤーの中の `type="sign"` の `zone` です。矩形は `ulx`・`uly`・`lrx`・`lry` で、多角形・線・フリーハンドは `subtype` と `path/@points` で表します。
- 領域の**文字**は `seg`、**タグ**は `ana`（空白で区切る）、**注**は `note/@corresp` で、領域の ID を指します。
- 頁の**状態**は、`revisionDesc/@status` で、`todo`・`in-progress`・`done` のどれかです。書いていなければ、領域があれば作業中、無ければ未着手とみなします。
- 状態を変えた人と時刻は、`revisionDesc` の `change[@type="status"]` に入ります。状態を変えるたびに 1 つ増え、新しいものが先頭です。前の記録は残ります。

## 読み取り専用になる頁

Utsushi は、頁を読み取ってから書き戻し、元と同じ内容になることを確かめます。
同じにならない頁（コメント、想定していない要素や属性など）は、読み取り専用で開きます。
行の語が、文字の領域を 1 つずつ指していることも確かめます。
