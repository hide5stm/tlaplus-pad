# State-Machine Counter

Check the Inc / Dec state transitions and the invariant TypeOK keeping the value within 0..3.

- Chapter: 08
- Level: Beginner
- Expected outcome: `success`
- License: `MIT`
- Provenance: `unverified`

## Provenance

Model newly created in this repository as a TLA+ Pad state-machine lesson. No exhaustive similarity audit against third-party code has been performed.

## Model limitations and abstractions

An educational finite state machine with values fixed to 0..3. Fairness and liveness are not covered.

## References

- Leslie Lamport, Specifying Systems (2002) — Fundamentals of state machines and invariants

## Files

- `SimpleCounter.tla` — TLA+ module
- `SimpleCounter.cfg` — TLC configuration
