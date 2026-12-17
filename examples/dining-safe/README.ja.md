# 食事する哲学者：解決

フォークを番号順に取ることでデッドロックを防げることを確認します。

- 章: 05
- レベル: 中級
- 期待結果: `success`
- ライセンス: MIT
- 出所分類: `unverified`

## 出所

食事する哲学者の資源順序による解決策を学習用にリポジトリ内でモデル化。第三者コードとの網羅的な類似性監査は未実施です。

## モデルの制約・抽象化

4 人・4 本のフォークに限定した教育モデルです。飢餓（starvation）や公平性の詳細な検証は対象外です。

## 参考

- Edsger W. Dijkstra, Hierarchical Ordering of Sequential Processes, Acta Informatica 1, 1971

## ファイル

- `DiningPhilosophers.tla` — TLA+ モジュール
- `DiningSafe.cfg` — TLC 設定
