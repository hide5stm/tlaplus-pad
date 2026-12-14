# TODO

## v0.2.2（対応済み）

- [x] Graphviz を 16.1.3 / EPL-2.0 として記載
- [x] Expat 2.11.0 と Emscripten SDK を notices に追加
- [x] TLC / SANY / pcal / 式評価の異常終了を成功扱いしない
- [x] Docker コンテナをホスト UID/GID で実行
- [x] `.env` を上書きしない / Node.js 22.12+ / IPv6 Host
- [x] ZIP の対象外エントリを展開せずスキップ
- [x] GitHub Actions を commit SHA で固定 / Compose CI

## v0.2.3（対応済み）

- [x] socket-proxy 経由の Docker API 制限
- [x] 待機ジョブのキャンセル / キュー待機タイムアウト / Semaphore 解放
- [x] ZIP 展開の Web Worker 化
- [x] イメージへの npm ライセンス全文同梱
- [x] UID/GID 1001・1234 の CI マトリクス
- [x] CodeQL / SBOM 自動添付

## v0.2.4（対応済み）

- [x] Rootless Docker 対応
- [x] `docs/rootless-docker.md` と切替手順
- [x] rootless 環境で E2E 65 項目成功

## v0.2.5（対応済み）

- [x] R-01 Docker health/About に cgroup v2 / driver を表示
- [x] R-02 rootful/rootless 切替手順を `docs/rootless-docker.md` に追記
- [x] R-03 Docker モード検出失敗をキャッシュせずエラー化
- [x] R-04 CLI (`bin/tla`) の rootless 対応
- [x] NEW-01 BFS / Simulation / DFS を結果カードに明示
- [x] NEW-02 abort を失敗扱いに追加（TLC / SANY / pcal / 式評価）
- [x] NEW-03 既存 JAR のパーミッションも 0644 に修正
- [x] BUG-06 Semaphore の例外時解放テスト
- [x] BUG-07 コンテナ削除完了を待ってから結果を返す
- [x] バージョン 0.2.5 / タグ / Release

## v0.2.6（対応済み）

- [x] 検証結果を全状態探索 / Simulation / DFS / 反例 / 中断 / リソース上限に分類
- [x] 結果カードに分類バッジと「完全性なし」の注意を表示
- [x] 反例トレースの JSON エクスポート
- [x] 実行履歴に Pad / TLA+ Tools / TLC / Docker イメージ / rootless / cgroup を記録
- [x] 履歴画面に rootful/rootless を表示
- [x] バージョン 0.2.6 / タグ / Release
- [x] 上流 JAR の差し替えに備え、既知の複数 SHA-256 を許容

## Backlog（GitHub Issues）

- [#15 Verification result semantics and trace analysis](https://github.com/hide5stm/tlaplus-pad/issues/15)
- [#16 Large TLA+ specifications and resource governance](https://github.com/hide5stm/tlaplus-pad/issues/16)
- [#17 Reproducibility and run export/import](https://github.com/hide5stm/tlaplus-pad/issues/17)
- [#18 Editor UX: scoped navigation, formatting, command palette](https://github.com/hide5stm/tlaplus-pad/issues/18)
- [#19 Rootless Docker CI coverage](https://github.com/hide5stm/tlaplus-pad/issues/19)
- [#20 Use an immutable source for TLA+ Tools](https://github.com/hide5stm/tlaplus-pad/issues/20)
