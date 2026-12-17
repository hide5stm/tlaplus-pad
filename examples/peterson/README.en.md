# 相互排他 (English)

2 プロセスの相互排他を検査し、安全性の証明を体験します。

- Chapter: 03
- Level: 初級
- Expected outcome: `success`
- License: MIT
- Provenance: `unverified`

## Provenance

Peterson のアルゴリズムを PlusCal 教育用にリポジトリ内でモデル化。第三者コードとの網羅的な類似性監査は未実施です。

## Model limitations / abstractions

2 プロセス（Procs = {0, 1}）に限定しています。実装上のメモリモデルや弱いメモリ順序は扱いません。

## References

- Gary L. Peterson, Myths About the Mutual Exclusion Problem, Information Processing Letters 12(3), 1981

## Files

- `Peterson.tla` — TLA+ module
- `Peterson.cfg` — TLC configuration
