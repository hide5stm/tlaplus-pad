---- MODULE TrafficLight ----
EXTENDS Integers

VARIABLE ns, ew

Colors == {"red", "yellow", "green"}

Init == ns = "green" /\ ew = "red"

Next ==
  \/ /\ ns = "green"  /\ ew = "red"
     /\ ns' = "yellow" /\ ew' = "red"
  \/ /\ ns = "yellow" /\ ew = "red"
     /\ ns' = "red"    /\ ew' = "red"
  \/ /\ ns = "red"    /\ ew = "red"
     /\ ns' = "red"    /\ ew' = "green"
  \/ /\ ns = "red"    /\ ew = "green"
     /\ ns' = "red"    /\ ew' = "yellow"
  \/ /\ ns = "red"    /\ ew = "yellow"
     /\ ns' = "red"    /\ ew' = "red"
  \/ /\ ns = "red"    /\ ew = "red"
     /\ ns' = "green"  /\ ew' = "red"

Spec == Init /\ [][Next]_<<ns, ew>>

Invariant ==
  /\ ns \in Colors
  /\ ew \in Colors
  /\ (ns = "red" \/ ew = "red")

====
