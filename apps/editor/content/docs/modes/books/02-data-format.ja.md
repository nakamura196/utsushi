# 本の一覧のデータの形

本の一覧は、リポジトリの置き方によって、読むファイルが 2 通りあります。
状態の値は、どちらも `todo`（未着手）、`in-progress`（作業中）、`done`（完了）です。

## 1 冊を 1 つの TEI ファイルにする（OCR 校正）

設定ファイルに `books` を書きます。

```json
{ "mode": "ocr", "books": { "layout": "file-per-book", "dir": "docs", "index": "books-index.json" } }
```

- `dir` の中の TEI ファイル 1 つが、本 1 冊です。下のフォルダは数えません。
- `dir` と `index` は、設定ファイルのあるフォルダからの位置です。
- 本の名前は、ファイル名から `.xml` を除いたものです（例: `docs/001-01.xml` なら `001-01`）。
- **状態の正本は、本のファイルの `revisionDesc/@status` です。**

```xml
<revisionDesc status="in-progress">
  <change type="status" status="in-progress" when="2026-12-18T07:31:12Z" who="https://github.com/example-user"/>
  <change type="status" status="todo" when="2026-12-03T05:12:00Z" who="https://github.com/example-user"/>
</revisionDesc>
```

`change[@type="status"]` は、状態を変えた人と時刻です。状態を変えるたびに、新しい記録が先頭に 1 行足され、前の記録は残ります（履歴）。
いちばん先頭の記録が、最後の変更です。状態を空に戻したときは、`status` の無い記録が足されます。
状態を変えても、ファイルの中で変わるのは、`revisionDesc` の開始タグと、この 1 行だけです。

### 索引ファイル

一覧は、本のファイルを 1 つずつ開かずに、索引ファイル（既定は `books-index.json`）から描きます。
索引は、本のファイルから作る控えです。

```json
{
  "version": 2,
  "books": {
    "001-01": {
      "file": "docs/001-01.xml",
      "title": "…",
      "manifest": "https://example.org/iiif/001-01/manifest",
      "pages": 111,
      "status": "done",
      "updated": "2026-12-01T00:00:00Z",
      "statusBy": "lead",
      "statusAt": "2026-12-20T02:10:00Z",
      "stages": { "done": { "by": "corrector", "at": "2026-12-18T07:31:12Z" } }
    }
  }
}
```

- `stages` は、状態ごとに、その状態にした最後の変更の人（`by`）と時刻（`at`）です。履歴から作られます。`version` は 2 です（1 も読めます）。
- 索引は、手元で `pnpm books-index <リポジトリの checkout>` を実行して作ります。`--check` を付けると、索引が最新かどうかだけを確かめます。
  設定ファイルがフォルダの中にあるときは、`--folder <フォルダ>` を付けます（例: `--folder books`）。
- Utsushi で状態を変えると、本のファイルと索引の項目が、1 つのコミットで更新されます。
- Utsushi の外でファイルを変えたとき（まとめての OCR など）は、索引を作り直してコミットしてください。

## 1 頁を 1 つの TEI ファイルにする（生成論的編集）

本ごとのフォルダに `book.json` と頁のファイルを置きます。索引は要りません。
頁の状態は、頁のファイルの `revisionDesc/@status` です。
形は、[生成論的編集の TEI の形](/docs/modes/genetic/data-format)にあります。
