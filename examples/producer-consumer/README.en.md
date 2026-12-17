# 生産者と消費者 (English)

上限付きバッファで、個数が 0..BufferSize に収まり列の長さと一致することを確認します。

- Chapter: 10
- Level: 初級
- Expected outcome: `success`
- License: MIT
- Provenance: `unverified`

## Provenance

TLA+ Pad の並行処理教材としてリポジトリ内で新規作成した有界バッファモデル。第三者コードとの網羅的な類似性監査は未実施です。

## Model limitations / abstractions

バッファサイズ2・メッセージ値固定の教育用モデルです。ロックや待ち合わせ機構、公平性は抽象化しています。

## References

- Edsger W. Dijkstra, Cooperating Sequential Processes (EWD123, 1965/1968)

## Files

- `ProducerConsumer.tla` — TLA+ module
- `ProducerConsumer.cfg` — TLC configuration
