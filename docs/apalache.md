# Apalache バックエンド

TLA+ Pad は TLC に加えて [Apalache](https://apalache-mc.org/) を検証バックエンドとして
選択できます。Apalache は SMT ソルバー（Z3）を使った**有界シンボリックモデル検査**で、
指定した計算長までの遷移を探索します。

## セットアップ

Apalache は公式コンテナイメージを **registry digest で固定**して利用します。

```text
ghcr.io/apalache-mc/apalache@sha256:b8515bd9200e0824e7cbe55bd0137ec70a4be3a59e3749a5584afa761ffb548b
```

- Apalache: `v0.63.0`
- License: Apache-2.0（`licenses/Apache-2.0.txt`）
- ホスト Java / Apalache のインストールは不要

イメージを取得します。

```bash
npm run apalache:pull
```

現在 `.env` の `PAD_CONTAINER_ENGINE` に応じて Docker / Podman から pull します。
`TLA_APALACHE_IMAGE` で別の互換イメージを指定することもできます。

## 使い方

1. 「⚙ オプション」→「検証エンジン」で **Apalache（有界シンボリック）** を選択
2. 「計算長」を設定（既定 10、1〜1000）
3. 検証実行

プリセット **Apalache（有界・長さ 10）** では heap 4096MB / timeout 600s /
計算長 10 を設定します。Apalache の JVM にはコンテナメモリから 512MB を残した
ヒープを渡し、残りを JVM オーバーヘッドと Z3 に使います。

### 型注釈が必要です

Apalache の型チェッカー Snowcat は、`CONSTANT` と `VARIABLE` に
`@type` 注釈を要求します。TLC 向けの型注釈なし仕様は `analysis-failed` として
診断が表示されます。

```tla
---- MODULE Spec ----
EXTENDS Integers

CONSTANT
  \* @type: Int;
  Max

VARIABLE
  \* @type: Int;
  x

Init == x = 0
Next == x' = x + 1
Inv == x <= Max
====
```

```cfg
INIT Init
NEXT Next
INVARIANT Inv
CONSTANT Max = 2
```

PlusCal は検証前に TLC 向けと同じく自動で TLA+ へ変換されます。
ただし生成された PlusCal の変数には型注釈がないため、PlusCal を使う場合は
追加の型注釈が必要になる場合があります。

## 結果の分類

- **Apalache（有界・長さ上限）** — 指定した計算長までエラーなし。
  無制限の証明ではないため、結果カードに注意を表示します。
- **不変条件違反 / デッドロック** — 反例を検出。
  ITF トレースを読み込み、通常のトレースエクスプローラで状態と変数差分を表示します。
- **解析失敗** — 型注釈不足・構文エラー・設定エラーなど。ファイル・行・列つきで表示。
- **タイムアウト / 中断 / リソース上限** — TLC と同様に分類します。

## TLC との使い分け

| | TLC | Apalache |
|---|---|---|
| 方式 | 明示的状態探索 | 有界シンボリック検査（SMT/Z3） |
| 完全性 | BFS は全状態探索 | 指定長までの有界検査 |
| 型注釈 | 不要 | `@type` が必須 |
| 得意分野 | 小〜中規模の有限状態 | 大きなパラメータ・深い遷移の探索 |
| 反例 | 状態遷移トレース | ITF トレース |

大規模モデルでは Apalache のほうが有利な場合がありますが、常に TLC より速いわけでは
ありません。アプリのサイズや仕様に応じて両方を試してください。

## サンドボックス

TLC と同じ制限で実行されます。

- ネットワーク遮断（`--network none`）
- 読み取り専用 rootfs + `/tmp` tmpfs（Z3 のネイティブライブラリ展開のため `exec` を許可）
- `--cap-drop ALL` / `no-new-privileges`
- メモリ / CPU / PID / ファイルサイズ / ディスク使用量の上限
- ワークスペースのみ `/work` にマウント
- タイムアウト・中断時にコンテナを停止
