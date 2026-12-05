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
<revisionDesc status="checked">
  <listChange>
    <change type="status" status="checked" when="2026-12-20T02:10:00Z" who="https://github.com/example-lead"/>
    <change type="status" status="done" when="2026-12-18T07:31:12Z" who="https://github.com/example-user"/>
    <change type="status" status="in-progress" when="2026-12-10T01:02:03Z" who="https://github.com/example-user"/>
  </listChange>
</revisionDesc>
```

状態を変えるたびに、`change[@type="status"]` が 1 つ増えます。新しいものが先頭です。誰が、何にしたか、いつかが入ります。
前の記録は消したり書き換えたりしません。そのため、別の人が状態を変えたあとでも、「誰が作業完了にしたか」が残ります。
先頭の記録が、最後の変更です。状態を外したときは、`status` の無い記録が増えます。
状態を変えると 1 行が増えます（`listChange` があればその中、無ければ `revisionDesc` の先頭）。ほかに変わるのは、`revisionDesc` の開始タグの `status` だけです。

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
      "statusBy": "example-user",
      "statusAt": "2026-12-18T07:31:12Z",
      "stages": { "done": { "by": "example-user", "at": "2026-12-18T07:31:12Z" } }
    }
  }
}
```

- 索引は、手元で `pnpm books-index <リポジトリの checkout>` を実行して作ります。`--check` を付けると、索引が最新かどうかだけを確かめます。
  設定ファイルがフォルダの中にあるときは、`--folder <フォルダ>` を付けます（例: `--folder books`）。
- `statusBy` と `statusAt` は最後の変更です。`stages` には、状態ごとに、それにした最新の変更が入ります（差し戻して、もう一度作業完了にした本は、新しいほうです）。担当の列と CSV は、これを使います。版 1 の索引（`stages` なし）も読めます。ファイルの履歴から `stages` を入れるには、いまのスクリプトで索引を作り直してください。
- Utsushi で状態を変えると、本のファイルと索引の項目が、1 つのコミットで更新されます。
- Utsushi の外でファイルを変えたとき（まとめての OCR など）は、索引を作り直してコミットしてください。

## 1 頁を 1 つの TEI ファイルにする（生成論的編集）

本ごとのフォルダに `book.json` と頁のファイルを置きます。索引は要りません。
頁の状態は、頁のファイルの `revisionDesc/@status` です。
形は、[生成論的編集の TEI の形](/docs/modes/genetic/data-format)にあります。
