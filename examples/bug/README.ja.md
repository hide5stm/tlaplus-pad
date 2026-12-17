# 反例を読む

不変条件違反の最短トレースを開き、どの状態で壊れたかを見ます。

- 章: 02
- レベル: 入門
- 期待結果: `invariant-violation`
- ライセンス: MIT
- 出所分類: `unverified`

## 出所

Counter と同じモデルに違反設定を組み合わせた教育用例題。第三者コードとの網羅的な類似性監査は未実施です。

## モデルの制約・抽象化

不変条件 total <= Max を意図的に破る設定です。モデルの構造自体は Counter と同じです。

## 参考

- Leslie Lamport, Specifying Systems (2002) — 状態機械・不変条件の基礎

## ファイル

- `Counter.tla` — TLA+ モジュール
- `CounterBug.cfg` — TLC 設定
