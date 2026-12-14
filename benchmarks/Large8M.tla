---- MODULE Large8M ----
EXTENDS Naturals

\* Two independent counters. Every pair (x, y) in 0..2827 is reachable,
\* so the dense state space contains 2,828^2 = 7,997,584 distinct states.
VARIABLE x, y

Init == x = 0 /\ y = 0

Next == \/ x < 2827 /\ x' = x + 1 /\ y' = y
        \/ y < 2827 /\ y' = y + 1 /\ x' = x

====
