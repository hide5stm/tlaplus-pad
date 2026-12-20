# Reading a Counterexample

Open the shortest trace that violates an invariant and inspect the state where it breaks.

- Chapter: 02
- Level: Beginner
- Expected outcome: `invariant-violation`
- License: `MIT`
- Provenance: `unverified`

## Provenance

Educational example combining the Counter model with a deliberately violating configuration. No exhaustive similarity audit against third-party code has been performed.

## Model limitations and abstractions

The config intentionally violates the invariant total <= Max. The model structure is the same as Counter.

## References

- Leslie Lamport, Specifying Systems (2002) — Fundamentals of state machines and invariants

## Files

- `Counter.tla` — TLA+ module
- `CounterBug.cfg` — TLC configuration
