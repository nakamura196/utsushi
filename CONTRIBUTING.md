# 作業する人へ

このリポジトリで、Issue（依頼）を受けて直すときの手順です。
**作業はプルリクエストを出すところまで**です。取り込み・サイトへの反映・依頼元への連絡は中村が行います。

進め方の全体（「そのまま作る」依頼と「先に方針の確認をもらう」依頼の違い、プルリクエストに付けるもの、書き込んではいけない場所）は、
[開発の進め方（nakamura196/maintenance）](https://github.com/nakamura196/maintenance/blob/main/%E9%96%8B%E7%99%BA%E3%81%AE%E9%80%B2%E3%82%81%E6%96%B9%EF%BC%88%E5%A6%BB%E5%90%91%E3%81%91%EF%BC%89.md) にあります。先に読んでください。

本番のサイトは https://utsushi.ldas.jp/ です（以前のアドレス https://tei-editor.ldas.jp/ からは自動で移ります）。東洋文庫の方が毎日の翻刻作業に使っています。
main に入った変更は、中村が手で本番へ配ります。
main は次に本番へ出る中身なので、main への直接の push とプルリクエストの取り込み（マージ）は、中村だけが行います。

## 2026 年 11 月に変わったこと

エディタの土台を Next.js から Vite（画面を作る道具）に替えました。画面の見た目と使い方は変わっていません。
作業する人に関わる違いは次のとおりです。

- 使うコマンドは同じです（`pnpm dev`・`pnpm lint`・`pnpm type-check`・`pnpm test`）
- 画面（ページ）のファイルの場所が変わりました。`apps/editor/app/[locale]/…` は無くなり、`apps/editor/src/pages/` にあります。
  部品（`components/`）と処理（`lib/`）の場所は変わっていません
- テストの道具が Jest から Vitest に替わりました。テストの書き方はほぼ同じで、`jest.fn()` は `vi.fn()` と書きます
- ログインと GitHub とのやり取りは、別の小さなサーバ（`apps/editor/worker/`）が受け持つようになりました。ふつうの作業では触りません
- プルリクエストに、Vercel の確認用 URL は付かなくなりました

## 用意するもの（最初の 1 回だけ）

- GitHub でこのリポジトリに書き込める権限（中村が招待します）
- Node.js 20 以上と pnpm（`corepack enable` で使えるようになります）
  - Windows で `corepack enable` が権限エラー（EPERM）になるときは、
    `corepack enable --install-directory "%LOCALAPPDATA%\corepack-bin"` で入れ、
    その場所を Windows の環境変数 PATH に足します（ターミナルを開き直すと効きます）。
    コミット時の点検も pnpm を使うので、毎回 PATH を足すより環境変数に入れておくほうが確実です

```
git clone https://github.com/nakamura196/utsushi.git
cd utsushi
pnpm install --frozen-lockfile
```

## 手元でエディタを動かす

```
pnpm dev
```

http://localhost:3000/ja を開きます。止めるときは、ターミナルで Ctrl + C を押します。

鍵（`.env.local`）は要りません。鍵が無いと「GitHub でログイン」は使えませんが、ファイルを読み込めば編集画面を試せます。
ターミナルに `ECONNREFUSED` という行がくり返し出ることがあります。ログインを受け持つサーバを動かしていないためで、気にしなくて構いません。

### 試しに読み込む TEI ファイル

酉蓮社本（大般若経 巻 1）の公開されている TEI を取ってきて、画面上部の読み込みのボタンから開きます。
画像の上のゾーン（枠）も入っています。

```
curl -o sample-urenja-001-01.xml 'https://u-renja.toyobunko-lab.jp/api/dts/document?resource=https://u-renja.toyobunko-lab.jp/api/iiif/2/001-01/manifest'
```

このファイルはコミットしないでください。

## 1 つの Issue の流れ

1. main を最新にして、ブランチを作る
   ```
   git switch main
   git pull
   git switch -c fix/issue-<番号>
   ```
2. 直す。画面は `pnpm dev` で確かめる。日本語（`/ja/`）と英語（`/en/`）の両方、ブラウザの幅を狭めたときも見る
3. コミットする。コミットのときに、点検（`pnpm lint`・`pnpm type-check`・`pnpm test`）が自動で走ります。どれかが通らないとコミットできません
   ```
   git add <直したファイル>
   git commit -m "<何を直したか>"
   git push -u origin fix/issue-<番号>
   ```
   `git add .` は使わず、ファイルを 1 つずつ指定します（意図しないファイルが入るのを防ぐため）。`git push` のときにはビルドの確認が走るので、少し時間がかかります
4. プルリクエストを作る。本文に次を書く
   - `Closes #<Issue の番号>`
   - 何をどう直したか（2〜3 行）
   - 直す前と直した後の画面キャプチャ
   - 迷ったところ、決めたことと理由

プルリクエストを出すと、GitHub でビルドの確認が自動で走ります。画面を確かめるのは手元の `pnpm dev` で構いません。

## してはいけないこと

- main への直接の push、プルリクエストの取り込み（マージ）。main は次に本番へ出る中身です
- `.env*` や鍵のファイルを作らない・コミットしない
- GitHub に保存されている翻刻データ（`toyo-bunko` や `nakamura196` のリポジトリの TEI）を書き換えない。試すのは手元に取ってきたファイルで

## 困ったとき

Issue にコメントしてください。「迷ったら手を止めて聞く」で失敗になることはありません。
