# AGENTS.md

このリポジトリ（`nakamura196/utsushi` / Utsushi TEIエディタ）で作業する AI エージェント向けの指針です。詳細は [CLAUDE.md](./CLAUDE.md) および [CONTRIBUTING.md](./CONTRIBUTING.md) を参照してください。

## 外部コラボレータ・PR 作成時の必須ルール

1. **`main` への直接 push・マージ禁止** — 必ず作業用ブランチ（例：`feat/...`、`fix/...`）を切り、プルリクエスト（PR）を作成する。本番デプロイはメンテナ（`nakamura196`）が手動で行う。
2. **1 PR = 1 Issue（小さく保つ）** — 無関係なファイルやリファクタリングを混ぜない。
3. **Issue を自動で閉じない** — PR 本文には `Closes` / `Fixes` ではなく `Refs toyo-bunko/requests#N` と書く。
4. **本番・デプロイ設定や翻刻データを触らない** — `wrangler.jsonc`、`.github/workflows/`、依存パッケージの追加はメンテナと相談のうえ行う。GitHub 上の TEI 翻刻リポジトリは書き換えない。`.env*` や鍵ファイルを扱わない。
5. **日英メッセージ同期** — UI 文言を追加・変更する場合は `apps/editor/messages/ja.json` と `apps/editor/messages/en.json` の両方を更新する。
6. **PR 前の必須チェック** — 新しい変更には回帰テストを追加し、以下すべてが通ることを確認する：
   - `pnpm test`
   - `pnpm type-check`
   - `pnpm lint`
