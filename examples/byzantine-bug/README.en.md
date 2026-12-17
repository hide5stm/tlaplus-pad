# ビザンチン将軍：背叛司令官 (English)

司令官が将軍ごとに異なる命令を送ると合意が壊れることを見ます。

- Chapter: 06
- Level: 中級
- Expected outcome: `invariant-violation`
- License: MIT
- Provenance: `unverified`

## Provenance

ビザンチン将軍問題の合意違反を学ぶ 1 ラウンド教育用モデル。第三者コードとの網羅的な類似性監査は未実施です。

## Model limitations / abstractions

1 ラウンドの口頭メッセージ抽象モデルです。中継・多数決からなる OM(m) アルゴリズム全体は含みません。

## References

- Leslie Lamport, Robert Shostak, Marshall Pease, The Byzantine Generals Problem, ACM TOPLAS 4(3), 1982

## Files

- `ByzantineGenerals.tla` — TLA+ module
- `ByzantineBug.cfg` — TLC configuration
