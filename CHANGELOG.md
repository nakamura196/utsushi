# 更新履歴 (Changelog)

Utsushi（旧 TEI/OCR Editor）の主な変更点を新しい順に記載しています。動きのある機能はデモ GIF 付きです。

このファイルは開発者向け(PR リンク・技術的な詳細入り)です。利用者向けの平易な更新案内は、アプリ内の「お知らせ」ページ(`/ja/news`、ソースは `apps/editor/content/news.ts`)に掲載します。リリース時はお知らせへの追記も検討してください。

## 2026-09-25

### ページ OCR: 大きな IIIF 画像で落ちる不具合を直し、PaddleOCR-VL でも枠を作れるように

- **大きな画像で「Failed to load image」になっていた。** ページ OCR は `full/full` を中継 (`/api/iiif-proxy`) 経由で取っていたため、酉蓮社の見開き (10328×7760・38.6MB・取得 42 秒) では中継の 20 秒打ち切りと Vercel の応答上限 4.5MB に当たり、エンジンに渡る前に失敗していました。IIIF のときは info.json を見て長辺 2400px の縮小版 (`full/{w},/0/default.jpg`) を頼みます (同じ面で 3.4MB・6.7 秒)。検出枠は既存の `resolveTargetSpace` で元の座標に戻ります。画像サーバが CORS を返すときは中継を通さず直接読み、だめなときだけ中継に回します
- **PaddleOCR-VL でページ全体を読めるように。** Local OCR の窓口 `POST /v1/ocr` (「Spotting:」で行ごとの文字と 4 隅を返す、local-ocr #19) を呼び、行の枠と文字を作ります。並びはモデルの読み順のまま。`/v1/ocr` を持たない以前の起動用ファイル・旧版の Local OCR には「新しい版の Local OCR が要る」と案内します
- **範囲を指定してページ OCR。** 「領域を追加」で本文を大きく囲み、その枠を選んでからページ OCR を開くと、「選んだ枠の中だけ」を読めます。IIIF ではその範囲だけを region で頼み (長辺 2400px まで)、検出枠は範囲の位置に戻してから並べます。読めた行が新しい領域になり、囲んだ枠は消えます (その枠の行に文字が入っていれば、行は残して枠との結び付けだけ外します)。自動の対処で消せない模様がある画像の逃げ道です
+- **読み取りが崩れたときの案内。** 版面の横に定規が写っていると、PaddleOCR-VL が目盛りを数字の行として読み続け、枠が 1 つも返りませんでした (酉蓮社 030_01_025 で実測)。Local OCR の新版 (local-ocr #21) は定規を塗ってから読み、それでも位置のない行が続けば途中で止めて `422 {"error":"runaway"}` を返します。エディタはこれを受けると「本文だけを囲んで、選んだ枠の中だけで読んでください」と案内します

### PaddleOCR-VL の案内を Local OCR アプリ向けに

PaddleOCR-VL を手元で動かす手段として、デスクトップアプリ [Local OCR](https://lo.ldas.jp/) を第一の案内にしました。設定画面の「ほかの道具から使えるようにする」で llama-server を `127.0.0.1:8080` に立て、**繋いでよい相手の既定値にこのエディタ (`https://tei-iiif-editor.vercel.app`) が入っている**ので、利用者はオンにするだけで繋がります (local-ocr `core/bridge.py` の `DEFAULT_ORIGINS`、v0.1.0 から配布)。

- エンジンの選択画面: 「Local OCR を入手する」を先に出し、起動用 zip は「以前の方法」として残しました (`modelLoad.app` を追加)
- 未起動・読み込み中・読み取り失敗の文面を、Local OCR の設定画面の表示に合わせて書き換え、起動用ファイルの場合の案内も併記しました
- お知らせ (`/news`) に、枠を選んで PaddleOCR-VL で読み直す使い方を載せました (この機能を利用者向けに告知するのは初めて)

### 「領域を追加」の案内を「2 か所をクリック」に直す

描画中の案内が「画像上をドラッグして領域を作成」になっていましたが、実際の操作は**角を 1 回クリックし、対角をもう 1 回クリック**です (Annotorious の矩形ツール。e2e の `add-zone.spec.ts` もクリック 2 回)。ドラッグすると画像が動くだけで枠はできません。説明動画の撮影 (2026-09-25) で気づきました。

## 2026-09-20

### PaddleOCR-VL で、ブラウザの許可待ちに気づけない問題を修正 ([#32](https://github.com/nakamura196/tei-iiif-editor/pull/32))

公開サイト (https) から手元の llama-server (`http://127.0.0.1:8080`) を呼ぶ経路は、**Chrome の Local Network Access 権限の対象**です。初回に「このデバイス上の他のアプリやサービスにアクセスする」という許可バブルが出て、**答えるまで `fetch` は保留のまま返りません**。接続確認に期限が無かったため、枠ごと OCR のボタンを押しても画面に何も出ないまま回り続けていました (Chrome 153 で実測)。

- 接続確認に 8 秒の期限を入れ、応答が無いときは `navigator.permissions` に「許可待ち」「ブロック済み」「本当に起動していない」のどれかを聞き分けるようにしました
- 「ブロック」を選んだ利用者に「起動用のファイルをダブルクリックしてください」と誤案内していたのも直っています
- この権限を持たないブラウザ (Safari・Firefox) では従来どおりの文面です
- あわせて確認した点: 混在コンテンツ (https → http) は `127.0.0.1` なので問題にならず、llama-server 側に `Access-Control-Allow-Private-Network` も要りません

### PaddleOCR-VL の起動用ファイルを、エディタから直接ダウンロードできるように ([#33](https://github.com/nakamura196/tei-iiif-editor/pull/33))

起動用ファイル (`start-ocr-mac.command` / `start-ocr-windows.bat`) は `toyo-bunko/toyo_urenja_tei` にありますが、**private リポジトリなので GitHub のアカウントとログインが要ります**。校正をなさる先生方に GitHub を経由していただく必要はないので、zip をエディタの公開アセットに同梱し、エンジンの選択画面から落とせるようにしました。

- `public/downloads/paddle-ocr-launcher.zip` (Mac 版・Windows 版・案内の3点、5.8KB)
- エンジンの選択ダイアログに「起動用ファイル（zip）をダウンロード」のリンクを追加。`modelLoad.kind === 'local-server'` のエンジンがあるときだけ出ます
- zip の作成時に UTF-8 のフラグを立てているので、Windows のエクスプローラでも日本語のファイル名が化けません。`.command` の実行権限も保持しています
- 起動用ファイルを変更したときは、`scripts/paddle/local/` から zip を作り直してください

## 2026-09-19

### 1,000 件を超えるフォルダで、一覧が途中までしか出ていなかった不具合を修正

GitHub の contents API はディレクトリ一覧を 1,000 件で打ち切りますが、**エラーも打ち切りフラグも返しません**。`/api/github/files` はそれを全件だと解釈していました。`toyo_urenja_tei` の `docs/` は 2,391 件あり、ソート順で 1,000 番目が `144-06.xml`。東洋文庫から「144-06 までしか出てこない」と報告があり発覚しました。

- 一覧が 1,000 件ちょうどで返ってきたら打ち切りとみなし、tree API に切り替えるようにしました
- tree API 側の迂回路も 2 か所壊れていました。(1) `getFiles` がルートツリーを非再帰で取ってから `docs/` を絞り込もうとしており、ルートツリーには最上層しか入っていないため常に 0 件でした。ディレクトリ自身のツリー SHA を辿って直接の子を列挙する形に直しました。(2) 呼び出し側が結果をわざわざ `slice(0, 1000)` していたので外しました
- サブツリーの要素はベースネームしか持たないため、親パスを付け直してフルパスに戻しています
- 検索 (`/api/github/search`) は再帰ツリー経由なので、元から打ち切りの影響を受けていません

## 2026-06-11

### 「領域を追加」で、翻刻行が選択中の行のすぐ後ろに挿入されるように ([#22](https://github.com/nakamura196/tei-iiif-editor/pull/22))

これまで新規領域の翻刻行は常にリストの**末尾**に追加されていたため、行数の多いページ(各巻末の音釋など)では該当箇所まで戻る手間がありました。今回から、直前に操作していた行(リストでクリックした行/画像上で選択した矩形の行/直前に追加した行)の**直後**に挿入されます。連続して矩形を描くと、描いた順番どおりに行が並びます。何も選択していない場合は従来どおり末尾に追加されます。(Planio チケット #234)

![領域を追加すると選択中の行のすぐ後ろに翻刻行が挿入されるデモ](apps/editor/public/changelog/add-zone-insert-demo.gif)

- あわせて、無効な(面積ゼロの)矩形を描くとそれ以降「領域を追加」が効かなくなる不具合を修正しました。

## 2026-06-03

- ゾーンの「#N」ラベルを矩形の向き(縦書き列/横書き行)に応じて、テキストに重ならない位置に表示 ([#20](https://github.com/nakamura196/tei-iiif-editor/pull/20), [#21](https://github.com/nakamura196/tei-iiif-editor/pull/21))
- ゾーンを削除したとき、画像上の矩形も確実に消えるように修正 ([#19](https://github.com/nakamura196/tei-iiif-editor/pull/19))
- GitHub への保存ボタンを整理し、保存エラーを画面に表示 ([#18](https://github.com/nakamura196/tei-iiif-editor/pull/18))
- ゾーン単位の OCR を認識専用(レイアウト検出スキップ)にして高速化 ([#14](https://github.com/nakamura196/tei-iiif-editor/pull/14))
- 全ページ OCR の座標を IIIF フルサイズ基準に修正 ([#12](https://github.com/nakamura196/tei-iiif-editor/pull/12))
- **ゾーンと行の統合モデル**: すべての領域が翻刻リストの 1 行として表示され、未翻刻の領域は空行として編集・OCR できるように ([#11](https://github.com/nakamura196/tei-iiif-editor/pull/11))
- 画像上にゾーン番号を表示し、未翻刻領域を赤でハイライト ([#10](https://github.com/nakamura196/tei-iiif-editor/pull/10))

## 2026-06-02

- 2 カラムレイアウト(翻刻テキスト+画像)に刷新 ([#9](https://github.com/nakamura196/tei-iiif-editor/pull/9))
- クロスオリジン IIIF 画像のプロキシ対応(クライアントサイド OCR がピクセルを読めるように)+未翻刻ゾーンの可視化 ([#8](https://github.com/nakamura196/tei-iiif-editor/pull/8))
- クライアントサイド OCR(領域単位・ページ全体、エンジン切替対応)を追加

---

### デモ GIF の作り方(メンテナ向け)

機能のデモは Playwright の e2e スペック(`apps/editor/e2e/*.spec.ts`)として記述し、録画から MP4 / GIF を生成します。e2e スペックはそのまま回帰テストとしても機能します。

```bash
cd apps/editor
pnpm exec playwright test e2e/add-zone.spec.ts
node scripts/make-demo-mp4.mjs add-zone-insert-demo --gif
```

- MP4 は `apps/editor/e2e/demo/`(gitignore 対象、ローカル確認用)
- GIF は `apps/editor/public/changelog/`(コミット対象)に出力されます。このファイルからは相対パスで、アプリの「お知らせ」ページからは `/changelog/<name>.gif` で同じファイルを参照できます
- GitHub の Markdown はリポジトリ内 MP4 をインライン再生できないため、埋め込みは GIF を使います
