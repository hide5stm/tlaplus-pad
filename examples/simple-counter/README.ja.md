# 状態機械カウンタ

Inc / Dec の状態遷移と、値が 0..3 に収まる不変条件 TypeOK を確認します。

- 章: 08
- レベル: 入門
- 期待結果: `success`
- ライセンス: MIT
- 出所分類: `unverified`

## 出所

TLA+ Pad の状態機械教材としてリポジトリ内で新規作成したモデル。第三者コードとの網羅的な類似性監査は未実施です。

## モデルの制約・抽象化

値域を 0..3 に固定した教育用の有限状態機械です。公平性や活性（liveness）は扱いません。

## 参考

- Leslie Lamport, Specifying Systems (2002) — 状態機械と不変条件の基礎

## ファイル

- `SimpleCounter.tla` — TLA+ モジュール
- `SimpleCounter.cfg` — TLC 設定
