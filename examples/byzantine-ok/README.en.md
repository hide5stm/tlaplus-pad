# ビザンチン将軍：忠実司令官 (English)

忠実な司令官なら全員が同じ命令に合意することを確認します。

- Chapter: 07
- Level: 中級
- Expected outcome: `success`
- License: MIT
- Provenance: `unverified`

## Provenance

忠実な司令官のケースを確認する 1 ラウンド教育用モデル。第三者コードとの網羅的な類似性監査は未実施です。

## Model limitations / abstractions

1 ラウンドの口頭メッセージ抽象モデルであり、署名付きメッセージや完全な合意アルゴリズムは扱いません。

## References

- Leslie Lamport, Robert Shostak, Marshall Pease, The Byzantine Generals Problem, ACM TOPLAS 4(3), 1982

## Files

- `ByzantineGenerals.tla` — TLA+ module
- `ByzantineOk.cfg` — TLC configuration
