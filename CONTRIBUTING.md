# 作業する人へ

このリポジトリで、Issue（依頼）を受けて直すときの手順です。
**作業はプルリクエストを出すところまで**です。取り込み・サイトへの反映・依頼元への連絡は中村が行います。

進め方の全体（「そのまま作る」依頼と「先に方針の確認をもらう」依頼の違い、プルリクエストに付けるもの、書き込んではいけない場所）は、
[開発の進め方（nakamura196/maintenance）](https://github.com/nakamura196/maintenance/blob/main/%E9%96%8B%E7%99%BA%E3%81%AE%E9%80%B2%E3%82%81%E6%96%B9%EF%BC%88%E5%A6%BB%E5%90%91%E3%81%91%EF%BC%89.md) にあります。先に読んでください。

**main に入った変更は、そのまま本番のサイト（https://tei-iiif-editor.vercel.app/ ）に出ます。**
東洋文庫の方が毎日の翻刻作業に使っています。
そのため、main への直接の push とプルリクエストの取り込み（マージ）は、中村だけが行います。

## 用意するもの（最初の 1 回だけ）

- GitHub でこのリポジトリに書き込める権限（中村が招待します）
- Node.js 20 以上と pnpm（`corepack enable` で使えるようになります）
  - Windows で `corepack enable` が権限エラー（EPERM）になるときは、
    `corepack enable --install-directory "%LOCALAPPDATA%\corepack-bin"` で入れ、
    その場所を Windows の環境変数 PATH に足します（ターミナルを開き直すと効きます）。
    コミット時の点検も pnpm を使うので、毎回 PATH を足すより環境変数に入れておくほうが確実です

```
git clone https://github.com/nakamura196/tei-iiif-editor.git
cd tei-iiif-editor
pnpm install --frozen-lockfile
```

## 手元でエディタを動かす

```
pnpm dev
```

http://localhost:3000/ja を開きます。止めるときは、ターミナルで Ctrl + C を押します。

鍵（`.env.local`）は要りません。鍵が無いと「GitHub でログイン」は使えませんが、ファイルを読み込めば編集画面を試せます。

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

プルリクエストを出すと、Vercel が確認用の URL を自動で作ります。そこではログインが使えないことがあります。確かめるのは手元の画面で構いません。

## してはいけないこと

- main への直接の push、プルリクエストの取り込み（マージ）。本番にそのまま出ます
- `.env*` や鍵のファイルを作らない・コミットしない
- GitHub に保存されている翻刻データ（`toyo-bunko` や `nakamura196` のリポジトリの TEI）を書き換えない。試すのは手元に取ってきたファイルで

## 困ったとき

Issue にコメントしてください。「迷ったら手を止めて聞く」で失敗になることはありません。
