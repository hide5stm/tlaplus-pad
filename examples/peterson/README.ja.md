# 相互排他

2 プロセスの相互排他を検査し、安全性の証明を体験します。

- 章: 03
- レベル: 初級
- 期待結果: `success`
- ライセンス: MIT
- 出所分類: `unverified`

## 出所

Peterson のアルゴリズムを PlusCal 教育用にリポジトリ内でモデル化。第三者コードとの網羅的な類似性監査は未実施です。

## モデルの制約・抽象化

2 プロセス（Procs = {0, 1}）に限定しています。実装上のメモリモデルや弱いメモリ順序は扱いません。

## 参考

- Gary L. Peterson, Myths About the Mutual Exclusion Problem, Information Processing Letters 12(3), 1981

## ファイル

- `Peterson.tla` — TLA+ モジュール
- `Peterson.cfg` — TLC 設定
