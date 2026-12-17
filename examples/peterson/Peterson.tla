---- MODULE Peterson ----
EXTENDS Integers, TLC, FiniteSets

CONSTANT Procs
ASSUME Procs = {0, 1}

(*--algorithm Peterson {
variables flag = [i \in Procs |-> FALSE], turn = 0;

process (pr \in Procs) {
  ncs: skip;
  e0:  flag[self] := TRUE;
  e1:  turn := 1 - self;
  e2:  await (\A i \in Procs : i = self \/ ~flag[i] \/ turn = self);
  cs:  skip;
  e3:  flag[self] := FALSE;
  done: skip;
}
} *)

MutualExclusion == \A i, j \in Procs : i /= j => ~(/\ pc[i] = "cs" /\ pc[j] = "cs")

====
