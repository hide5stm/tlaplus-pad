# 信号機の安全性 (English)

2方向の信号機が同時に青・黄にならない安全性を、状態遷移と不変条件で確認します。

- Chapter: 09
- Level: 初級
- Expected outcome: `success`
- License: MIT
- Provenance: `unverified`

## Provenance

TLA+ Pad の状態機械教材としてリポジトリ内で新規作成した信号機モデル。第三者コードとの網羅的な類似性監査は未実施です。

## Model limitations / abstractions

2方向・固定サイクルの教育用信号機です。歩行者信号、時間制約、故障時のフェイルセーフは扱いません。

## References

- Leslie Lamport, Specifying Systems (2002) — 状態遷移と安全性の基礎

## Files

- `TrafficLight.tla` — TLA+ module
- `TrafficLight.cfg` — TLC configuration
