---- MODULE TrafficLight ----
EXTENDS Integers

VARIABLE ns, ew, phase

Colors == {"red", "yellow", "green"}

(* Deterministic 6-state cycle:
   ns green -> ns yellow -> all red -> ew green -> ew yellow -> all red -> ... *)
Init == ns = "green" /\ ew = "red" /\ phase = 0

Next ==
  \/ /\ phase = 0
     /\ ns' = "yellow" /\ ew' = "red"    /\ phase' = 1
  \/ /\ phase = 1
     /\ ns' = "red"    /\ ew' = "red"    /\ phase' = 2
  \/ /\ phase = 2
     /\ ns' = "red"    /\ ew' = "green"  /\ phase' = 3
  \/ /\ phase = 3
     /\ ns' = "red"    /\ ew' = "yellow" /\ phase' = 4
  \/ /\ phase = 4
     /\ ns' = "red"    /\ ew' = "red"    /\ phase' = 5
  \/ /\ phase = 5
     /\ ns' = "green"  /\ ew' = "red"    /\ phase' = 0

Spec == Init /\ [][Next]_<<ns, ew, phase>>

Invariant ==
  /\ ns \in Colors
  /\ ew \in Colors
  /\ phase \in 0..5
  /\ (ns = "red" \/ ew = "red")

====
