# Mutual Exclusion (Peterson)

Check mutual exclusion for 2 processes and experience a safety proof with TLC.

- Chapter: 03
- Level: Introductory
- Expected outcome: `success`
- License: `MIT`
- Provenance: `unverified`

## Provenance

Peterson's algorithm modeled in this repository for PlusCal education. No exhaustive similarity audit against third-party code has been performed.

## Model limitations and abstractions

Restricted to 2 processes (Procs = {0, 1}). Implementation memory models and weak memory ordering are not covered.

## References

- Gary L. Peterson, Myths About the Mutual Exclusion Problem, Information Processing Letters 12(3), 1981

## Files

- `Peterson.tla` — TLA+ module
- `Peterson.cfg` — TLC configuration
