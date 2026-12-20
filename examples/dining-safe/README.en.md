# Dining Philosophers: Solution

Confirm that acquiring forks in numeric order prevents deadlock.

- Chapter: 05
- Level: Intermediate
- Expected outcome: `success`
- License: `MIT`
- Provenance: `unverified`

## Provenance

Resource-ordering solution to Dining Philosophers modeled in this repository for learning. No exhaustive similarity audit against third-party code has been performed.

## Model limitations and abstractions

An educational model restricted to 4 philosophers and 4 forks. Detailed starvation and fairness verification are out of scope.

## References

- Edsger W. Dijkstra, Hierarchical Ordering of Sequential Processes, Acta Informatica 1, 1971

## Files

- `DiningPhilosophers.tla` — TLA+ module
- `DiningSafe.cfg` — TLC configuration
