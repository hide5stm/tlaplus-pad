# 食事する哲学者：解決 (English)

フォークを番号順に取ることでデッドロックを防げることを確認します。

- Chapter: 05
- Level: 中級
- Expected outcome: `success`
- License: MIT
- Provenance: `unverified`

## Provenance

食事する哲学者の資源順序による解決策を学習用にリポジトリ内でモデル化。第三者コードとの網羅的な類似性監査は未実施です。

## Model limitations / abstractions

4 人・4 本のフォークに限定した教育モデルです。飢餓（starvation）や公平性の詳細な検証は対象外です。

## References

- Edsger W. Dijkstra, Hierarchical Ordering of Sequential Processes, Acta Informatica 1, 1971

## Files

- `DiningPhilosophers.tla` — TLA+ module
- `DiningSafe.cfg` — TLC configuration
