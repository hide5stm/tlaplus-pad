# Byzantine Generals: Traitorous Commander

See how agreement breaks when the commander sends different orders to different generals.

- Chapter: 06
- Level: Intermediate
- Expected outcome: `invariant-violation`
- License: `MIT`
- Provenance: `unverified`

## Provenance

One-round educational model for learning agreement failure in the Byzantine Generals Problem. No exhaustive similarity audit against third-party code has been performed.

## Model limitations and abstractions

A one-round oral-message abstraction. It does not include the full OM(m) relay/majority algorithm.

## References

- Leslie Lamport, Robert Shostak, Marshall Pease, The Byzantine Generals Problem, ACM TOPLAS 4(3), 1982

## Files

- `ByzantineGenerals.tla` — TLA+ module
- `ByzantineBug.cfg` — TLC configuration
