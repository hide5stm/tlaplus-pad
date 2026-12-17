# 状態機械カウンタ (English)

Inc / Dec の状態遷移と、値が 0..3 に収まる不変条件 TypeOK を確認します。

- Chapter: 08
- Level: 入門
- Expected outcome: `success`
- License: MIT
- Provenance: `unverified`

## Provenance

TLA+ Pad の状態機械教材としてリポジトリ内で新規作成したモデル。第三者コードとの網羅的な類似性監査は未実施です。

## Model limitations / abstractions

値域を 0..3 に固定した教育用の有限状態機械です。公平性や活性（liveness）は扱いません。

## References

- Leslie Lamport, Specifying Systems (2002) — 状態機械と不変条件の基礎

## Files

- `SimpleCounter.tla` — TLA+ module
- `SimpleCounter.cfg` — TLC configuration
