export const COUNTER_OK = `---- MODULE Counter ----
EXTENDS Integers, TLC

CONSTANT Procs, Max
ASSUME Procs \\subseteq {1, 2, 3}

(*--algorithm Counter {
variables total = 0;

process (p \\in Procs) {
  inc: total := total + 1;
}
} *)

Invariant == total <= Max

====
`;

export const COUNTER_OK_CFG = `SPECIFICATION Spec

CONSTANT
    Procs = {1, 2}
    Max = 2

INVARIANT Invariant
`;

export const COUNTER_BUG_CFG = `SPECIFICATION Spec

CONSTANT
    Procs = {1, 2, 3}
    Max = 2

INVARIANT Invariant
`;

export const PETERSON = `---- MODULE Peterson ----
EXTENDS Integers, TLC, FiniteSets

CONSTANT Procs
ASSUME Procs = {0, 1}

(*--algorithm Peterson {
variables flag = [i \\in Procs |-> FALSE], turn = 0;

process (pr \\in Procs) {
  ncs: skip;
  e0:  flag[self] := TRUE;
  e1:  turn := 1 - self;
  e2:  await (\\A i \\in Procs : i = self \\/ ~flag[i] \\/ turn = self);
  cs:  skip;
  e3:  flag[self] := FALSE;
  done: skip;
}
} *)

MutualExclusion == \\A i, j \\in Procs : i /= j => ~(/\\ pc[i] = "cs" /\\ pc[j] = "cs")

====
`;

export const PETERSON_CFG = `SPECIFICATION Spec
CONSTANT Procs = {0, 1}

INVARIANT MutualExclusion
`;

export const SAMPLES = {
  counter: { name: 'Counter（検証成功）', spec: COUNTER_OK, cfg: COUNTER_OK_CFG, specName: 'Counter.tla', cfgName: 'Counter.cfg' },
  bug: { name: 'Counter（不変条件違反）', spec: COUNTER_OK, cfg: COUNTER_BUG_CFG, specName: 'Counter.tla', cfgName: 'CounterBug.cfg' },
  peterson: { name: 'Peterson 相互排他', spec: PETERSON, cfg: PETERSON_CFG, specName: 'Peterson.tla', cfgName: 'Peterson.cfg' },
};
