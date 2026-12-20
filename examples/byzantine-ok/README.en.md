# Byzantine Generals: Loyal Commander

Confirm that all generals agree on the same order when the commander is loyal.

- Chapter: 07
- Level: Intermediate
- Expected outcome: `success`
- License: `MIT`
- Provenance: `unverified`

## Provenance

One-round educational model verifying the loyal-commander case. No exhaustive similarity audit against third-party code has been performed.

## Model limitations and abstractions

A one-round oral-message abstraction; signed messages and a complete agreement algorithm are not covered.

## References

- Leslie Lamport, Robert Shostak, Marshall Pease, The Byzantine Generals Problem, ACM TOPLAS 4(3), 1982

## Files

- `ByzantineGenerals.tla` — TLA+ module
- `ByzantineOk.cfg` — TLC configuration
