# 状態と不変条件

TLC が状態を列挙し、不変条件を検査する流れを確認します。

- 章: 01
- レベル: 入門
- 期待結果: `success`
- ライセンス: MIT
- 出所分類: `unverified`

## 出所

TLA+ Pad の教育用にリポジトリ内で作成されたカウンタモデル。第三者コードとの網羅的な類似性監査は未実施です。

## モデルの制約・抽象化

2 プロセスの単純化モデルです。Procs と Max は設定で制限します。

## 参考

- Leslie Lamport, Specifying Systems (2002) — 状態機械・不変条件の基礎

## ファイル

- `Counter.tla` — TLA+ モジュール
- `Counter.cfg` — TLC 設定
