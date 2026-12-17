# 食事する哲学者：デッドロック

全員が左のフォークを取ったまま待つデッドロックを検出します。

- 章: 04
- レベル: 初級
- 期待結果: `deadlock`
- ライセンス: MIT
- 出所分類: `unverified`

## 出所

食事する哲学者の問題をデッドロック学習用にリポジトリ内で TLA+ モデル化。第三者コードとの網羅的な類似性監査は未実施です。

## モデルの制約・抽象化

4 人の哲学者と 4 本のフォークを前提にした小さな教育モデルです。取得順序を固定しない場合のデッドロックを示します。

## 参考

- Edsger W. Dijkstra, Hierarchical Ordering of Sequential Processes, Acta Informatica 1, 1971

## ファイル

- `DiningPhilosophers.tla` — TLA+ モジュール
- `DiningBug.cfg` — TLC 設定
