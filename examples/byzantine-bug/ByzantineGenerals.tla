---- MODULE ByzantineGenerals ----
EXTENDS Integers, FiniteSets, TLC

\* Simplified one-round Byzantine broadcast.
\* The commander sends an order to the loyal generals.  When the commander
\* is faulty, it may send different orders to different generals.  With oral
\* messages the missing relay/majority step is what makes agreement fail.
CONSTANT Generals, Traitors, CommanderLoyal

Loyal == Generals \ Traitors

VARIABLE order

Init == order = [g \in Loyal |-> "none"]

LoyalSend ==
  \E v \in {0, 1} :
    order' = [g \in Loyal |-> v]

FaultySend ==
  \E f \in [Loyal -> {0, 1}] :
    order' = f

Next == IF CommanderLoyal THEN LoyalSend ELSE FaultySend

Spec == Init /\ [][Next]_order

Agreement == \A i, j \in Loyal : order[i] = order[j]
TypeOK == \A g \in Loyal : order[g] \in {"none", 0, 1}

====
