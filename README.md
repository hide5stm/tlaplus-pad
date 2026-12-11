# TLA+ Studio

TLA+ と PlusCal（C-syntax）のためのブラウザ IDE です。コード補完・Lint・TLC によるモデル検査・反例トレース探索を 1 画面で実行できます。
**Java はホストに不要**で、TLC / SANY / pcal.trans はすべて Docker コンテナ内で実行されます。

![反例トレースの画面](web/test/shot-trace-explorer.png)

## 機能

| 機能 | 内容 |
|---|---|
| ワークスペース | 複数の `.tla` / `.cfg` を管理。検証対象（▶）と使用する設定（✓）を切替、インポート / 個別・ZIP エクスポート、localStorage 自動保存 |
| コード補完 | TLA+ 記法、PlusCal C-syntax、標準モジュール演算子、ファイル内・他モジュールの識別子を補完。`Ctrl+Space` |
| 構文ハイライト | TLA+ / PlusCal / TLC 設定ファイル（`.cfg`） |
| Lint | tree-sitter（WASM）による即時構文検査 + SANY による意味解析。診断はファイル名付きでジャンプ可能 |
| ナビゲーション | `F12` / Ctrl+クリックで定義へ、`Shift+F12` で参照検索。アウトライン表示 |
| PlusCal 変換 | C-syntax を TLA+ に一括変換し、「生成 TLA+」タブに表示 |
| **トレースエクスプローラ** | 反例の状態を前後移動、変数差分の強調、アクションから PlusCal ラベル／TLA+ 演算子へジャンプ、生データ表示 |
| **TLC オプション** | BFS / Simulation / DFS、深さ・試行回数・seed、カバレッジ、デッドロック検査、違反後の継続、差分トレース、maxSetSize |
| **モデル設定 GUI** | `.cfg` をフォームで編集（SPECIFICATION / INIT / NEXT、定数、不変条件、プロパティ、SYMMETRY、CHECK_DEADLOCK など）。テキスト編集へ切替可能 |
| **実行履歴** | 直近 20 実行を IndexedDB に保存。結果・反例・ログ・構成を再表示、再実行、復元、JSON エクスポート |
| **Docker サンドボックス** | ネットワーク遮断、read-only rootfs、非特権ユーザー、cap-drop ALL、メモリ / CPU / PID 制限 |
| フォント | エディタ 15px、UI 13px、出力ログ・トレース 16px（設定で拡大しやすいサイズに統一） |

## 構成

```
.
├── docker/Dockerfile       # TLC 実行用 JRE イメージ
├── tools/tla2tools.jar     # TLA+ v1.8.0（コンテナに読み取り専用マウント）
├── bin/tla                 # CLI ラッパー（Docker 経由）
├── specs/                  # サンプル仕様
├── server/
│   ├── index.mjs           #   API / SSE
│   ├── docker.mjs          #   Docker 実行・サンドボックス・コンテナ後始末
│   ├── workspace.mjs       #   複数ファイルの正規化・一括変換
│   ├── tlc-options.mjs     #   TLC 引数生成・カバレッジ抽出
│   ├── trace-json.mjs      #   -dumpTrace json の構造化
│   └── parse.mjs           #   pcal / SANY / TLC 出力パーサ
├── web/
│   ├── src/App.jsx         #   UI
│   ├── src/symbols.js      #   定義・参照・アウトライン
│   ├── src/configModel.js  #   .cfg のフォーム ⇄ テキスト
│   ├── src/history.js      #   IndexedDB 実行履歴
│   ├── src/language/tla.js #   トークナイザ・補完
│   └── src/analysis.js     #   tree-sitter WASM / ローカル lint
└── runtime/                # 実行用一時ディレクトリ（自動削除）
```

## セットアップ

必要なもの: **Node.js 18+** と **Docker**（Java のインストールは不要です）。

```bash
npm install
npm run docker:build     # tlaplus-studio-jre:17 イメージを作成
npm run dev
```

- UI: http://127.0.0.1:5173/
- API: http://127.0.0.1:8787/

本番ビルド:

```bash
npm run build
npm run server
# http://127.0.0.1:8787/
```

Docker イメージが無い場合、API のヘルスチェックが失敗し、UI に「API 未接続」と表示されます。`npm run docker:build` を実行してください。

## Docker サンドボックス

`server/docker.mjs` がすべての JVM 実行を次の条件で起動します。

- `--network none`（ネットワーク遮断）
- `--read-only` + `/tmp` のみ tmpfs
- ワークスペースだけを `/work` に読み書き可能でマウント
- `tla2tools.jar` は読み取り専用でマウント
- `--user <host uid>:<host gid>`（root を使わない）
- `--cap-drop ALL` / `--security-opt no-new-privileges`
- `--memory` / `--memory-swap` / `--cpus` / `--pids-limit`
- タイムアウト時は `docker kill` + `docker rm -f` で確実に停止
- サーバ起動時に `label=tlaplus-studio=1` の残存コンテナを掃除

ホストのシステム Java は一切使用しません。

## ブラウザ UI の使い方

1. 左のファイル一覧で `.tla` / `.cfg` を選択。**▶** が検証対象、**✓** が使用する設定
2. **補完 / Lint / ナビゲーション** — `Ctrl+Space`、`F12`、`Shift+F12`、アウトラインタブ
3. **検証実行** — `Ctrl+Enter`。TLC の統計・ログ・反例を表示
4. **トレース** — 反例の状態を `←/→` で移動。変更された変数を強調、アクション名をクリックで元のラベルへ
5. **モデル** — cfg をフォーム編集して「適用」。定数や不変条件を変更して再実行
6. **履歴** — 過去の実行を再表示・再実行・復元・JSON 出力
7. **オプション** — Simulation / DFS / カバレッジ / デッドロック検査などを設定

![モデル設定](web/test/shot-model-editor.png)

## CLI

CLI も Docker 経由で実行します（ホスト Java 不使用）。

```bash
cp specs/Counter.tla /tmp/Counter.tla
./bin/tla pcal /tmp/Counter.tla
./bin/tla sany /tmp/Counter.tla
./bin/tla tlc -config specs/Counter.cfg -workers 2 /tmp/Counter.tla
```

サンプル:

- `specs/Counter.cfg` — 検証成功
- `specs/CounterBug.cfg` — 不変条件違反の反例
- `specs/Peterson.tla` / `.cfg` — Peterson 相互排他

## API

| メソッド | パス | 内容 |
|---|---|---|
| GET | `/api/health` | jar / Docker イメージ / サンドボックス状態 |
| POST | `/api/translate` | `{ files, main }` → 全 PlusCal の変換結果・診断 |
| POST | `/api/lint` | `{ files, main }` → SANY 診断・変換後 TLA+ |
| POST | `/api/verify` | `{ files, main, cfg, options }` → SSE でログ・結果を配信 |

`options`: `workers`, `timeoutSec`, `memoryMb`, `mode` (`bfs` / `simulate` / `dfs`), `depth`, `simulations`, `dfidDepth`, `seed`, `coverageMin`, `maxSetSize`, `checkDeadlock`, `continueOnViolation`, `diffTrace`。

`/api/verify` のイベント: `status` / `log` / `translations` / `result`。`result` には `stats`, `trace`, `traceData`（構造化トレース）, `coverage`, `options`, `diagnostics` が含まれます。

## テスト

```bash
npm run test:e2e
```

Docker イメージのビルドが必要です。Playwright + システム Chrome で、補完・Lint・検証・反例・複数モジュール・定義ジャンプ・参照・アウトライン・トレース探索・cfg フォーム・TLC オプション・カバレッジ・実行履歴・ZIP・フォントサイズ・永続化を確認します。Chrome の場所は `CHROME_PATH` で指定できます。

## 注意事項

- API は `127.0.0.1` にのみバインドされます。
- Docker デーモンへのアクセス権が必要です。サンドボックスはコンテナ分離であり、TLC の仕様自体は信頼できない入力として扱ってください。
- 実行履歴はブラウザの IndexedDB に最大 20 件保存されます。
- cfg フォーム編集ではコメントや未知の行は保持されません。詳細設定はテキスト編集を使用してください。
- 複数モジュールで `EXTENDS` を使う場合、ファイル名と `MODULE` 名を一致させてください（インポート・リネーム時に自動調整）。
