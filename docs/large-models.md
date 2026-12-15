# 大規模 TLA+ モデルの実行

TLC の BFS は、到達した全状態の指紋（fingerprint）をメモリに保持します。
そのため大規模モデルでは、**状態数 × 1 状態あたりのサイズ**がメモリ使用量の
主要因になります。TLA+ Pad は 1 回の検証を独立した Docker / Podman コンテナで実行し、
CPU・メモリ・ディスク・出力・トレース表示をそれぞれ制限します。

## 8M 状態の実測例

リポジトリの [`benchmarks/Large8M.tla`](../benchmarks/Large8M.tla) は
7,997,584 個の到達状態を持ちます。2026-12-14 に次のホストで実測しました。

- AMD Ryzen 5 5600G（12 スレッド）
- 78 GiB RAM
- rootless Docker / TLA+ Tools v1.8.0

| JVM heap | workers | 時間 | コンテナのピークメモリ |
|---|---|---|---|
| 1 GiB | 8 | 約 12 秒 | 約 0.6 GiB |
| 2 GiB | 8 | 約 11 秒 | 約 1.0 GiB |
| 8 GiB | 8 | 約 6 秒 | 約 1.8 GiB |

このモデルは状態が小さいため、8M 状態でも余裕があります。
集合・関数・シーケンスを多く含む状態では 1 状態あたりのコストが増えるので、
以下の目安よりも多めに確保してください。

Pad を起動した状態で、次のコマンドでも再測定できます。

```bash
npm run bench:8m
```

## サイジングの目安

| 到達状態数 | heap の目安 | ホスト RAM の目安 | timeout の目安 |
|---|---|---|---|
| 〜100 万 | 512MB〜1GB | 4〜8GB | 60〜300 秒 |
| 〜800 万 | 2〜8GB | 16GB | 300〜1800 秒 |
| 〜5000 万 | 8〜32GB | 64GB 以上 | 1800〜7200 秒 |
| 1 億以上 | 32GB 以上 | 128GB 以上 | 数時間〜 |

最初から最大値を割り当てる必要はありません。小さな定数・深さでパイロット
実行し、TLC の `states generated` / `distinct states found` と実行時間を見て
から本番の資源を決めるのが安全です。

## UI のプリセット

「⚙ オプション → プリセット」から次を選べます。

| プリセット | 内容 |
|---|---|
| 標準 | 2 workers / heap 1024MB / timeout 60s / disk 1024MB |
| 大規模 BFS（8M 規模） | 8 workers / heap 4096MB / timeout 1800s / disk 4096MB |
| Simulation 10,000 | 8 workers / heap 2048MB / 10,000 traces / depth 100 |
| DFS 深さ 50 | 4 workers / heap 2048MB / `-dfid 50` |

大規模 BFS では状態グラフ生成を無効にしています。巨大な DOT は
ブラウザ側の描画コストも大きいためです。

## 実行上限の変更

上限は Pad コンテナの環境変数で設定します（`docker-compose.yml` / `.env`）。

| 変数 | 既定値 | 意味 |
|---|---|---|
| `TLC_MAX_MEMORY_MB` | 8192 | `-Xmx` の上限 |
| `TLC_MAX_TIMEOUT_SEC` | 3600 | 1 実行の timeout 上限 |
| `TLC_MAX_DISK_MB` | 4096 | 1 実行の runtime ディスク上限 |
| `TLC_DEFAULT_DISK_MB` | 1024 | UI のディスク上限の初期値 |
| `TLC_MAX_TRACE_STATES` | 5000 | ブラウザへ送るトレース状態数の上限 |
| `TLC_MAX_TRACE_FILE_MB` | 8 | 読み込む `trace.json` の上限 |
| `TLC_MAX_GRAPH_MB` | 2 | 状態グラフ DOT の上限 |
| `TLC_MAX_OUTPUT_MB` | 16 | 保持する TLC 出力の上限 |

値を変えたら Pad コンテナを作り直します。

```bash
docker compose up -d --force-recreate pad     # Docker の場合
podman-compose up -d --force-recreate pad     # Podman の場合
curl -s http://127.0.0.1:8787/api/health | jq .limits
```

UI の About とオプションバーにも、現在の実効上限が表示されます。

## ディスク quota と専用ボリューム

TLC の状態探索そのものは主にメモリを使いますが、次は `runtime/` に書き込まれます。

- 検証用のコピー（`.tla` / `.cfg`）
- `-dumpTrace json` の反例トレース
- `-dump dot` の状態グラフ
- TLC の作業ファイル

1 実行ごとにディスク使用量を 3 秒間隔で監視し、`TLC_MAX_DISK_MB` を超えると
コンテナを停止して「リソース上限」として報告します。さらにコンテナ内の
1 ファイルサイズにも同じ上限を設定しています。

大規模モデルを継続的に実行する場合は、`runtime/` を専用の SSD ボリュームに
置いてください。たとえば `/home/hide/tla-runtime` を使う場合:

```bash
mkdir -p /home/hide/tla-runtime
# .env
PAD_HOST_RUNTIME_DIR=/home/hide/tla-runtime
TLC_MAX_DISK_MB=16384
TLC_DEFAULT_DISK_MB=4096
```

`docker-compose.yml` の `./runtime:/app/runtime` を専用パスの bind mount に
変更しても同じです。ホストの残り容量は `df -h` で確認してください。

## 大きなトレースの扱い

反例そのものは通常そこまで長くありませんが、深い探索では数万状態になる
ことがあります。Pad は次のようにブラウザのメモリを守ります。

- トレースが `TLC_MAX_TRACE_STATES` を超える場合、先頭と末尾を残して要約し、
  「N 状態を省略」と表示します。
- `trace.json` が `TLC_MAX_TRACE_FILE_MB` を超える場合は読み込みません。
- TLC 出力は `TLC_MAX_OUTPUT_MB` で打ち切ります。
- 状態グラフは `TLC_MAX_GRAPH_MB` を超えると生成を省略します。

要約されたトレースでも、表示中の状態間の遷移・変数差分・生成 TLA+ への
ジャンプは利用できます。JSON エクスポートにも `summarized` /
`totalStates` / `omittedStates` が含まれます。

## Simulation を先に使う

状態空間が大きすぎて BFS が現実的でない場合は、まず Simulation を使います。

- 10,000 traces / depth 100 程度で、プロパティ違反の傾向を確認
- 見つかった反例は通常のトレースとして解析可能
- 網羅的な証明ではないため、結果カードには「Simulation（サンプリング）」と表示

BFS による完全探索は、Simulation で問題の当たりを付けた後、状態数を
見積もってから実行するのが効率的です。

## 注意

- TLC の状態数は「到達可能な全状態」です。仕様の変数を増やすと急激に
  増えるため、まず小さい定数で確認してください。
- JVM heap を増やすとコンテナのメモリ上限も連動して増えます。ホストの
  空きメモリと他のコンテナを確認してください。
- TLC は指紋衝突の確率を出力します。大規模実行ではログの
  `Estimates of the probability...` も確認してください。
