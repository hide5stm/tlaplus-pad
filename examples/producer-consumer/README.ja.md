# 生産者と消費者

上限付きバッファで、個数が 0..BufferSize に収まり列の長さと一致することを確認します。

- 章: 10
- レベル: 初級
- 期待結果: `success`
- ライセンス: MIT
- 出所分類: `unverified`

## 出所

TLA+ Pad の並行処理教材としてリポジトリ内で新規作成した有界バッファモデル。第三者コードとの網羅的な類似性監査は未実施です。

## モデルの制約・抽象化

バッファサイズ2・メッセージ値固定の教育用モデルです。ロックや待ち合わせ機構、公平性は抽象化しています。

## 参考

- Edsger W. Dijkstra, Cooperating Sequential Processes (EWD123, 1965/1968)

## ファイル

- `ProducerConsumer.tla` — TLA+ モジュール
- `ProducerConsumer.cfg` — TLC 設定
