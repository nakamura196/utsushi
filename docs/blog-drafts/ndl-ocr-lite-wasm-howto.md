# NDL古典籍OCR-Lite の web 版を参考に、NDLOCR-Lite(現代資料向け)をブラウザで動かす

> ブログ記事の下書き兼・実装ハンドオフ。tei-iiif-editor に「NDLOCR-Lite」エンジンを追加するまでの設計と手順。

## ⏩ ここから再開する（別セッション/別AI向けハンドオフ）

**現状（2026-06-03 時点）: 未実装。これは設計・手順書のみ。**

- editor 側の受け皿だけ存在：`apps/editor/lib/ocr/engines/ndl-lite.ts` は**空のプレースホルダ**。エンジン層の作法は既存の `apps/editor/lib/ocr/engines/ndl-koten.ts`（= 古典籍OCR、`@nakamura196/ndl-koten-ocr-web` を薄くラップ）が**そのままテンプレート**になる。
- **ブロッカー = ブラウザ実行可能な NDLOCR-Lite パッケージ/ONNX がまだ無いこと。** これが用意できれば editor 統合（後述の手順C）は短時間。
- モデル構成：**DEIMv2(レイアウト) + PARSeq カスケード3本** + 読み順、合計 ~146MB、ライセンス **CC-BY-4.0（帰属表示必須）**。古典籍版（RTMDet + PARSeq 1本）より複雑。

**次の一歩（2案）**
1. **近道（推奨・速い）**: `ndl-lab/ndlocr-lite` の release / `yuta1984/ndlocrlite-web` に**既に ONNX が同梱**されている。PyTorch 変換(手順A)を飛ばし、その ONNX を npm 化 or vendoring → **手順C** へ。
2. **自前変換（手順A）**: PyTorch→ONNX から作る。Python・対象リポジトリ・(学習し直すなら)GPU が必要で、**この editor リポジトリ外の作業**。本書 §3 が手順。

**editor 統合（手順C, §5）はどちらの場合も共通で軽い**：`ndl-lite.ts` を `ndl-koten.ts` と同型で実装 → `engines/index.ts` に登録 → i18n ラベル追加 → `copy-ocr-models` でモデルを `/models-ndl-lite/` に配置。per-zone は古典籍同様 **PARSeq の認識専用 API（`read()` 相当）** を使うと精度が出る（full-page はフルパイプライン）。

**注意点**
- per-zone OCR は「矩形=1行」前提。割注など複数行の領域は誤読するので行ごとに分けるか full-page を使う。
- IIIF の `full/full` をサーバが縮小配信する場合があり、ページOCRの座標は **info.json 原寸**に合わせてスケールすること（editor 側は `apps/editor/lib/ocr/crop.ts` の `resolveTargetSpace` で対応済み）。

**参照**: 既存の動く実例＝`ndl-koten.ts` / `useOcr.ts` / `crop.ts` / `apply.ts`、本書 §1〜§6。

---

## TL;DR

- tei-iiif-editor には既に **クライアントサイド OCR のプラガブルなエンジン層**があり、`@nakamura196/ndl-koten-ocr-web`（= NDL **古典籍** OCR-Lite の web 移植）が動いている。
- 「WASM を用意する」と言っても **自前で WASM をコンパイルする必要はない**。実体は `onnxruntime-web`（ビルド済み WASM ランタイム）+ **ONNX モデル**（静的アセット）+ **前処理/後処理の TypeScript ラッパ**の 3 点セット。
- 今回追加したいのは **modern NDLOCR-Lite**（活字・近代資料向け、古典籍とは別物）。これも既に web 移植版 `yuta1984/ndlocrlite-web` が存在し、upstream `ndl-lab/ndlocr-lite` は ONNX モデルを同梱している。
- 構成が古典籍版より複雑：**DEIMv2（レイアウト検出）+ PARSeq カスケード 3 本（文字数で切替）+ 読み順**。合計 ~146MB。
- 作業は 3 層：**(A) PyTorch→ONNX 変換 → (B) web ランタイム npm パッケージ作成 → (C) editor への統合**。

---

## 1. 背景：「古典籍 OCR の wasm」の正体

tei-iiif-editor の OCR エンジン層はインターフェース駆動になっている。

```
apps/editor/lib/ocr/
├── types.ts        # OcrEngine インターフェース、OcrResult など
├── registry.ts     # エンジン登録・メモ化（選択されたものだけ遅延ロード）
├── useOcr.ts        # React フック（registerBuiltinEngines を呼ぶ）
├── apply.ts         # OcrResult → TEI zone/line へ変換
├── crop.ts          # 画像クロップ
└── engines/
    ├── index.ts     # registerBuiltinEngines()
    ├── ndl-koten.ts # NDL古典籍OCR-Lite アダプタ
    ├── tesseract.ts # Tesseract アダプタ
    └── ndl-lite.ts  # ← NDLOCR-Lite 用プレースホルダ（今回ここを実装）
```

エディタ本体は `OcrEngine` インターフェースだけを見ているので、エンジンを足しても UI やドキュメント変更コードには一切触らない。

```ts
// apps/editor/lib/ocr/types.ts
export interface OcrEngine {
  readonly meta: OcrEngineMeta
  init(opts?: { onProgress?: OcrProgressCallback; signal?: AbortSignal }): Promise<void>
  recognizeRegion(input: OcrInput, opts?: RecognizeOptions): Promise<OcrResult>
  recognizeImage(input: OcrInput, opts?: RecognizeOptions): Promise<OcrResult>
  dispose?(): Promise<void>
}

export interface OcrResult {
  text: string
  detections: OcrDetection[] // box:[x,y,w,h], text, score?
  raw?: unknown
}
```

### 古典籍エンジンの中身

`ndl-koten.ts` は `@nakamura196/ndl-koten-ocr-web` を薄くラップしているだけ。

```ts
// 要点だけ抜粋
const ORT_CDN = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/ort.min.js'

export const NDL_KOTEN_META: OcrEngineMeta = {
  id: 'ndl-koten',
  labelKey: 'engines.ndlKoten',
  scripts: ['ja-classical'],
  modelLoad: { kind: 'public-assets', basePath: '/models/' },
}

// init():
await ensureOrt() // window.ort を CDN から注入（次節）
const { NDLKotenOCR } = await import('@nakamura196/ndl-koten-ocr-web')
const ocr = new NDLKotenOCR()
await ocr.init({ modelPath: '/models/', progressCallback })

// run():
const result = await ocr.process(imageOrCanvas, { imageName, onProgress })
return extractDetections(result) // → OcrResult
```

ポイント：

1. **`onnxruntime-web` は CDN から `window.ort` として読む**（`next.config.js` で `externals: { 'onnxruntime-web': 'ort' }`）。OCR を使わないページにランタイムを載せないため。
2. **ONNX モデルは `public/models/` から配信**。`package.json` の `copy-ocr-models` が `node_modules` からコピーする。

```jsonc
// apps/editor/package.json（既存）
"copy-ocr-models": "mkdir -p public/models public/config && cp -r node_modules/@nakamura196/ndl-koten-ocr-web/models/* public/models/ && cp node_modules/@nakamura196/ndl-koten-ocr-web/models/NDLmoji.yaml public/config/",
// predev / prebuild から呼ばれる
```

```js
// apps/editor/next.config.js（既存・抜粋）
config.experiments = { asyncWebAssembly: true, layers: true }
config.module.rules.push({ test: /\.wasm$/, type: 'asset/resource' })
config.module.rules.push({ test: /\.onnx$/, type: 'asset/resource' })
config.externals = { 'onnxruntime-web': 'ort' }
// NDL パッケージの optional worker を無視
config.plugins.push(new webpack.IgnorePlugin({
  resourceRegExp: /\.\/ocr\.worker\.ts$/,
  contextRegExp: /@nakamura196\/ndl-koten-ocr-web/,
}))
```

**結論：「wasm を用意する」= ① 動かしたいモデルの ONNX を入手/変換し、② onnxruntime-web で動かす TS ラッパを書く、という作業。WASM 自体は onnxruntime-web を使い回す。**

---

## 2. NDLOCR-Lite（現代資料向け）とは

紛らわしいが NDL の OCR は二系統ある。

| | 古典籍版（導入済み） | 現代資料版（今回） |
|---|---|---|
| upstream | `ndl-lab/ndlkotenocr-lite` | `ndl-lab/ndlocr-lite` |
| web 移植 | `yuta1984/ndlkotenocr-lite-web` | `yuta1984/ndlocrlite-web` |
| 対象 | くずし字・古典籍 | 活字・近代以降の資料 |
| レイアウト検出 | RTMDet-S (1280×1280) | **DEIMv2 (1024×1024)** |
| 文字認識 | PARSeq 1 本 (32×384) | **PARSeq カスケード 3 本** |
| ライセンス | MIT（web 移植側） | **CC-BY-4.0** |

NDLOCR-Lite の認識は**行の推定文字数でモデルを切り替えるカスケード**になっているのが大きな違い：

| モデル | 入力サイズ | 対象 |
|---|---|---|
| `deim-s-1024x1024.onnx` (~38MB) | 1024×1024 | レイアウト（テキスト行矩形）検出 |
| `parseq-ndl-24x256-30-...onnx` | 24×256 | ≤30 文字行 |
| `parseq-ndl-24x384-50-...onnx` | 24×384 | ≤50 文字行 |
| `parseq-ndl-24x768-100-...onnx` | 24×768 | ≤100 文字行 |

全モデル ~146MB。`yuta1984/ndlocrlite-web` は **onnxruntime-web 1.20.0（WASM CPU バックエンド）/ Web Worker / IndexedDB キャッシュ / COOP・COEP ヘッダ**という構成で動かしている。

> **近道メモ**：`ndl-lab/ndlocr-lite` の release には ONNX が同梱されており、`yuta1984/ndlocrlite-web` という参照実装もある。**自前で PyTorch→ONNX 変換しなくても、既存 ONNX を流用するだけで web 版は作れる**。本記事は「変換手順も理解したい」前提で A から書くが、急ぐなら A をスキップして B の「既存 ONNX を同梱」だけで良い。

---

## 3. 手順 A：PyTorch → ONNX 変換

朗報：**`ndl-lab/ndlocr-lite` には学習コードと ONNX 変換スクリプトが同梱されている**ので、ゼロから書く必要はない。`train/README.md` の手順をなぞる。リポジトリの該当物：

```
train/
├── README.md                                  # 学習・変換の公式手順
├── deimv2code/part2/tools/deployment/export_onnx.py  # DEIMv2 → ONNX
└── parseqcode/
    ├── convert2onnx.py                         # PARSeq → ONNX
    └── configs/{main_tiny256,main_tiny384,main_tiny768}.yaml  # 3サイズ学習設定
src/
├── deim.py     # DEIMv2 の推論・前後処理（= JS 移植の正解仕様）
├── parseq.py   # PARSeq の推論・デコード（= JS 移植の正解仕様）
└── config/{ndl.yaml,NDLmoji.yaml}             # 閾値・文字辞書
```

> 既に release / `src/model/` に学習済 ONNX が同梱されている（`deim-s-1024x1024.onnx`、`parseq-ndl-24x{256,384,768}-...onnx`）。**再学習しないなら変換すら不要**で、同梱 ONNX を手順 B にそのまま持ち込める。以下は「自分で学習・変換する」場合の手順。

### A-1. レイアウト検出（DEIMv2）

upstream は [DEIMv2](https://github.com/Intellindust-AI-Lab/DEIMv2)（DINOv3 backbone、DETR 系）を NDL データで再学習している。学習は 2 段（part1 → part2）。変換は同梱の `export_onnx.py`：

```bash
# 環境（train/README.md より）
pip install numpy==1.21.6 onnx==1.16.2 onnxruntime-gpu==1.18.1
python tools/deployment/export_onnx.py --check \
  -c ./configs/ndl_deimv2/deimv2_dinov3_s_coco_r4_800.yml \
  -r outputs/deimv2_dinov3_s_coco_r4_800/last.pth
# → outputs/.../last.onnx（opset 17）
```

**重要な点（`export_onnx.py` / `src/deim.py` 実装より）**：

- **postprocessor をグラフに内包**して export する（`cfg.model.deploy()` + `cfg.postprocessor.deploy()` をまとめた `Model` を export）。つまり ONNX 出力は**デコード済みの最終ボックス**。
- 入力は **2 つ**：`images` (1,3,1024,1024) と `orig_target_sizes` (int64, 値 `[[1024,1024]]`)。入力サイズは config の `eval_spatial_size`。
- 出力は **4 つ**：`labels, boxes, scores, **char_count**`。
- **DETR 系なので NMS は不要**（← 古典籍版 RTMDet とはここが決定的に違う。JS 側で NMS を書く必要はない）。
- `char_count` が肝：**レイアウトモデル自身が各行の推定文字数を出力**し、これが後段カスケードのモデル選択に直結する（別途文字数推定をしない）。
- 前処理（`src/deim.py: preprocess`）：長辺で**正方形ゼロパディング** → 1024×1024 にリサイズ → `/255` → **ImageNet 正規化** `mean=[0.485,0.456,0.406] std=[0.229,0.224,0.225]` → HWC→CHW → NCHW float32。
- `--simplify` で onnxsim をかけられる（任意）。

### A-2. 文字認識（PARSeq ×3）

[PARSeq](https://github.com/baudm/parseq) を NDL の 1 行データセット（みんなで翻刻由来）で再学習し、**3 つの入力幅**で別々に export する。

```bash
# 3サイズ学習（train/README.md）
python3 train.py --config-name=main_tiny256.yaml   # ≤30文字 (24×256)
python3 train.py --config-name=main_tiny384.yaml   # ≤50文字 (24×384)
python3 train.py --config-name=main_tiny768.yaml   # ≤100文字 (24×768)
```

変換は同梱の `convert2onnx.py`。チェックポイントのパスと、ファイル名＋ダミー入力形状を書き換えて実行：

```python
# convert2onnx.py（要点）
import yaml, torch
from strhub.models.utils import load_from_checkpoint
from strhub.data.module import SceneTextDataModule

config = yaml.safe_load(open('./configs/charset/NDLmoji.yaml'))   # 文字辞書
model = load_from_checkpoint('チェックポイントのパス',
                             charset_test=config["model"]["charset_test"]).eval()
model.refine_iters = 1
model.decode_ar = True                # 自己回帰デコードをグラフに焼き込む
onnx_path = "parseq-ndl-24x256-30-....onnx"
dummy = torch.randn([1, 3, 24, 256])  # ← 384/768 はここを変える
model.to_onnx(onnx_path, dummy, do_constant_folding=True, opset_version=17)
```

**必須パッチ（`train/README.md` 明記）**：そのままだと ONNX 変換で落ちる。`parseq/strhub/models/parseq/model.py` の `tgt_mask`/`query_mask` を作る `torch.triu(...)` の **`dtype=torch.bool` → `dtype=torch.float`** に変更しておく。

**前処理（`src/parseq.py: preprocess`）— 認識はレイアウトと正規化が違う**：

- 行画像が **縦長 (h>w) なら 90°反時計回りに回転**（縦書き行を横長に）。
- (W,H) にリサイズ（bilinear）→ **BGR→RGB** → `/127.5 - 1.0`（= **[-1,1] 正規化**、ImageNet ではない）→ HWC→CHW。
- デコード（`read()`）：`argmax(logits)` → **インデックス 0 を終端**として打ち切り → `charlist[i-1]` で文字に変換。

### A-3. 検証

PyTorch と ONNX の出力一致を確認してから手順 B に渡す。

```python
import onnxruntime as ort, numpy as np
s = ort.InferenceSession("last.onnx", providers=["CPUExecutionProvider"])
out = s.run(None, {
    "images": np.random.randn(1,3,1024,1024).astype(np.float32),
    "orig_target_sizes": np.array([[1024,1024]], np.int64),
})
print([o.shape for o in out])          # labels, boxes, scores, char_count
```

`export_onnx.py --check` が `onnx.checker` を通すので、まずそこで構造妥当性を担保。さらに同梱 ONNX と自前 ONNX を同一画像で `np.allclose` 突合すると安心。

### A-4. ハマりどころ

- **PARSeq の triu パッチ**を忘れると変換時にエラー（上記）。
- **opset は 17**（公式スクリプトの既定値。onnxruntime-web とも相性が良い）。
- **DEIMv2 は 2 入力**（`images` と `orig_target_sizes`）。web 側でも 2 つ目を忘れず渡す。
- **DETR 系は NMS 不要**。`conf_threshold`（既定 0.1）でのスコアフィルタだけ。
- **正規化が 2 系統**：レイアウト=ImageNet mean/std、認識=`/127.5-1`。JS 移植で取り違えると精度が崩れる。
- **量子化**：合計 ~146MB。`onnxruntime.quantization` の動的量子化(int8)でサイズ減も検討（精度要評価）。

---

## 4. 手順 B：web ランタイム npm パッケージを作る

古典籍版（`@nakamura196/ndl-koten-ocr-web`）と同じ構成で、新規パッケージ `@nakamura196/ndl-ocr-lite-web`（仮）を作る。`tsup` ビルド、`onnxruntime-web` を peer/dep に。

### B-1. パッケージ構成

```
ndl-ocr-lite-web/
├── package.json        # main/module/types, files:["dist","models"], build:"tsup"
├── tsup.config.ts
├── models/
│   ├── deim-s-1024x1024.onnx
│   ├── parseq-ndl-24x256-30-...onnx
│   ├── parseq-ndl-24x384-50-...onnx
│   ├── parseq-ndl-24x768-100-...onnx
│   ├── ndlocr-lite.yaml   # 閾値・入力形状・読み順設定
│   └── NDLmoji.yaml       # 文字辞書
└── src/
    ├── index.ts           # export class NDLOCRLite
    ├── layout.ts          # DEIMv2 前処理（ImageNet正規化）+ 推論（2入力）+ スコアフィルタ
    ├── recognize.ts       # カスケード PARSeq（char_count→モデル選択→[-1,1]正規化→デコード）
    ├── reading-order.ts   # 読み順（縦書き対応 / xy-cut）
    └── session.ts         # ort.InferenceSession 生成（WASM パス設定）
```

> `src/deim.py` / `src/parseq.py` が **JS 移植の「正解仕様」**。前処理の正規化・縦長回転・終端インデックス（0）まで 1:1 で写経するのが事故らないコツ。

### B-2. 公開 API（古典籍版と同型にすると editor 統合が楽）

```ts
export class NDLOCRLite {
  async init(opts?: { modelPath?: string; progressCallback?: (p: number, m: string) => void }): Promise<void>
  async process(
    image: HTMLImageElement | HTMLCanvasElement,
    opts?: { imageName?: string; onProgress?: (p: number, m: string) => void }
  ): Promise<{
    text: string
    json: { document: { image: { text: Array<{ x:number;y:number;width:number;height:number;text:string;confidence?:number }> } } }
  }>
}
```

`json.document.image.text[]` の形を古典籍版に合わせておくと、editor の `extractDetections()` をほぼ流用できる。

### B-3. パイプライン実装の要点

```ts
// 1. DEIMv2 でレイアウト検出（NMSなし・スコアフィルタのみ）
//    出力 labels/boxes/scores/char_count。char_count が行の推定文字数。
const dets = runLayout(canvas) // {box, score, classIndex, predCharCount}[]
            .filter((d) => d.score > 0.1)

// 2. 読み順に並べ、各行を char_count でカスケード選択して認識
for (const d of readingOrder(dets, { verticalMode: true })) {
  const crop = cropLine(canvas, d.box)        // 縦長なら recognize 側で90°回転
  const model = pickParseq(d.predCharCount)   // ≤30→256, ≤50→384, ≤100→768
  const text = decode(runRecognize(model, crop), charset) // idx0 で終端, charlist[i-1]
  results.push({ ...d, text })
}
```

### B-4. ランタイム/配信まわり

- **onnxruntime-web のバージョン**：参照実装は 1.20.0。editor 側は 1.22.0 を CDN から読んでいるので、**揃えるか、パッケージ内で session 生成時に WASM パスを明示**しておく。
- **COOP/COEP**：マルチスレッド WASM（SIMD/threads）を使うなら `Cross-Origin-Opener-Policy: same-origin` / `Cross-Origin-Embedder-Policy: require-corp` が要る。シングルスレッドで妥協すれば不要。
- **IndexedDB キャッシュ**：146MB を毎回ダウンロードさせない。参照実装はモデルと結果を IndexedDB に保存している。パッケージに同梱して `public/` 配信なら HTTP キャッシュでも可。
- **Web Worker**：重い推論は worker に逃がして UI ブロックを避ける（editor 側は worker を IgnorePlugin で無視しているので、**メインスレッド版 export も用意**しておくと統合が楽）。

### B-5. ライセンス（重要）

NDLOCR-Lite は **CC-BY-4.0**。npm パッケージの README・配布物に **NDL への帰属表示**を必ず入れる（古典籍版 README の Credits 節が良い見本）。`LICENCE_DEPENDENCEIES` も確認。

---

## 5. 手順 C：tei-iiif-editor に統合

ここは確定作業。プレースホルダ `apps/editor/lib/ocr/engines/ndl-lite.ts` を実装する。

### C-1. エンジンアダプタ

```ts
// apps/editor/lib/ocr/engines/ndl-lite.ts
import type { OcrEngine, OcrEngineMeta, OcrInput, OcrProgressCallback, OcrResult, RecognizeOptions } from '../types'
import { extractDetections } from './ndl-koten' // json 形を合わせたので再利用可

type NDLOCRLiteInstance = import('@nakamura196/ndl-ocr-lite-web').NDLOCRLite

export const NDL_LITE_META: OcrEngineMeta = {
  id: 'ndl-lite',
  labelKey: 'engines.ndlLite',
  scripts: ['ja'],
  experimental: true,
  modelLoad: { kind: 'public-assets', basePath: '/models-ndl-lite/' },
}

export class NdlLiteOcrEngine implements OcrEngine {
  readonly meta = NDL_LITE_META
  private ocr: NDLOCRLiteInstance | null = null
  private initPromise: Promise<void> | null = null

  async init(opts?: { onProgress?: OcrProgressCallback }): Promise<void> {
    if (!this.initPromise) {
      this.initPromise = (async () => {
        await ensureOrt() // ndl-koten.ts の ensureOrt を共通化して使う
        const { NDLOCRLite } = await import('@nakamura196/ndl-ocr-lite-web')
        const ocr = new NDLOCRLite()
        this.ocr = ocr
        await ocr.init({
          modelPath: '/models-ndl-lite/',
          progressCallback: (p, m) => opts?.onProgress?.({ phase: 'init', ratio: p > 1 ? p / 100 : p, message: m }),
        })
      })()
    }
    return this.initPromise
  }

  private async run(input: OcrInput, opts?: RecognizeOptions): Promise<OcrResult> {
    await this.init({ onProgress: opts?.onProgress })
    if (!this.ocr) throw new Error('NDLOCR-Lite engine failed to initialise')
    const result = await this.ocr.process(input as HTMLImageElement | HTMLCanvasElement, {
      imageName: opts?.imageName,
      onProgress: (p, m) => opts?.onProgress?.({ phase: 'recognize', ratio: p > 1 ? p / 100 : p, message: m }),
    })
    return extractDetections(result)
  }

  recognizeImage(input: OcrInput, opts?: RecognizeOptions) { return this.run(input, opts) }
  recognizeRegion(input: OcrInput, opts?: RecognizeOptions) { return this.run(input, opts) }
}
```

> `ensureOrt()` は今 `ndl-koten.ts` 内に閉じているので、`lib/ocr/ort.ts` 等に切り出して両エンジンで共有するのが綺麗。

### C-2. 登録

```ts
// apps/editor/lib/ocr/engines/index.ts
import { NDL_LITE_META, NdlLiteOcrEngine } from './ndl-lite'

export function registerBuiltinEngines(): void {
  if (registered) return
  registered = true
  registerEngine(NDL_KOTEN_META, () => new NdlKotenOcrEngine())
  registerEngine(NDL_LITE_META, () => new NdlLiteOcrEngine()) // 追加
  registerEngine(TESSERACT_META, () => new TesseractEngine())
}
```

### C-3. i18n ラベル

```jsonc
// messages/en.json / messages/ja.json の Ocr.engines に追加
"ndlLite": "NDLOCR Lite (modern Japanese)"   // en
"ndlLite": "NDLOCR Lite（近代資料・活字）"      // ja
```

### C-4. モデル配信

```jsonc
// apps/editor/package.json の copy-ocr-models に追記
// ... && mkdir -p public/models-ndl-lite && cp -r node_modules/@nakamura196/ndl-ocr-lite-web/models/* public/models-ndl-lite/
```

`next.config.js` は既存の `.onnx` / `.wasm` / `externals` 設定がそのまま効くので **原則変更不要**。worker 版を同梱するなら、古典籍版と同様の `IgnorePlugin` を足す。

### C-5. 依存追加

```sh
pnpm --filter editor add @nakamura196/ndl-ocr-lite-web
```

`pnpm lint` / `pnpm type-check`（Husky で強制）を通してコミット。

---

## 6. まとめ：作業チェックリスト

- [ ] (A) 同梱の `export_onnx.py`(DEIMv2) / `convert2onnx.py`(PARSeq×3) で ONNX 変換（opset 17）※既存 ONNX 流用なら不要
- [ ] (A) PARSeq の `triu` を bool→float パッチ（変換エラー回避）
- [ ] (A) DEIMv2 は 2 入力 / 4 出力(char_count含む) / NMS不要を確認、`np.allclose` で突合
- [ ] (B) 新規 npm `@nakamura196/ndl-ocr-lite-web`：tsup ビルド、`process()` の json 形を古典籍版に合わせる
- [ ] (B) カスケード（文字数→モデル選択）・読み順・charset デコードを実装
- [ ] (B) onnxruntime-web バージョン整合 / COOP・COEP / IndexedDB / Worker 方針を決める
- [ ] (B) **CC-BY-4.0 帰属表示**を README・配布物に
- [ ] (C) `ndl-lite.ts` 実装、`index.ts` 登録、i18n、`copy-ocr-models`、依存追加
- [ ] (C) `pnpm lint` / `pnpm type-check` / 実機確認

---

## 参考リンク

- NDLOCR-Lite 本体: https://github.com/ndl-lab/ndlocr-lite
- NDLOCR-Lite Web 移植（参照実装）: https://github.com/yuta1984/ndlocrlite-web
- 古典籍 OCR-Lite Web 移植: https://github.com/yuta1984/ndlkotenocr-lite-web
- 古典籍 npm パッケージ: https://www.npmjs.com/package/@nakamura196/ndl-koten-ocr-web
- text_recognition モジュール: https://github.com/ndl-lab/text_recognition
