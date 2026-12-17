# 食事する哲学者：デッドロック (English)

全員が左のフォークを取ったまま待つデッドロックを検出します。

- Chapter: 04
- Level: 初級
- Expected outcome: `deadlock`
- License: MIT
- Provenance: `unverified`

## Provenance

食事する哲学者の問題をデッドロック学習用にリポジトリ内で TLA+ モデル化。第三者コードとの網羅的な類似性監査は未実施です。

## Model limitations / abstractions

4 人の哲学者と 4 本のフォークを前提にした小さな教育モデルです。取得順序を固定しない場合のデッドロックを示します。

## References

- Edsger W. Dijkstra, Hierarchical Ordering of Sequential Processes, Acta Informatica 1, 1971

## Files

- `DiningPhilosophers.tla` — TLA+ module
- `DiningBug.cfg` — TLC configuration
