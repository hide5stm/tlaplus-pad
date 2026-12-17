# 状態と不変条件 (English)

TLC が状態を列挙し、不変条件を検査する流れを確認します。

- Chapter: 01
- Level: 入門
- Expected outcome: `success`
- License: MIT
- Provenance: `unverified`

## Provenance

TLA+ Pad の教育用にリポジトリ内で作成されたカウンタモデル。第三者コードとの網羅的な類似性監査は未実施です。

## Model limitations / abstractions

2 プロセスの単純化モデルです。Procs と Max は設定で制限します。

## References

- Leslie Lamport, Specifying Systems (2002) — 状態機械・不変条件の基礎

## Files

- `Counter.tla` — TLA+ module
- `Counter.cfg` — TLC configuration
