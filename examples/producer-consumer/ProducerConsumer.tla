---- MODULE ProducerConsumer ----
EXTENDS Integers, Sequences, TLC

CONSTANT BufferSize

VARIABLE buffer, count

Init ==
  /\ buffer = <<>>
  /\ count = 0

Produce ==
  /\ count < BufferSize
  /\ buffer' = Append(buffer, 1)
  /\ count' = count + 1

Consume ==
  /\ count > 0
  /\ buffer' = Tail(buffer)
  /\ count' = count - 1

Next == Produce \/ Consume

Spec == Init /\ [][Next]_<<buffer, count>>

Invariant ==
  /\ 0 <= count
  /\ count <= BufferSize
  /\ Len(buffer) = count

====
