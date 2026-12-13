# TODO

## v0.2.2（対応済み）

- [x] Graphviz を 16.1.3 / EPL-2.0 として記載
- [x] Expat 2.11.0 と Emscripten SDK を notices に追加
- [x] `licenses/EPL-2.0.txt` に更新
- [x] TLC / SANY / pcal / 式評価の異常終了を成功扱いしない
- [x] Docker コンテナをホスト UID/GID で実行
- [x] `.env` を上書きしない
- [x] Node.js 要件を 22.12+ に修正
- [x] IPv6 Host ヘッダー対応
- [x] ZIP の対象外エントリを展開せずスキップ
- [x] GitHub Actions を commit SHA で固定
- [x] Docker Compose 構成の CI 検証

## v0.2.3（対応済み）

- [x] #9 Docker socket を socket-proxy 経由に変更（Pad コンテナは直接マウントしない）
- [x] #10 待機ジョブのキャンセル・キュー待機タイムアウト・Semaphore 解放の堅牢化
- [x] #11 ZIP 展開を Web Worker に移動
- [x] #12 Docker イメージに npm ライセンス全文を含める
- [x] #13 異なる UID/GID での Compose スモークテスト（CI マトリクス）
- [x] #14 CodeQL と SBOM 自動添付ワークフロー
- [x] バージョン 0.2.3 / タグ / Release

Issues #9〜#14 は v0.2.3 でクローズ済みです。

## v0.2.4（対応済み）

- [x] Rootless Docker 対応（ソケット検出・UID/GID 0・専用 compose 設定）
- [x] `docs/rootless-docker.md` と切替手順を追加
- [x] rootless 環境で compose スモーク / E2E 65 項目を確認

## Backlog

- Rootless Docker を CI で自動検証（GitHub-hosted runner 向け）
- Docker socket を完全に排除する構成（dedicated runner / socket-free mode）
- Docker イメージの一般配布（GHCR/Docker Hub）と OCI ラベル・SBOM の整備
- 大規模仕様向けの TLC ディスク quota / 専用ボリューム運用
- 定期的な Dependabot minor/patch 更新の取り込み
- 追加の E2E: 大規模 ZIP、ネットワーク遮断、タイムアウト中断

過去の Issue 履歴は GitHub の Issues（#9–#14）を参照してください。
