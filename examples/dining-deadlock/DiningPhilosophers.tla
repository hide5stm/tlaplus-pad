---- MODULE DiningPhilosophers ----
EXTENDS Integers, FiniteSets

CONSTANT Philosophers, Ordered
ASSUME Cardinality(Philosophers) >= 2

VARIABLES state, owner

\* owner[f] = -1 means the fork is free; otherwise it is the owner's id.
Left(p) == p
Right(p) == (p + 1) % Cardinality(Philosophers)
Low(p) == IF Left(p) < Right(p) THEN Left(p) ELSE Right(p)
High(p) == IF Left(p) < Right(p) THEN Right(p) ELSE Left(p)
First(p) == IF Ordered THEN Low(p) ELSE Left(p)
Second(p) == IF Ordered THEN High(p) ELSE Right(p)

Init ==
  /\ state = [p \in Philosophers |-> "thinking"]
  /\ owner = [f \in Philosophers |-> -1]

Think(p) ==
  /\ state[p] = "thinking"
  /\ state' = [state EXCEPT ![p] = "hungry"]
  /\ UNCHANGED owner

TakeFirst(p) ==
  /\ state[p] = "hungry"
  /\ owner[First(p)] = -1
  /\ owner' = [owner EXCEPT ![First(p)] = p]
  /\ state' = [state EXCEPT ![p] = "hasFirst"]

TakeSecond(p) ==
  /\ state[p] = "hasFirst"
  /\ owner[Second(p)] = -1
  /\ owner' = [owner EXCEPT ![Second(p)] = p]
  /\ state' = [state EXCEPT ![p] = "eating"]

Release(p) ==
  /\ state[p] = "eating"
  /\ state' = [state EXCEPT ![p] = "thinking"]
  /\ owner' = [owner EXCEPT ![Left(p)] = -1, ![Right(p)] = -1]

Next == \E p \in Philosophers :
  Think(p) \/ TakeFirst(p) \/ TakeSecond(p) \/ Release(p)

Spec == Init /\ [][Next]_<<state, owner>>

TypeOK == \A p \in Philosophers : state[p] \in {"thinking", "hungry", "hasFirst", "eating"}

====
