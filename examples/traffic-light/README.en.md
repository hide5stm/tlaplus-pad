# Traffic-Light Safety

Check with state transitions and an invariant that two directions are never green or yellow at the same time.

- Chapter: 09
- Level: Introductory
- Expected outcome: `success`
- License: `MIT`
- Provenance: `unverified`

## Provenance

Traffic-light model newly created in this repository as a TLA+ Pad state-machine lesson. No exhaustive similarity audit against third-party code has been performed.

## Model limitations and abstractions

An educational two-direction traffic light with a fixed 6-state cycle. Pedestrian signals, timing constraints and fail-safe fault handling are not covered.

## References

- Leslie Lamport, Specifying Systems (2002) — Fundamentals of state transitions and safety

## Files

- `TrafficLight.tla` — TLA+ module
- `TrafficLight.cfg` — TLC configuration
