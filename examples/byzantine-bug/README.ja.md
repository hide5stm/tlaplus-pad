# ビザンチン将軍：背叛司令官

司令官が将軍ごとに異なる命令を送ると合意が壊れることを見ます。

- 章: 06
- レベル: 中級
- 期待結果: `invariant-violation`
- ライセンス: MIT
- 出所分類: `unverified`

## 出所

ビザンチン将軍問題の合意違反を学ぶ 1 ラウンド教育用モデル。第三者コードとの網羅的な類似性監査は未実施です。

## モデルの制約・抽象化

1 ラウンドの口頭メッセージ抽象モデルです。中継・多数決からなる OM(m) アルゴリズム全体は含みません。

## 参考

- Leslie Lamport, Robert Shostak, Marshall Pease, The Byzantine Generals Problem, ACM TOPLAS 4(3), 1982

## ファイル

- `ByzantineGenerals.tla` — TLA+ モジュール
- `ByzantineBug.cfg` — TLC 設定
