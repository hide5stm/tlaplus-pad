---- MODULE Counter ----
EXTENDS Integers, TLC

CONSTANT Procs, Max
ASSUME Procs \subseteq {1, 2, 3}

(*--algorithm Counter {
variables total = 0;

process (p \in Procs) {
  inc: total := total + 1;
}
} *)

Invariant == total <= Max

====
