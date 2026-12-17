# 反例を読む (English)

不変条件違反の最短トレースを開き、どの状態で壊れたかを見ます。

- Chapter: 02
- Level: 入門
- Expected outcome: `invariant-violation`
- License: MIT
- Provenance: `unverified`

## Provenance

Counter と同じモデルに違反設定を組み合わせた教育用例題。第三者コードとの網羅的な類似性監査は未実施です。

## Model limitations / abstractions

不変条件 total <= Max を意図的に破る設定です。モデルの構造自体は Counter と同じです。

## References

- Leslie Lamport, Specifying Systems (2002) — 状態機械・不変条件の基礎

## Files

- `Counter.tla` — TLA+ module
- `CounterBug.cfg` — TLC configuration
