# TLA+ Pad

TLA+ と PlusCal（C-syntax）のためのブラウザ IDE です。コード補完・Lint・TLC によるモデル検査・反例トレース探索を 1 画面で実行できます。
**Java はホストに不要**で、TLC / SANY / pcal.trans はすべて Docker または Podman コンテナ内で実行されます。

![反例トレースの画面](web/test/shot-trace-explorer.png)

## 機能

| 機能 | 内容 |
|---|---|
| ワークスペース | 複数の `.tla` / `.cfg` を管理。ZIP インポート / 個別・ZIP エクスポート、未解決モジュール検出、localStorage 自動保存 |
| コード補完 | TLA+ 記法、PlusCal C-syntax、標準モジュール演算子、ファイル内・他モジュールの識別子を補完。LET・量化子・引数など**字句スコープを優先**。`Ctrl+Space` |
| 構文ハイライト | TLA+ / PlusCal / TLC 設定ファイル（`.cfg`） |
| Lint | tree-sitter（WASM）の即時構文検査 + SANY。**診断位置は生成 TLA+ から元の PlusCal ラベルへ逆引き** |
| ナビゲーション | `F12` / Ctrl+クリックで**スコープを考慮して**定義へ、`Shift+F12` で参照検索、`F2` でスコープ内リネーム。アウトラインは種類別グループ＋検索 |
| エディタ | コメント切替（`Ctrl-/`）、コード折りたたみ、検索、複数ファイルごとの undo 履歴、コマンドパレット、TLA+ / PlusCal インデント整形（LET/IN・IF/THEN/ELSE・bullets・PlusCal braces）、変更可能なキーバインド |
| PlusCal 変換 | C-syntax を TLA+ に一括変換し、「生成 TLA+」タブに表示 |
| **トレースエクスプローラ** | 反例の状態を前後移動、変数差分の強調と「変更のみ」フィルタ、状態遷移一覧、アクションから PlusCal ラベル／生成 TLA+ の該当行へジャンプ、生データ表示、JSON エクスポート |
| **検証バックエンド** | TLC（BFS / Simulation / DFS）と Apalache（有界シンボリック・digest 固定イメージ）。エンジン切替、型診断、ITF 反例トレース |
| **TLC オプション** | BFS / Simulation / DFS、深さ・試行回数・seed、カバレッジ、デッドロック検査、違反後の継続、差分トレース、maxSetSize、ディスク上限 |
| **バッチ検証** | 複数の `.cfg`・検証対象・オプションプロファイルを一括実行し、結果マトリクス表示。各実行は履歴に保存 |
| **例題コース** | Counter / Peterson / 食事する哲学者 / ビザンチン将軍に加え、状態機械カウンタ・信号機の安全・生産者と消費者の全10章を期待結果つきで実行。出所・ライセンス・制約メタデータを表示 |
| **C / PlusCal / TLA+ 対比** | 同じ処理を3言語で並べて表示する対比ガイド（条件分岐・原子的ステップ・ガード） |
| **デバッガー / REPL** | TLC の `-debugger` をステップ実行（続行 / 次へ / ステップイン / ステップアウト、変数・トレース表示）。`tlc2.REPL` で定数式を対話評価。REPL 基礎演習（Level 0・10問） |
| **学習支援** | 記号辞典を共通データ化。記号 Hover（数学表記・意味・C/Python 対比・真理値表・例・関連・REPLで試す）、検索可能な記号パレット（ASCII / Unicode 挿入） |
| **Unicode 対応** | `∨` `∧` `∀` `∈` などの Unicode 演算子をハイライト・Hover・整形・Lint・検証・REPL で対応。文書を変えない Unicode 表示、ASCII ↔ Unicode 変換コマンド、任意の自動入力 |
| **LaTeX エクスポート** | `tla2tex` で現在のモジュールを `.tex` としてダウンロード（PDF 化は TeX 環境で実施） |
| **大規模モデル** | 実行プリセット（標準 / 大規模 BFS / Simulation / DFS）、heap・timeout・disk 上限、トレース要約、サイジングガイド |
| **式の評価** | 定数式や初期状態の変数を TLC で評価し、結果をモデルタブに表示 |
| **状態グラフ** | TLC の DOT 出力を Graphviz（WASM）で SVG 描画 |
| **モデル設定 GUI** | `.cfg` をフォームで編集（SPECIFICATION / INIT / NEXT、定数、不変条件、プロパティ、SYMMETRY、CHECK_DEADLOCK など）。テキスト編集へ切替可能 |
| **実行履歴** | 直近 20 実行を IndexedDB に保存。結果・反例・ログ・構成を再表示、再実行、復元、JSON エクスポート／インポート、スナップショットハッシュ、2 実行の比較、環境メタデータ |
| **コンテナサンドボックス** | Docker / Podman 対応。ネットワーク遮断、read-only rootfs、非特権ユーザー、cap-drop ALL、メモリ / CPU / PID 制限 |
| **Emacs キーバインド** | Ctrl-p/n/b/f/a/e、Ctrl-k → Ctrl-y の kill ring、Ctrl-v ページ送り、Ctrl-w/Alt-w、`Alt-<` / `Alt->`。オプションで無効化可能 |
| **バージョン表示** | ヘッダーに常時表示、ロゴホバーでポップアップ、About モーダルに TLA+ Pad / TLA+ Tools / TLC / コンテナエンジンの情報 |
| フォント | エディタ 15px、UI 13px、出力ログ・トレース 16px |

## 構成

```
.
├── docker/Dockerfile       # TLC 実行用 JRE イメージ
├── docker/app.Dockerfile   # Pad 本体（Node API + ビルド済みフロント）
├── docker-compose.yml      # Pad + socket-proxy + TLC サンドボックスの構成
├── docs/rootless-docker.md # rootless Docker の手順
├── docs/podman.md          # Podman の起動・切替・互換性
├── docs/large-models.md    # 大規模モデルのサイジングと資源管理
├── docs/apalache.md        # Apalache バックエンド
├── docs/batch.md           # バッチ検証
├── docs/course.md          # 例題コース
├── docs/examples.md        # 例題データの外部ファイル化
├── docs/language-comparison.md # C / PlusCal / TLA+ 対比ガイド
├── docs/repl-response-protocol.md # REPL 応答・値比較プロトコル設計
├── examples/               # 例題・コース・REPL演習・対比ガイドの外部データ
├── docs/learning.md        # 記号辞典・Hover・パレット・Unicode・REPL 演習
├── shared/tla-unicode.js   # ASCII ↔ Unicode 演算子対応表（フロント・API 共用）
├── docs/tools.md           # デバッガー・REPL・LaTeX エクスポート
├── docs/tla-tools-source.md # TLA+ Tools の固定ミラーと更新手順
├── scripts/
│   ├── build-examples.mjs  # examples/ の検証と生成データ作成
│   ├── fetch-tla2tools.sh  # 固定ミラー JAR の取得 + SHA-256 検証
│   ├── apalache-pull.sh    # Apalache イメージ（digest 固定）の取得
│   ├── docker-up.sh        # Docker / Podman のセットアップ + compose 起動
│   └── stack-down.sh       # 使用中エンジンの compose down
├── tools/                  # JAR は Git 管理外（fetch スクリプトで取得）
├── bin/tla                 # CLI ラッパー（Docker / Podman 経由）
├── specs/                  # サンプル仕様
├── benchmarks/             # 大規模モデルのベンチマーク（8M 状態）
├── packages/
│   └── emacs-codemirror/   # 再利用可能な Emacs キーバインド（CodeMirror 6）
├── server/
│   ├── index.mjs           #   API / SSE
│   ├── docker.mjs          #   コンテナ実行（Docker / Podman）・サンドボックス
│   ├── apalache.mjs        #   Apalache 引数・結果・ITF 解析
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

必要なもの: **Node.js 22.12+** と **Docker または Podman**（Java のインストールは不要です）。

```bash
npm install
npm run tools:fetch      # 固定ミラーの tla2tools.jar を取得（SHA-256 検証）
npm run docker:build     # Docker 用 tlaplus-pad-jre:17 イメージを作成
# または
npm run podman:build     # Podman 用 tlaplus-pad-jre:17 イメージを作成
npm run apalache:pull    # Apalache イメージを取得（Apalache を使う場合）
npm run dev
```

`tla2tools.jar` は Git リポジトリ／履歴に含まれません。`npm run setup` で JAR 取得と Docker イメージ作成をまとめて実行できます（Podman は `npm run tools:fetch && npm run podman:build`）。

JAR はプロジェクト管理の不変ミラー Release（`tools-tla2tools-v1.8.0-20261213`）から取得し、SHA-256 で検証します。上流 GitHub Release のアセットが差し替えられても CI は影響を受けません。別のミラーを使う場合は `TLA2TOOLS_URL` と `TLA2TOOLS_SHA256` を同時に指定してください。詳細は [`docs/tla-tools-source.md`](docs/tla-tools-source.md) を参照してください。

- UI: http://127.0.0.1:5173/
- API: http://127.0.0.1:8787/

本番ビルド:

```bash
npm run build
npm run server
# http://127.0.0.1:8787/
```

コンテナイメージが無い場合、API のヘルスチェックが失敗し、UI に「API 未接続」と表示されます。`npm run docker:build` または `npm run podman:build` を実行してください。

## Pad 本体を Docker / Podman で起動

API サーバーとフロントエンドもコンテナで動かせます。

```bash
npm run docker:up
# または
npm run podman:up
# http://127.0.0.1:8787/
```

停止は `npm run docker:down` / `npm run podman:down` です。

`scripts/docker-up.sh` が以下を行います。

- SHA-256 固定ミラーからの `tla2tools.jar` 取得と検証
- TLC 用 `tlaplus-pad-jre:17` イメージのビルド（`docker build` / `podman build`）
- `.env` にホスト側の `runtime/`、JAR パス、コンテナ API socket、エンジン種別を設定
- `docker compose` / `podman compose` / `podman-compose` で `up --build -d`

構成:

- `pad` コンテナ: Node API + ビルド済みフロント。`127.0.0.1:8787` のみ公開
- `socket-proxy` コンテナ: Docker 互換 API の必要エンドポイントだけを許可（Pad は直接 socket をマウントしない）
- TLC コンテナ: Pad から socket-proxy 経由で 1 実行ごとに起動
- `./runtime` と `./tools` を共有し、TLC コンテナにはホスト側パスを渡す

`PAD_ALLOWED_HOSTS` を変更すると、LAN 内のホスト名でもアクセスできます（既定は `127.0.0.1,localhost`）。

### Rootless Docker

Rootless Docker にも対応しています。Pad は rootless ソケットを検出し、コンテナをホストユーザーの namespace で実行します。

```bash
dockerd-rootless-setuptool.sh install --force
systemctl --user enable --now docker
export DOCKER_HOST="unix:///run/user/$(id -u)/docker.sock"
npm run docker:up
```

詳細は [`docs/rootless-docker.md`](docs/rootless-docker.md) を参照してください。CI でも rootless Docker を起動し、socket-proxy 経由の Compose smoke test と E2E 157 項目を実行しています。

### Rootless Podman

rootless Podman にも対応しています。`npm run podman:up` が Podman API socket の起動、JRE イメージのビルド、`.env` の更新、`podman-compose` での起動まで行います。

```bash
systemctl --user enable --now podman.socket
npm run podman:up
```

Pad コンテナ内の Docker CLI は Docker 互換 API クライアントとして socket-proxy 経由で Podman API に接続します。CI でも rootless Podman 上で smoke test と E2E 157 項目を実行しています。詳細と切替手順は [`docs/podman.md`](docs/podman.md) を参照してください。

**注意:** `socket-proxy` は Docker 互換 API の一部を制限しますが、コンテナ作成権限は残るため、Pad が侵害された場合の影響を完全には排除できません。信頼できるローカル環境でのみ使用し、インターネットへ直接公開しないでください。知人と共有する場合は SSH トンネルや Tailscale を利用してください。

## コンテナサンドボックス

`server/docker.mjs` がすべての JVM 実行を次の条件で起動します。

- `--network none`（ネットワーク遮断）
- `--read-only` + `/tmp` のみ tmpfs
- ワークスペースだけを `/work` に読み書き可能でマウント
- `tla2tools.jar` は読み取り専用でマウント
- `--user <host uid>:<host gid>`（root を使わない）
- `--cap-drop ALL` / `--security-opt no-new-privileges`
- `--memory` / `--memory-swap` / `--cpus` / `--pids-limit`
- タイムアウト時はコンテナを kill + rm -f で確実に停止
- サーバ起動時・終了時に `label=tlaplus-pad=1` の残存コンテナを掃除
- 実行ディレクトリのディスク使用量を監視し、上限超過で停止（既定 512MB）

ホストのシステム Java は一切使用しません。

## ブラウザ UI の使い方

1. 左のファイル一覧で `.tla` / `.cfg` を選択。**▶** が検証対象、**✓** が使用する設定
2. **補完 / Lint / ナビゲーション** — `Ctrl+Space`、`F12`、`Shift+F12`、アウトラインタブ
3. **検証実行** — `Ctrl+Enter`。TLC の統計・ログ・反例を表示
4. **トレース** — 反例の状態を `←/→` で移動。変更された変数を強調、「変更のみ」で差分だけ表示、遷移一覧から状態へ移動、`TLA+` ボタンで生成 TLA+ の該当行へ
5. **モデル** — cfg をフォーム編集して「適用」。定数や不変条件を変更して再実行
6. **履歴** — 過去の実行を再表示・再実行・復元・JSON 入出力。2 件を選択するとスナップショット／環境／オプション差分を比較
7. **オプション** — Simulation / DFS / カバレッジ / デッドロック検査 / 状態グラフ生成などを設定
8. **式の評価** — モデルタブで定数式や初期状態の変数を評価
9. **ZIP 入出力** — ZIP 内の `.tla` / `.cfg` を一括インポート、ワークスペース全体を ZIP エクスポート

![モデル設定](web/test/shot-model-editor.png)

### 診断位置のマッピング

PlusCal は TLC 実行前に TLA+ へ変換されますが、SANY / TLC の診断行番号は生成 TLA+ のものです。本ツールは変換前後を比較して、**元の PlusCal のラベル行**（例: `inc:`）へ逆引きして表示します。カバレッジ統計の行番号も同様に変換されます。

### 未解決モジュールの検出

`EXTENDS` しているモジュールが標準モジュールにもワークスペース内にも存在しない場合、ファイル一覧に ⚠ を表示し、診断タブに警告を出します。`MODULE` 名とファイル名の不一致も警告します。

### 式の評価・状態グラフ

- モデルタブの「式を評価」で、TLC の初期状態における式の値を確認できます（例: `1 + 2 * 3`, `Procs \cup {3}`, `total`）
- オプションの「状態グラフを生成」を有効にすると、TLC の DOT 出力を Graphviz（WASM）で SVG 表示します（BFS のみ）

![状態グラフ](web/test/shot-graph.png)


## Emacs キーバインド

「⚙ オプション」の「Emacs キーバインド」で切り替えられます（既定 ON、localStorage に保存）。

| キー | 動作 |
|---|---|
| `Ctrl-p` / `Ctrl-n` | 上 / 下へ移動（補完表示中は候補選択） |
| `Alt-p` / `Alt-n` | 上 / 下へ移動の代替キー（`Ctrl-N` がブラウザに奪われる場合用） |
| `Ctrl-b` / `Ctrl-f` | 左 / 右へ移動 |
| `Ctrl-a` / `Ctrl-e` | 行頭 / 行末へ |
| `Ctrl-k` | カーソルから行末まで kill（行末では改行、連続実行は連結） |
| `Ctrl-y` | kill ring から yank |
| `Ctrl-w` / `Alt-w` | 選択範囲（未選択時は単語）を kill / コピー |
| `Ctrl-d` / `Ctrl-h` | 前方 / 後方削除 |
| `Ctrl-o` / `Ctrl-t` | 行分割 / 文字入れ替え |
| `Ctrl-v` | ページ送り |
| `Ctrl-Shift-v` | システムクリップボードから貼り付け |
| `Alt-<` / `Alt->` | バッファ先頭 / 末尾 |
| `Ctrl-g` | 補完ポップアップを閉じる |

kill ring は全ファイルで共有され、`Ctrl-k` / `Ctrl-w` の内容を `Ctrl-y` で貼り付けられます。通常のクリップボードを使いたい場合は `Ctrl-Shift-v` を使用してください。

## アプリのショートカット

Emacs キーバインド以外の、このツール固有のショートカットです。

| キー | 動作 |
|---|---|
| `Ctrl/Cmd` + `Enter` | 検証実行（TLC） |
| `Ctrl/Cmd` + `Shift` + `P` | コマンドパレット |
| `Shift` + `Alt` + `F` | ドキュメント整形 |
| `Ctrl` + `Space` | コード補完を起動 |
| `F12` | 定義へジャンプ |
| `Shift` + `F12` | 参照検索 |
| `F2` | シンボル名の変更（ワークスペース内） |
| `Ctrl` + クリック | 定義へジャンプ |
| `Ctrl/Cmd` + `/` | コメント切替 |
| `Ctrl` + `Shift` + `[` / `]` | 折りたたみ / 解除 |
| `Ctrl/Cmd` + `Shift` + `F` | エディタ内検索 |
| `Ctrl/Cmd` + `Z` | 元に戻す |
| `Ctrl/Cmd` + `Shift` + `Z` | やり直し |
| `Tab` | インデント |
| `Esc` | 補完・検索を閉じる |

キーバインドが有効なのは **CodeMirror エディタ内にフォーカスがあるとき**です（仕様・設定・生成 TLA+）。ファイル一覧、ツールバー、モデルフォームの入力欄などでは通常のブラウザ動作になります。`Ctrl-n/p` は補完ポップアップ表示中のみ候補選択として働きます。

Emacs モードでは `Ctrl-f` は前進（forward-char）になるため、検索には既定の `Ctrl-Shift-F` またはコマンドパレットの「エディタ内検索」を使ってください。

コマンドパレット・整形・検索・定義ジャンプ・参照検索・リネームのキーは「⚙ オプション → キーバインド設定…」で変更できます。設定はブラウザに保存されます。

### パッケージとしての再利用

Emacs キーバインドは `packages/emacs-codemirror/` に独立した CodeMirror 6 パッケージとして切り出されています。React や TLA+ には依存しません。

```js
import { emacs } from '@tlaplus-pad/emacs-codemirror';
import { autocompleteAdapter } from '@tlaplus-pad/emacs-codemirror/autocomplete';

const extension = emacs({
  enabled: () => preferences.emacsMode,
  completion: autocompleteAdapter, // 任意
});
```

- kill ring は DOM 非依存（`KillRing`）で、全エディタ共有が既定
- `bindings` でキーの追加・上書き・無効化が可能
- 補完連携は任意のアダプタ（`{ isActive, next, prev, close }`）
- 詳細は `packages/emacs-codemirror/README.md`

テスト:

```bash
npm run test:package   # kill ring のユニットテスト
```

## バージョン表示

- ヘッダーのタイトル横に `v0.9.1` を常時表示
- 左上のロゴにホバー（またはフォーカス）すると、TLA+ Pad / TLA+ Tools / TLC build / コンテナエンジン・イメージをポップアップ表示
- **About** ボタンで、TLA+ Tools のビルド日時・git revision・JAR SHA-256、コンテナエンジン / イメージ ID、サンドボックス分離設定、SBOM、Node.js バージョンなどを表示

![About](web/test/shot-about.png)

## CLI

CLI も Docker / Podman 経由で実行します（ホスト Java 不使用）。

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
| GET | `/api/health` | jar / コンテナエンジン（docker / podman） / イメージ / サンドボックス状態 |
| POST | `/api/translate` | `{ files, main }` → 全 PlusCal の変換結果・診断 |
| POST | `/api/lint` | `{ files, main }` → SANY 診断・変換後 TLA+ |
| POST | `/api/verify` | `{ files, main, cfg, options }` → SSE でログ・結果を配信 |

`options`: `workers`, `timeoutSec`, `memoryMb`, `diskMb`, `mode` (`bfs` / `simulate` / `dfs`), `depth`, `simulations`, `dfidDepth`, `seed`, `coverageMin`, `maxSetSize`, `checkDeadlock`, `continueOnViolation`, `diffTrace`。

`/api/verify` のイベント: `status` / `log` / `translations` / `result`。`result` には `stats`, `trace`, `traceData`（構造化トレース）, `translated`, `outcome`, `exhaustive`, `conclusive`, `coverage`, `options`, `diagnostics` が含まれます。

## テスト

```bash
npm run test:e2e       # アプリ全体（要コンテナイメージ）
npm run test:unit      # サーバー / run bundle / Emacs パッケージ
npm run test:server    # line-map / parse / tlc-options のユニットテスト
npm run test:web       # run bundle（ハッシュ・比較・インポート）のテスト
npm run test:package   # kill ring のユニットテスト
```

Docker または Podman イメージのビルドが必要です（Apalache 検証には `npm run apalache:pull` も必要）。Playwright + システム Chrome で、補完・Lint・検証・反例・複数モジュール・スコープ考慮の定義ジャンプ・参照・アウトライン検索・コマンドパレット・整形・キーバインド変更・Apalache・バッチ検証・例題コース・デバッガー・REPL・LaTeX エクスポート・トレース探索・cfg フォーム・TLC オプション・大規模実行プリセット・カバレッジ・式の評価・状態グラフ・ZIP 入出力・リネーム・未解決モジュール・実行履歴・フォントサイズ・Emacs キーバインド・バージョン表示・永続化を確認します。Chrome の場所は `CHROME_PATH` で指定できます。

## 大規模モデル

BFS の到達状態数が大きい場合は「⚙ オプション → プリセット」で
**大規模 BFS（8M 規模）** を選んでください。

- 8 workers / heap 4096MB / timeout 1800s / disk 4096MB
- 状態グラフ生成は無効（巨大な DOT の描画を避けるため）
- ディスク使用量は 1 実行ごとに監視し、上限超過時は TLC を停止

リポジトリの `benchmarks/Large8M.tla` は 7,997,584 状態です。手元の
Ryzen 5 5600G / 78GiB RAM では 8 workers・heap 1〜2GB で約 11〜12 秒、
heap 8GB で約 6 秒、ピークメモリ約 1.8GiB でした（状態の小さいモデル）。
Pad の API（heap 4GB / timeout 1800s / disk 4GB）経由でも約 8.9 秒で完了しています。

ホストのサイジング、上限環境変数、専用ボリューム、トレース要約の詳細は
[`docs/large-models.md`](docs/large-models.md) を参照してください。

## 例題コース

ヘッダーの **▦ 例題コース** から、教科書レベルの 7 例題を読み込んで実行できます。

1. 状態と不変条件
2. 反例を読む
3. 相互排他（Peterson）
4. 食事する哲学者：デッドロック
5. 食事する哲学者：解決（資源順序）
6. ビザンチン将軍：背叛司令官
7. ビザンチン将軍：忠実司令官

各カードに「期待される結果」（エラーなし / 不変条件違反 / デッドロック）、学習トピック、完了状態を表示します。期待結果と実際の結果が一致すると進捗が保存され、「次のおすすめ」と「用語ミニ辞典」も利用できます。
詳細は [`docs/course.md`](docs/course.md) を参照してください。

## 注意事項

- API は `127.0.0.1` にのみバインドされます。
- Docker または Podman へのアクセス権が必要です。サンドボックスはコンテナ分離であり、TLC の仕様自体は信頼できない入力として扱ってください。
- 実行履歴はブラウザの IndexedDB に最大 20 件保存されます。
- cfg フォーム編集ではコメントや未知の行は保持されません。詳細設定はテキスト編集を使用してください。
- 複数モジュールで `EXTENDS` を使う場合、ファイル名と `MODULE` 名を一致させてください（インポート・リネーム時に自動調整）。

## SBOM

`npm run sbom` で SPDX SBOM を生成できます。GitHub Release 公開時には `sbom.spdx.json` が自動で添付されます。

## ロードマップ / 残課題

残作業は `TODO.md` と GitHub Issues で管理しています。

- TODO: https://github.com/hide5stm/tlaplus-pad/blob/main/TODO.md
- Issues: https://github.com/hide5stm/tlaplus-pad/issues

セキュリティ上の問題は GitHub Security Advisories から報告してください。

## ライセンス

TLA+ Pad の自作コードは **MIT License**（`LICENSE`）です。

第三者コンポーネントの一覧とライセンスは `THIRD_PARTY_NOTICES.md` / `THIRD_PARTY_NPM.md` を参照してください。

- TLA+ Tools（MIT）は Git リポジトリに同梱せず、`scripts/fetch-tla2tools.sh` で SHA-256 固定のプロジェクトミラーから取得します。
- Graphviz 16.1.3（EPL-2.0）は `@viz-js/viz` 経由で利用しています。
- Graphviz WASM には Expat 2.11.0（MIT）が含まれます。
- `packages/emacs-codemirror/` は独立した MIT ライセンスのパッケージです。

## 免責・非公式性

TLA+ Pad は TLA+ / PlusCal を扱う独立した非公式プロジェクトです。
TLA+ Foundation、TLA+ Tools プロジェクト、Microsoft、Linux Foundation とは提携・承認関係がありません。

TLA+ および TLA+ Tools の名称・著作権はそれぞれの権利者に帰属します。

## セキュリティと利用範囲

- **ローカル・単一ユーザー向け**です。インターネット上の一般向けサービスとして公開しないでください。
- API サーバーには認証機構がありません。既定では `127.0.0.1` にのみバインドされます。
- 知人と共有する場合は、SSH トンネルや Tailscale など、信頼できる経路を使用してください。
- コンテナ API socket をマウントする構成では、Pad コンテナがホストの Docker / Podman を操作できます。信頼できる環境でのみ実行してください。
- セキュリティ上の問題は GitHub の Security Advisories から報告してください（`SECURITY.md`）。
