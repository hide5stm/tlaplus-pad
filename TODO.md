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

## v0.2.7（対応済み）

- [x] 反例トレースに状態遷移一覧（from → action → to）を追加
- [x] 「変更のみ」フィルタで遷移ごとの差分変数だけを表示
- [x] アクションから生成 TLA+ の該当行へジャンプ（履歴表示にも対応）
- [x] 生トレースにも遷移情報を生成し、JSON エクスポートに含める
- [x] 実行バンドル（spec / cfg / options / result / 環境）の JSON エクスポート・インポート
- [x] 実行履歴にスナップショットハッシュを保存・表示
- [x] 実行環境に TLA+ JAR SHA-256 と SBOM 名を記録し、About / 比較画面に表示
- [x] 2 実行の比較（判定・状態数・深さ・モード・環境・スナップショット・オプション／ファイル差分）
- [x] スナップショットハッシュと比較ロジックのユニットテスト
- [x] バージョン 0.2.7 / タグ / Release

## v0.2.8（対応済み）

- [x] 大規模実行プリセット（標準 / 大規模 BFS / Simulation / DFS）
- [x] heap 8192MB・timeout 3600s まで設定可能
- [x] 1 実行ごとのディスク上限（既定 1024MB、最大 4096MB）と超過停止
- [x] ディスク上限を UI / API / run bundle / 比較表示に追加
- [x] 大きな反例トレースを先頭・末尾に要約し、省略数を表示
- [x] 生トレースにも状態数上限を適用し、要約時の偽の遷移を防止
- [x] `trace.json` / DOT / TLC 出力サイズ上限を環境変数で管理
- [x] `docs/large-models.md` にサイジング・専用ボリューム・上限のガイド
- [x] 8M 状態ベンチマーク（7,997,584 states）を追加し、Pad 経由で実測
- [x] バージョン 0.2.8 / タグ / Release

## v0.2.9（対応済み）

- [x] LET・量化子・CHOOSE・集合内包・関数リテラルの字句スコープを解析
- [x] 定義ジャンプ／参照検索／F2 リネームをスコープ考慮に変更
- [x] 補完候補でスコープ内の引数・LET 定義・束縛変数を優先
- [x] アウトラインを種類別にグループ化し、検索と全体表示を追加
- [x] コマンドパレット（Ctrl+Shift+P）とコマンド実行
- [x] 空白・空行の文書整形、選択範囲整形、インデント操作
- [x] キーバインド設定モーダルとブラウザ保存
- [x] シンボル解析の差分キャッシュと大きいファイル向けデバウンス
- [x] 大きいファイルでは全文補完スキャンを省略
- [x] スコープ・整形・キーバインドのユニットテストと E2E 93 項目
- [x] バージョン 0.2.9 / タグ / Release

## v0.2.10（対応済み）

- [x] TLA+ Tools をプロジェクト管理の固定ミラー Release から取得
- [x] 上流 GitHub Release アセットの差し替えに依存しない CI
- [x] SHA-256 を単一の固定値として検証
- [x] `TLA2TOOLS_URL` / `TLA2TOOLS_SHA256` による別ミラー指定
- [x] ミラーは Git リポジトリ／履歴に含めない（Release asset のみ）
- [x] `THIRD_PARTY_NOTICES.md` と `docs/tla-tools-source.md` を更新
- [x] バージョン 0.2.10 / タグ / Release

## v0.2.11（対応済み）

- [x] GitHub Actions に rootless Docker ジョブを追加
- [x] Ubuntu 24.04 の AppArmor 制限を解除して rootlesskit を起動
- [x] rootless 判定を Docker と `/api/health` の両方で検証
- [x] socket-proxy 経由の Compose smoke test を実行
- [x] rootless Compose 上で E2E 93 項目を実行
- [x] 失敗時に Docker context / info / Compose logs / runtime を出力
- [x] `scripts/rootless-check.mjs` を追加
- [x] バージョン 0.2.11 / タグ / Release

## v0.3.0（対応済み）

- [x] Podman / Podman Compose での起動・停止スクリプト
- [x] `PAD_CONTAINER_ENGINE=podman` と rootless 判定
- [x] Podman API socket を socket-proxy 経由で利用
- [x] Podman 用にベースイメージを完全修飾名へ変更
- [x] `/api/health` と UI に Podman エンジン・バージョン・イメージを表示
- [x] 実行履歴・比較画面にコンテナエンジンを記録
- [x] bin/tla の Docker / Podman 自動選択
- [x] 現在の実行環境を rootless Podman へ切り替え、E2E 94 項目成功
- [x] docs/podman.md に起動・切替・互換性を記載
- [x] CI に rootless Podman ジョブを追加（smoke + E2E 94 項目）
- [x] バージョン 0.3.0 / タグ / Release

## v0.4.0（対応済み）

- [x] フォーマッタ v2（TLA+ 演算子本体・LET/IN・IF/THEN/ELSE・bullets・PlusCal）
- [x] `==` 周りの空白整形と選択範囲整形
- [x] Apalache v0.63.0 バックエンド（digest 固定イメージ）
- [x] Apalache の引数生成、結果分類、型診断、ITF トレース表示
- [x] Apalache プリセットと計算長オプション
- [x] バッチ検証モーダル（複数 `.cfg` / 対象 / オプションプロファイル）
- [x] バッチ結果マトリクスと個別結果表示、各ジョブの履歴保存
- [x] ユニットテスト（Apalache / ITF / フォーマッタ）と E2E 102 項目
- [x] バージョン 0.4.0 / タグ / Release

## v0.5.0（対応済み）

- [x] 教科書例題コース（7 章）と期待結果・学習トピック表示
- [x] 食事する哲学者（デッドロック / 資源順序で解決）の TLC モデル
- [x] ビザンチン将軍（背叛司令官 / 忠実司令官）の TLC モデル
- [x] コースモーダルから読み込み・読み込んで実行
- [x] サンプル切り替えにコース例題を追加
- [x] README / docs/course.md を追加
- [x] E2E 108 項目（新例題 4 件の API 検証とコース UI を含む）
- [x] バージョン 0.5.0 / タグ / Release

## v0.6.0（対応済み）

- [x] 例題コースの進捗管理（localStorage 保存・完了数・プログレスバー）
- [x] 期待結果と一致した場合のみ完了にする判定
- [x] 「次のおすすめ例題」表示
- [x] 用語ミニ辞典（状態・不変条件・反例・デッドロック・BFS・Simulation・DFS・Apalache・完全性）
- [x] 進捗リセットとリロード後の永続化
- [x] E2E 113 項目で進捗・永続化・リセットを検証
- [x] バージョン 0.6.0 / タグ / Release

## v0.7.0（対応済み）

- [x] TLC デバッガー（DAP クライアント・Unix socket ブリッジ・`--network none` 維持）
- [x] デバッガー UI（続行 / 次へ / ステップイン / ステップアウト / 変数スコープ / 出力 / 位置表示）
- [x] TLA+ REPL（`tlc2.REPL` セッション・対話入力・出力表示・終了）
- [x] LaTeX エクスポート（`tla2tex.TLA`・`.tex` ダウンロード・TeX 未導入時の警告）
- [x] サンドボックスイメージに netcat-openbsd を追加し、ライセンス表示を更新
- [x] `/api/repl/*` / `/api/debug/*` / `/api/export-latex` と UI ツールバー・コマンドパレット
- [x] E2E 118 項目で REPL・デバッガー・LaTeX エクスポートを検証
- [x] docs/tools.md を追加
- [x] バージョン 0.7.0 / タグ / Release

## v0.8.0（対応済み）

- [x] 例題の出所・ライセンス・参考・制約メタデータ（`EXAMPLE_METADATA`）とコース表示
- [x] `THIRD_PARTY_NOTICES.md` / `docs/course.md` に例題ライセンス方針と追加チェックリスト
- [x] 記号辞典を単一データソース化（補完・Hover・パレット・REPL 演習・変換で共用）
- [x] Hover の記号トークン検出を修正し、数学表記・意味・C/Python 対比・真理値表・使用例・関連記号・REPLで試すを表示
- [x] 記号パレット（カテゴリ別・検索・ASCII / Unicode 挿入・カーソル位置挿入）
- [x] Level 0 REPL 基礎演習 10 問（ヒント・正誤判定・次のおすすめ・独立進捗・リセット）
- [x] Unicode 演算子対応（ハイライト・補完・Hover・整形・ローカル Lint・TLC/PlusCal/REPL/LaTeX 正規化）
- [x] Unicode 表示モード（文書を変えない表示）と ASCII ↔ Unicode 変換コマンド
- [x] Unicode 自動入力オプション（`\/` → `∨`、コメント/文字列除外、Undo 対応）
- [x] E2E 150 項目で学習支援・Unicode・REPL 演習・例題メタデータを検証
- [x] docs/learning.md 追加、README / docs 更新
- [x] バージョン 0.8.0 / タグ / Release

## v0.8.1（対応済み）

- [x] `\AA` / `\EE` を時相量化演算子として独立項目化し、Unicode 変換表から除外
- [x] Unicode 変換表を固定 JAR で検証した演算子・別名だけに整理
- [x] `==== \* comment` などの終端行を変換対象外にし、PlusCal ブロック除外を明記
- [x] 食事する哲学者のフォーク数を 4 本に修正、例題の provenance を `unverified` として記録
- [x] メタデータ検証を MIT 固定からライセンス/出所の組み合わせ検証へ変更（CC BY 4.0 対応）
- [x] CHOOSE・C/Python 対比・`\subset`/`\supseteq`/`\equiv` の辞典説明を修正
- [x] REPL 演習の完了判定を新しい `(tla+)` プロンプト受信に変更し、タイムアウト/終了をエラー処理
- [x] REPL の集合結果を順序無視で比較し、体験型（experience）であることを明示
- [x] Hover をコメント・文字列内で抑止、Unicode 表示の大規模ファイル保護と制限を文書化
- [x] 回帰テスト追加（Web 33 / E2E 152）とドキュメント更新
- [x] バージョン 0.8.1 / タグ / Release

## v0.9.0（対応済み）

- [x] 例題・コース・REPL 演習・対比ガイドを `examples/` の外部ファイルへ移行
- [x] `examples/manifest.json` と例題ごとの `manifest.json` / `.tla` / `.cfg` / 日英 README / LICENSE を追加
- [x] `scripts/build-examples.mjs` で外部データを検証し `examples.generated.js` を生成
- [x] `samples.js` / `repl-lessons.js` を生成データ利用へ変更し既存エクスポートと保存キーを維持
- [x] C / PlusCal / TLA+ 対比ガイド（3例・外部 JSON・モーダル UI・コマンドパレット）
- [x] 状態機械・有界バッファ教材（SimpleCounter / TrafficLight / ProducerConsumer）を章 08〜10 に追加
- [x] コースを全10章に更新し、E2E・単体テスト・ドキュメント・README を更新
- [x] Docker アプリイメージのビルドに `examples/` を追加
- [x] 単体テスト（Server 35 / Web 35 / Emacs 5）と E2E 157 項目
- [x] バージョン 0.9.0 / タグ / Release

## v0.9.1（対応済み）

- [x] Unicode逆変換で `∀A` → `\A A`、`x∈S` → `x \in S` となるよう演算子境界を修正
- [x] `==== (* EOF *)` などブロックコメント付きモジュール終端行を保護
- [x] REPLタイムアウト時にセッションを終了し、遅延出力による後続実行の誤判定を防止
- [x] 集合内タプルの比較修正（`<< >>` の深さ計算）とテスト追加
- [x] 第三者/改変例題の author / sourceUrl / sourceRevision / modifications / attribution を必須化
- [x] 生成スクリプトの型・schemaVersion・参照ファイル・モジュール名一致検証を強化
- [x] `npm run examples:check` とCIチェックを追加
- [x] TrafficLight を `phase` による決定的6状態固定サイクルへ修正
- [x] C対比ガイドにデータ競合・同期・原子的アクションの注意を追加
- [x] 全例題の README.en.md を英語化、docs/course.md の10例題・ns/ew方向を修正
- [x] 単体テスト（Server 35 / Web 37 / Emacs 5）と E2E 157 項目
- [x] バージョン 0.9.1 / タグ / Release

## Backlog（GitHub Issues）

現在、未対応の Issue はありません。
