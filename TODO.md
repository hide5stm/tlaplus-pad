# TODO

## v0.2.2（対応済み）

- [x] Graphviz を 16.1.3 / EPL-2.0 として記載
- [x] Expat 2.11.0 と Emscripten SDK を notices に追加
- [x] `licenses/EPL-2.0.txt` に更新（EPL-1.0 を削除）
- [x] TLC / SANY / pcal / 式評価の異常終了を成功扱いしない
- [x] Docker コンテナをホスト UID/GID で実行
- [x] `tla2tools.jar` を 0644 で取得
- [x] `.env` を上書きしない
- [x] Node.js 要件を 22.12+ に修正
- [x] IPv6 Host ヘッダー対応
- [x] ZIP の対象外エントリを展開せずスキップ
- [x] app イメージにライセンス文書を同梱
- [x] GitHub Actions を commit SHA で固定
- [x] Docker Compose 構成の CI 検証
- [x] バージョン 0.2.2 / タグ / Release

## Backlog

GitHub Issues で管理中:

- [#9 Harden Docker socket access](https://github.com/hide5stm/tlaplus-pad/issues/9) — socket proxy / rootless Docker / socket-free mode
- [#10 Cancel queued jobs and harden semaphore release](https://github.com/hide5stm/tlaplus-pad/issues/10)
- [#11 Move ZIP extraction to a Web Worker](https://github.com/hide5stm/tlaplus-pad/issues/11)
- [#12 Collect complete license texts for published Docker images](https://github.com/hide5stm/tlaplus-pad/issues/12)
- [#13 Add multi-UID Docker Compose tests](https://github.com/hide5stm/tlaplus-pad/issues/13)
- [#14 Add CodeQL and automated SBOM](https://github.com/hide5stm/tlaplus-pad/issues/14)

その他の改善候補:

- v0.2.1 タグが最新の CI 修正コミットを指していることの再確認（v0.2.2 で確認済み）
- Dependabot の minor/patch 更新を定期的に取り込む
- Docker イメージを公開する場合の OCI ラベル・SBOM・ライセンスバンドル
- 大規模仕様向けの TLC ディスク quota / 専用ボリューム運用
