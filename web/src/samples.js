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

export const DINING_PHILOSOPHERS = `---- MODULE DiningPhilosophers ----
EXTENDS Integers, FiniteSets

CONSTANT Philosophers, Ordered
ASSUME Cardinality(Philosophers) >= 2

VARIABLES state, owner

\\* owner[f] = -1 means the fork is free; otherwise it is the owner's id.
Left(p) == p
Right(p) == (p + 1) % Cardinality(Philosophers)
Low(p) == IF Left(p) < Right(p) THEN Left(p) ELSE Right(p)
High(p) == IF Left(p) < Right(p) THEN Right(p) ELSE Left(p)
First(p) == IF Ordered THEN Low(p) ELSE Left(p)
Second(p) == IF Ordered THEN High(p) ELSE Right(p)

Init ==
  /\\ state = [p \\in Philosophers |-> "thinking"]
  /\\ owner = [f \\in Philosophers |-> -1]

Think(p) ==
  /\\ state[p] = "thinking"
  /\\ state' = [state EXCEPT ![p] = "hungry"]
  /\\ UNCHANGED owner

TakeFirst(p) ==
  /\\ state[p] = "hungry"
  /\\ owner[First(p)] = -1
  /\\ owner' = [owner EXCEPT ![First(p)] = p]
  /\\ state' = [state EXCEPT ![p] = "hasFirst"]

TakeSecond(p) ==
  /\\ state[p] = "hasFirst"
  /\\ owner[Second(p)] = -1
  /\\ owner' = [owner EXCEPT ![Second(p)] = p]
  /\\ state' = [state EXCEPT ![p] = "eating"]

Release(p) ==
  /\\ state[p] = "eating"
  /\\ state' = [state EXCEPT ![p] = "thinking"]
  /\\ owner' = [owner EXCEPT ![Left(p)] = -1, ![Right(p)] = -1]

Next == \\E p \\in Philosophers :
  Think(p) \\/ TakeFirst(p) \\/ TakeSecond(p) \\/ Release(p)

Spec == Init /\\ [][Next]_<<state, owner>>

TypeOK == \\A p \\in Philosophers : state[p] \\in {"thinking", "hungry", "hasFirst", "eating"}

====
`;

export const DINING_BUG_CFG = `SPECIFICATION Spec
CONSTANT
    Philosophers = {0, 1, 2, 3}
    Ordered = FALSE
INVARIANT TypeOK
`;

export const DINING_OK_CFG = `SPECIFICATION Spec
CONSTANT
    Philosophers = {0, 1, 2, 3}
    Ordered = TRUE
INVARIANT TypeOK
`;

export const BYZANTINE_GENERALS = `---- MODULE ByzantineGenerals ----
EXTENDS Integers, FiniteSets, TLC

\\* Simplified one-round Byzantine broadcast.
\\* The commander sends an order to the loyal generals.  When the commander
\\* is faulty, it may send different orders to different generals.  With oral
\\* messages the missing relay/majority step is what makes agreement fail.
CONSTANT Generals, Traitors, CommanderLoyal

Loyal == Generals \\ Traitors

VARIABLE order

Init == order = [g \\in Loyal |-> "none"]

LoyalSend ==
  \\E v \\in {0, 1} :
    order' = [g \\in Loyal |-> v]

FaultySend ==
  \\E f \\in [Loyal -> {0, 1}] :
    order' = f

Next == IF CommanderLoyal THEN LoyalSend ELSE FaultySend

Spec == Init /\\ [][Next]_order

Agreement == \\A i, j \\in Loyal : order[i] = order[j]
TypeOK == \\A g \\in Loyal : order[g] \\in {"none", 0, 1}

====
`;

export const BYZANTINE_BUG_CFG = `SPECIFICATION Spec
CONSTANT
    Generals = {1, 2, 3, 4}
    Traitors = {1}
    CommanderLoyal = FALSE
INVARIANT Agreement
`;

export const BYZANTINE_OK_CFG = `SPECIFICATION Spec
CONSTANT
    Generals = {1, 2, 3, 4}
    Traitors = {1}
    CommanderLoyal = TRUE
INVARIANT Agreement
`;
export const SAMPLES = {
  counter: { name: 'Counter（検証成功）', spec: COUNTER_OK, cfg: COUNTER_OK_CFG, specName: 'Counter.tla', cfgName: 'Counter.cfg' },
  bug: { name: 'Counter（不変条件違反）', spec: COUNTER_OK, cfg: COUNTER_BUG_CFG, specName: 'Counter.tla', cfgName: 'CounterBug.cfg' },
  peterson: { name: 'Peterson 相互排他', spec: PETERSON, cfg: PETERSON_CFG, specName: 'Peterson.tla', cfgName: 'Peterson.cfg' },
  'dining-deadlock': { name: '食事する哲学者（デッドロック）', spec: DINING_PHILOSOPHERS, cfg: DINING_BUG_CFG, specName: 'DiningPhilosophers.tla', cfgName: 'DiningBug.cfg' },
  'dining-safe': { name: '食事する哲学者（順序付け）', spec: DINING_PHILOSOPHERS, cfg: DINING_OK_CFG, specName: 'DiningPhilosophers.tla', cfgName: 'DiningSafe.cfg' },
  'byzantine-bug': { name: 'ビザンチン将軍（背叛司令官）', spec: BYZANTINE_GENERALS, cfg: BYZANTINE_BUG_CFG, specName: 'ByzantineGenerals.tla', cfgName: 'ByzantineBug.cfg' },
  'byzantine-ok': { name: 'ビザンチン将軍（忠実司令官）', spec: BYZANTINE_GENERALS, cfg: BYZANTINE_OK_CFG, specName: 'ByzantineGenerals.tla', cfgName: 'ByzantineOk.cfg' },
};

export const COURSE = [
  {
    key: 'counter',
    chapter: '01',
    title: '状態と不変条件',
    level: '入門',
    goal: 'TLC が状態を列挙し、不変条件を検査する流れを確認します。',
    expected: 'success',
    concepts: ['VARIABLE', 'Init', 'Next', 'INVARIANT'],
  },
  {
    key: 'bug',
    chapter: '02',
    title: '反例を読む',
    level: '入門',
    goal: '不変条件違反の最短トレースを開き、どの状態で壊れたかを見ます。',
    expected: 'invariant-violation',
    concepts: ['反例', 'トレース', '差分'],
  },
  {
    key: 'peterson',
    chapter: '03',
    title: '相互排他',
    level: '初級',
    goal: '2 プロセスの相互排他を検査し、安全性の証明を体験します。',
    expected: 'success',
    concepts: ['並行性', '安全性', 'PlusCal'],
  },
  {
    key: 'dining-deadlock',
    chapter: '04',
    title: '食事する哲学者：デッドロック',
    level: '初級',
    goal: '全員が左のフォークを取ったまま待つデッドロックを検出します。',
    expected: 'deadlock',
    concepts: ['デッドロック', '資源獲得', '待ち'],
  },
  {
    key: 'dining-safe',
    chapter: '05',
    title: '食事する哲学者：解決',
    level: '中級',
    goal: 'フォークを番号順に取ることでデッドロックを防げることを確認します。',
    expected: 'success',
    concepts: ['資源順序', 'デッドロック回避'],
  },
  {
    key: 'byzantine-bug',
    chapter: '06',
    title: 'ビザンチン将軍：背叛司令官',
    level: '中級',
    goal: '司令官が将軍ごとに異なる命令を送ると合意が壊れることを見ます。',
    expected: 'invariant-violation',
    concepts: ['ビザンチン故障', '合意', '敵対的振る舞い'],
  },
  {
    key: 'byzantine-ok',
    chapter: '07',
    title: 'ビザンチン将軍：忠実司令官',
    level: '中級',
    goal: '忠実な司令官なら全員が同じ命令に合意することを確認します。',
    expected: 'success',
    concepts: ['合意', '故障モデル'],
  },
];
