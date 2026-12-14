# Large model benchmarks

`Large8M.tla` is a deliberately dense, easy-to-check state space used to
measure TLC throughput and memory overhead without expensive state evaluation.

- Distinct states: **7,997,584** (2,828 × 2,828)
- Generated states: **15,989,513**
- Search depth: 5,655

Measured on 2026-12-14 (AMD Ryzen 5 5600G, 12 threads, 78 GiB RAM,
rootless Docker, TLA+ Tools v1.8.0):

| Heap (`-Xmx`) | Workers | Time | Peak container memory |
|---|---|---|---|
| 1 GiB | 8 | ~12 s | ~0.6 GiB |
| 2 GiB | 8 | ~11 s | ~1.0 GiB |
| 8 GiB | 8 | ~6 s | ~1.8 GiB |

Through the Pad API with the `大規模 BFS（8M 規模）` preset
(heap 4 GiB, disk 4 GiB, timeout 1800 s) the same run completed in **8.9 s**.

These numbers only describe a model with very small states. Specifications
with large sets, functions or sequences need more memory per state. See
[`docs/large-models.md`](../docs/large-models.md) for sizing guidance.

Run it from the UI with the **大規模 BFS（8M 規模）** preset, or through the API
with `mode: "bfs"`, `workers: 8`, `memoryMb: 4096`, `timeoutSec: 1800`.

With a running Pad server:

```bash
npm run bench:8m
```
