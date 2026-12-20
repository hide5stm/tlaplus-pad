# Dining Philosophers: Deadlock

Detect a deadlock where every philosopher holds the left fork and waits for the right.

- Chapter: 04
- Level: Introductory
- Expected outcome: `deadlock`
- License: `MIT`
- Provenance: `unverified`

## Provenance

Dining Philosophers problem modeled in TLA+ in this repository for learning deadlocks. No exhaustive similarity audit against third-party code has been performed.

## Model limitations and abstractions

A small educational model with 4 philosophers and 4 forks. It demonstrates deadlock when fork acquisition order is not fixed.

## References

- Edsger W. Dijkstra, Hierarchical Ordering of Sequential Processes, Acta Informatica 1, 1971

## Files

- `DiningPhilosophers.tla` — TLA+ module
- `DiningBug.cfg` — TLC configuration
