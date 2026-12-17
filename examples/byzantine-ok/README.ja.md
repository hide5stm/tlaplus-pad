# ビザンチン将軍：忠実司令官

忠実な司令官なら全員が同じ命令に合意することを確認します。

- 章: 07
- レベル: 中級
- 期待結果: `success`
- ライセンス: MIT
- 出所分類: `unverified`

## 出所

忠実な司令官のケースを確認する 1 ラウンド教育用モデル。第三者コードとの網羅的な類似性監査は未実施です。

## モデルの制約・抽象化

1 ラウンドの口頭メッセージ抽象モデルであり、署名付きメッセージや完全な合意アルゴリズムは扱いません。

## 参考

- Leslie Lamport, Robert Shostak, Marshall Pease, The Byzantine Generals Problem, ACM TOPLAS 4(3), 1982

## ファイル

- `ByzantineGenerals.tla` — TLA+ モジュール
- `ByzantineOk.cfg` — TLC 設定
