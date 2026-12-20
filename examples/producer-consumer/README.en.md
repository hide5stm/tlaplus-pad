# Producer and Consumer

Check that a bounded buffer keeps count within 0..BufferSize and equal to the sequence length.

- Chapter: 10
- Level: Introductory
- Expected outcome: `success`
- License: `MIT`
- Provenance: `unverified`

## Provenance

Bounded-buffer model newly created in this repository as a TLA+ Pad concurrency lesson. No exhaustive similarity audit against third-party code has been performed.

## Model limitations and abstractions

An educational model with buffer size 2 and fixed message values. Locks, waiting mechanisms and fairness are abstracted away.

## References

- Edsger W. Dijkstra, Cooperating Sequential Processes (EWD123, 1965/1968)

## Files

- `ProducerConsumer.tla` — TLA+ module
- `ProducerConsumer.cfg` — TLC configuration
