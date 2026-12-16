import {
  TLA_UNICODE_OPERATORS, UNICODE_TO_ASCII, ASCII_TO_UNICODE,
} from '../../../shared/tla-unicode.js';

export const SYMBOL_CATEGORIES = [
  { id: 'logic', label: '論理' },
  { id: 'equality', label: '等式・定義' },
  { id: 'sets', label: '集合' },
  { id: 'quantifiers', label: '量化' },
  { id: 'functions', label: '関数・レコード' },
  { id: 'actions', label: 'アクション・状態' },
  { id: 'temporal', label: '時相' },
  { id: 'pluscal', label: 'PlusCal' },
  { id: 'std', label: '標準モジュール' },
  { id: 'other', label: 'その他' },
];

const BOOL_TT = {
  or: [
    ['A', 'B', 'A \\/ B'],
    ['FALSE', 'FALSE', 'FALSE'],
    ['FALSE', 'TRUE', 'TRUE'],
    ['TRUE', 'FALSE', 'TRUE'],
    ['TRUE', 'TRUE', 'TRUE'],
  ],
  and: [
    ['A', 'B', 'A /\\ B'],
    ['FALSE', 'FALSE', 'FALSE'],
    ['FALSE', 'TRUE', 'FALSE'],
    ['TRUE', 'FALSE', 'FALSE'],
    ['TRUE', 'TRUE', 'TRUE'],
  ],
  not: [
    ['A', '~A'],
    ['TRUE', 'FALSE'],
    ['FALSE', 'TRUE'],
  ],
  implies: [
    ['A', 'B', 'A => B'],
    ['FALSE', 'FALSE', 'TRUE'],
    ['FALSE', 'TRUE', 'TRUE'],
    ['TRUE', 'FALSE', 'FALSE'],
    ['TRUE', 'TRUE', 'TRUE'],
  ],
  iff: [
    ['A', 'B', 'A <=> B'],
    ['FALSE', 'FALSE', 'TRUE'],
    ['FALSE', 'TRUE', 'FALSE'],
    ['TRUE', 'FALSE', 'FALSE'],
    ['TRUE', 'TRUE', 'TRUE'],
  ],
};

const CORE = [
  {
    id: 'in', ascii: '\\in', unicode: '∈', math: '∈', name: '要素である', nameEn: 'IN',
    category: 'sets', summary: 'x が集合 S の要素なら TRUE',
    detail: 'x \\in S は「x は集合 S の要素である」という条件です。集合の一覧や 1..3 のような範囲にも使えます。',
    c: '（直接の対応なし）', python: 'x in S', example: 'x \\in {1, 2, 3}',
    replExample: '2 \\in {1, 2, 3}', replResult: 'TRUE', related: ['notin', 'subseteq', 'cup'],
  },
  {
    id: 'notin', ascii: '\\notin', unicode: '∉', math: '∉', name: '要素でない', nameEn: 'NOT IN',
    category: 'sets', summary: 'x が集合 S の要素でないなら TRUE',
    detail: 'x \\notin S は「x は集合 S に含まれない」という条件です。',
    c: '（直接の対応なし）', python: 'x not in S', example: 'x \\notin S',
    replExample: '4 \\notin {1, 2, 3}', replResult: 'TRUE', related: ['in'],
  },
  {
    id: 'subseteq', ascii: '\\subseteq', unicode: '⊆', math: '⊆', name: '部分集合', nameEn: 'SUBSET OF OR EQUAL',
    category: 'sets', summary: 'A の要素がすべて B に含まれるなら TRUE',
    detail: 'A \\subseteq B は、集合 A が集合 B の部分集合（A = B の場合も含む）であることを表します。',
    c: '（直接の対応なし）', python: 'A <= B（集合）', example: 'A \\subseteq B',
    replExample: '{1} \\subseteq {1, 2}', replResult: 'TRUE', related: ['subset', 'cup', 'cap', 'in'],
  },
  {
    id: 'subset', ascii: '\\subset', unicode: '⊂', math: '⊂', name: '真部分集合', nameEn: 'SUBSET OF',
    category: 'sets', summary: 'A が B の真部分集合である',
    detail: 'A \\subset B は A が B に含まれ、A と B が等しくないことを表します。TLA+ の標準演算子としては定義されていないため、利用するには演算子の定義が必要です。',
    c: '（直接の対応なし）', python: '`<`（集合）', example: 'A \\subset B', related: ['subseteq'],
  },
  {
    id: 'supseteq', ascii: '\\supseteq', unicode: '⊇', math: '⊇', name: '上位集合', nameEn: 'SUPERSET OF OR EQUAL',
    category: 'sets', summary: 'A が B をすべて含むなら TRUE',
    detail: 'A \\supseteq B は、B \\subseteq A と同じ意味です。TLA+ の標準演算子としては定義されていないため、利用するには演算子の定義が必要です。',
    c: '（直接の対応なし）', python: 'A >= B（集合）', example: 'A \\supseteq B', related: ['subseteq', 'supset'],
  },
  {
    id: 'supset', ascii: '\\supset', unicode: '⊃', math: '⊃', name: '真上位集合', nameEn: 'SUPERSET OF',
    category: 'sets', summary: 'A が B の真上位集合である',
    detail: 'A \\supset B は A が B を含み、A と B が等しくないことを表します。TLA+ の標準演算子としては定義されていないため、利用するには演算子の定義が必要です。',
    c: '（直接の対応なし）', python: '`>`（集合）', example: 'A \\supset B', related: ['supseteq'],
  },
  {
    id: 'cup', ascii: '\\cup', unicode: '∪', math: '∪', name: '和集合', nameEn: 'UNION',
    category: 'sets', summary: 'A または B のどちらかに含まれる集合', aliases: ['\\union'],
    detail: 'A \\cup B は、A と B の少なくとも一方に含まれる要素全体の集合です。C には一般的な集合演算がないため、ビットマスクで集合を表す実装の `|` とは区別して考えましょう。',
    c: '（C標準にはない）', python: 'A | B', example: '{1, 2} \\cup {2, 3}',
    replExample: '{1, 2} \\cup {2, 3}', replResult: '{1, 2, 3}', related: ['cap', 'subseteq'],
  },
  {
    id: 'cap', ascii: '\\cap', unicode: '∩', math: '∩', name: '積集合', nameEn: 'INTERSECTION',
    category: 'sets', summary: 'A と B の両方に含まれる集合', aliases: ['\\intersect'],
    detail: 'A \\cap B は、A と B の両方に含まれる要素全体の集合です。C には一般的な集合演算がないため、ビットマスクで集合を表す実装の `&` とは区別して考えましょう。',
    c: '（C標準にはない）', python: 'A & B', example: '{1, 2} \\cap {2, 3}',
    replExample: '{1, 2} \\cap {2, 3}', replResult: '{2}', related: ['cup', 'subseteq'],
  },
  {
    id: 'setminus', ascii: '\\setminus', unicode: null, math: '∖', name: '差集合', nameEn: 'SET DIFFERENCE',
    category: 'sets', summary: 'A から B の要素を取り除いた集合',
    detail: 'A \\setminus B は、A に含まれ B に含まれない要素の集合です。',
    c: '（直接の対応なし）', python: 'A - B', example: '{1, 2, 3} \\setminus {2}',
    replExample: '{1, 2, 3} \\setminus {2}', replResult: '{1, 3}', related: ['cup', 'cap'], completionOnly: true,
  },
  {
    id: 'A', ascii: '\\A', unicode: '∀', math: '∀', name: '全称量化', nameEn: 'FOR ALL',
    category: 'quantifiers', summary: 'すべての x について P(x) が成り立つ',
    detail: '\\A x \\in S : P(x) は、集合 S のすべての x について P(x) が真であることを表します。Python の all() に近い考え方で、C ではループで全要素を検査します。',
    c: '（C標準にはない。ループで全要素を検査）', python: 'all(...)', example: '\\A i \\in Procs : i > 0',
    replExample: '\\A x \\in 1..3 : x > 0', replResult: 'TRUE', related: ['E', 'choose', 'temporalAll'],
  },
  {
    id: 'E', ascii: '\\E', unicode: '∃', math: '∃', name: '存在量化', nameEn: 'EXISTS',
    category: 'quantifiers', summary: 'P(x) が成り立つ x が少なくとも1つある',
    detail: '\\E x \\in S : P(x) は、集合 S に P(x) を満たす要素が少なくとも1つ存在することを表します。',
    c: '（C標準にはない。ループで存在を検査）', python: 'any(...)', example: '\\E p \\in Procs : pc[p] = "cs"',
    replExample: '\\E x \\in 1..3 : x = 4', replResult: 'FALSE', related: ['A', 'choose', 'temporalE'],
  },
  {
    id: 'choose', ascii: 'CHOOSE', unicode: null, math: 'ε', name: '条件を満たす値の選択', nameEn: 'CHOOSE',
    category: 'quantifiers', summary: '条件を満たす値を1つ選ぶ（一意とは限らない）',
    detail: 'CHOOSE x \\in S : P(x) は、P(x) を満たす値が存在するとき、そのうちの1つを表します。条件を満たす値が複数ある場合、どれが選ばれるかは指定されません（結果が一意とは限りません）。',
    c: '（直接の対応なし）', python: 'next(...)', example: 'CHOOSE x \\in S : P(x)', related: ['A', 'E'],
  },
  {
    id: 'or', ascii: '\\/', unicode: '∨', math: '∨', name: '論理和', nameEn: 'OR', aliases: ['\\lor'],
    category: 'logic', summary: '左右のどちらかが TRUE なら TRUE',
    detail: 'A \\/ B は、A または B が真であることを表します。両方が真でも真です。TLA+ の式では条件の「または」を作ります。',
    c: '||', python: 'or', example: 'x = 1 \\/ x = 2',
    replExample: 'TRUE \\/ FALSE', replResult: 'TRUE', related: ['and', 'not', 'implies', 'iff'], truthTable: BOOL_TT.or,
  },
  {
    id: 'and', ascii: '/\\', unicode: '∧', math: '∧', name: '論理積', nameEn: 'AND', aliases: ['\\land'],
    category: 'logic', summary: '左右の両方が TRUE のときだけ TRUE',
    detail: 'A /\\ B は、A と B の両方が真であることを表します。処理の順番ではなく、複数条件が同時に成立することを表します。',
    c: '&&', python: 'and', example: 'x >= 0 /\\ x <= 10',
    replExample: 'TRUE /\\ FALSE', replResult: 'FALSE', related: ['or', 'not', 'implies'], truthTable: BOOL_TT.and,
  },
  {
    id: 'not', ascii: '~', unicode: '¬', math: '¬', name: '否定', nameEn: 'NOT',
    category: 'logic', summary: 'TRUE と FALSE を反転する',
    detail: '~P は、条件 P が成り立たないことを表します。',
    c: '!', python: 'not', example: '~flag',
    replExample: '~FALSE', replResult: 'TRUE', related: ['and', 'or'], truthTable: BOOL_TT.not,
  },
  {
    id: 'implies', ascii: '=>', unicode: '⇒', math: '⇒', name: '含意', nameEn: 'IMPLIES',
    category: 'logic', summary: 'A が TRUE なら B も TRUE（A が FALSE なら無条件に TRUE）',
    detail: 'A => B は「A ならば B」です。A が FALSE のときは B の値に関係なく TRUE になります。',
    c: '!A || B', python: 'not A or B', example: 'i /= j => ~(pc[i] = "cs" /\\ pc[j] = "cs")',
    replExample: 'FALSE => TRUE', replResult: 'TRUE', related: ['iff', 'or', 'and'], truthTable: BOOL_TT.implies,
  },
  {
    id: 'iff', ascii: '<=>', unicode: '⇔', math: '⇔', name: '同値', nameEn: 'IFF',
    category: 'logic', summary: 'A と B の真偽が一致する',
    detail: 'A <=> B は、A と B のどちらも真、またはどちらも偽であることを表します。',
    c: '真偽値の ==', python: 'A == B（真偽値）', example: 'P <=> Q',
    replExample: 'TRUE <=> FALSE', replResult: 'FALSE', related: ['implies', 'and', 'or'], truthTable: BOOL_TT.iff,
  },
  {
    id: 'eq', ascii: '=', unicode: null, math: '=', name: '等しい', nameEn: 'EQUALS',
    category: 'equality', summary: '左辺と右辺の値が等しい（代入ではない）',
    detail: 'TLA+ の = は数学的な等式です。x = 0 は「x の値は 0 である」という状態の条件を表し、C の代入とは異なります。',
    c: '==（比較）', python: '==', example: 'x = 0',
    replExample: '1 = 1', replResult: 'TRUE', related: ['neq', 'def', 'prime'],
  },
  {
    id: 'neq', ascii: '/=', unicode: '≠', math: '≠', name: '等しくない', nameEn: 'NOT EQUALS',
    category: 'equality', summary: '左辺と右辺の値が異なる', aliases: ['#'],
    detail: 'x /= y は x と y の値が異なることを表します。',
    c: '!=', python: '!=', example: 'i /= j',
    replExample: '1 /= 2', replResult: 'TRUE', related: ['eq'],
  },
  {
    id: 'leq', ascii: '<=', unicode: '≤', math: '≤', name: '以下', nameEn: 'LESS THAN OR EQUAL', aliases: ['\\leq'],
    category: 'equality', summary: '左辺が右辺以下', c: '<=', python: '<=', example: 'x <= 10',
    replExample: '2 <= 2', replResult: 'TRUE', related: ['geq', 'lt', 'gt'],
  },
  {
    id: 'geq', ascii: '>=', unicode: '≥', math: '≥', name: '以上', nameEn: 'GREATER THAN OR EQUAL', aliases: ['\\geq'],
    category: 'equality', summary: '左辺が右辺以上', c: '>=', python: '>=', example: 'x >= 0',
    replExample: '2 >= 1', replResult: 'TRUE', related: ['leq', 'lt', 'gt'],
  },
  {
    id: 'lt', ascii: '<', unicode: null, math: '<', name: 'より小さい', nameEn: 'LESS THAN',
    category: 'equality', summary: '左辺が右辺より小さい', c: '<', python: '<', example: 'x < 3', replExample: '1 < 2', replResult: 'TRUE',
    related: ['leq', 'gt'],
  },
  {
    id: 'gt', ascii: '>', unicode: null, math: '>', name: 'より大きい', nameEn: 'GREATER THAN',
    category: 'equality', summary: '左辺が右辺より大きい', c: '>', python: '>', example: 'x > 0', replExample: '2 > 1', replResult: 'TRUE',
    related: ['geq', 'lt'],
  },
  {
    id: 'def', ascii: '==', unicode: '≜', math: '≜', name: '定義', nameEn: 'DEFINITION',
    category: 'equality', summary: '演算子や式に名前を付ける（代入ではない）',
    detail: 'Foo == ... は Foo という演算子を定義します。TLA+ では代入ではなく、式と式の関係に名前を付ける定義です。',
    c: '関数定義に近い', python: 'def', example: 'Inc == x\' = x + 1', related: ['eq', 'pluscalAssign'],
  },
  {
    id: 'map', ascii: '|->', unicode: '↦', math: '↦', name: '関数マッピング', nameEn: 'MAPS TO',
    category: 'functions', summary: 'x を e に対応させる（関数の値）',
    detail: '[x \\in S |-> e] は、各 x に e を対応させる関数（レコード）を作ります。',
    c: '（ラムダ式に近い）', python: '{x: e for x in S}', example: '[x \\in S |-> x * 2]',
    replExample: '[x \\in 1..3 |-> x * 2]', replResult: '<<2, 4, 6>>', related: ['arrow', 'except', 'domain'],
  },
  {
    id: 'arrow', ascii: '->', unicode: null, math: '→', name: '関数集合', nameEn: 'FUNCTION SET',
    category: 'functions', summary: 'S から T への関数全体の集合',
    detail: '[S -> T] は、S の各要素に対して T の値を返す関数すべての集合です。',
    c: '（直接の対応なし）', python: '（辞書の集合に近い）', example: '[S -> T]', related: ['map', 'domain'],
  },
  {
    id: 'except', ascii: 'EXCEPT', unicode: null, math: '', name: '関数更新', nameEn: 'EXCEPT',
    category: 'functions', summary: '関数の一部だけを変更した新しい関数を作る',
    detail: '[f EXCEPT ![x] = v] は、f の x に対する値だけを v に置き換えた新しい関数です。元の f は変更しません。',
    c: '（オブジェクトのコピー更新）', python: '{**f, x: v}', example: '[f EXCEPT ![x] = v]', related: ['map', 'domain'],
  },
  {
    id: 'domain', ascii: 'DOMAIN', unicode: null, math: '', name: '定義域', nameEn: 'DOMAIN',
    category: 'functions', summary: '関数が定義されている入力の集合',
    detail: 'DOMAIN f は、関数 f が定義されている引数全体の集合です。',
    c: '（直接の対応なし）', python: 'f.keys()', example: 'DOMAIN f', related: ['map', 'except'],
  },
  {
    id: 'prime', ascii: "'", unicode: null, math: '′', name: '次状態の値', nameEn: 'PRIME',
    category: 'actions', summary: "x' は次の状態での x の値",
    detail: "x' は、アクション（状態遷移）の後の状態での x の値を表します。TLA+ ツールは ASCII の ' のみを受け付けます。",
    c: '（直接の対応なし）', python: '（直接の対応なし）', example: "x' = x + 1", related: ['unchanged', 'and', 'def'],
  },
  {
    id: 'unchanged', ascii: 'UNCHANGED', unicode: null, math: '', name: '変化しない', nameEn: 'UNCHANGED',
    category: 'actions', summary: '次の状態でも値が変わらないことを表す',
    detail: 'UNCHANGED x は、次の状態でも x が現在の値と同じであることを表します。',
    c: '（直接の対応なし）', python: '（直接の対応なし）', example: 'UNCHANGED x', related: ['prime', 'enabled'],
  },
  {
    id: 'enabled', ascii: 'ENABLED', unicode: null, math: '', name: '実行可能', nameEn: 'ENABLED',
    category: 'actions', summary: 'アクションを実行できる状態である',
    detail: 'ENABLED A は、現在の状態でアクション A を実行できることを表します。',
    c: '（直接の対応なし）', python: '（直接の対応なし）', example: 'ENABLED Next', related: ['unchanged'],
  },
  {
    id: 'always', ascii: '[]', unicode: '□', math: '□', name: '常に', nameEn: 'ALWAYS',
    category: 'temporal', summary: 'すべての時点で P が成り立つ',
    detail: '[]P は、時相論理で「常に P」を表します。仕様の安全性などに使います。',
    c: '（直接の対応なし）', python: '（直接の対応なし）', example: '[]TypeOK', related: ['eventually', 'leads'],
  },
  {
    id: 'eventually', ascii: '<>', unicode: '◇', math: '◇', name: 'いつか', nameEn: 'EVENTUALLY',
    category: 'temporal', summary: '現在または将来のいずれかで P が成り立つ',
    detail: '<>P は、時相論理で「いつか P」を表します。',
    c: '（直接の対応なし）', python: '（直接の対応なし）', example: '<>x = 3', related: ['always', 'leads'],
  },
  {
    id: 'leads', ascii: '~>', unicode: '↝', math: '↝', name: 'リードsto', nameEn: 'LEADS TO',
    category: 'temporal', summary: 'P が起これば、いずれ Q が成り立つ',
    detail: 'P ~> Q は、P が成り立つ状態に到達したなら、その後に必ず Q が成り立つ状態に到達することを表します。',
    c: '（直接の対応なし）', python: '（直接の対応なし）', example: 'request ~> response', related: ['always', 'eventually'],
  },
  {
    id: 'tupleOpen', ascii: '<<', unicode: '⟨', math: '⟨', name: 'タプル開始', nameEn: 'TUPLE OPEN',
    category: 'functions', summary: 'タプル（順序付き組）の開始',
    detail: '<<a, b, c>> は順序付きの組（タプル）を表します。TLA+ の Unicode 表記では ⟨a, b, c⟩ と書けます。',
    c: '（直接の対応なし）', python: '(a, b, c)', example: '<<10, 20, 30>>', related: ['tupleClose'],
  },
  {
    id: 'tupleClose', ascii: '>>', unicode: '⟩', math: '⟩', name: 'タプル終了', nameEn: 'TUPLE CLOSE',
    category: 'functions', summary: 'タプル（順序付き組）の終了',
    detail: '<< ... >> または ⟨ ... ⟩ の終わりです。',
    c: '（直接の対応なし）', python: ')', example: '<<10, 20, 30>>', related: ['tupleOpen'],
  },
  {
    id: 'pluscalAssign', ascii: ':=', unicode: '≔', math: '≔', name: 'PlusCal の代入', nameEn: 'ASSIGN',
    category: 'pluscal', summary: 'PlusCal で変数に値を代入する',
    detail: 'PlusCal の x := x + 1 は変数の更新です。TLA+ の = は等式なので混同しないようにしましょう。',
    c: '=', python: '=', example: 'x := x + 1', related: ['def', 'prime'], completionOnly: true,
  },
  {
    id: 'stuttering', ascii: '[A]_v', unicode: null, math: '', name: 'スティッタリング', nameEn: 'STUTTERING',
    category: 'actions', summary: 'A または v が変化しない遷移', aliases: ['<<A>>_v'], completionOnly: true,
    detail: '[A]_v は、アクション A が起こるか、v が変化しない（スティッタリング）遷移を表します。',
    c: '（直接の対応なし）', python: '（直接の対応なし）', example: '[Next]_x', related: ['prime', 'unchanged'],
  },
  {
    id: 'subsetOp', ascii: 'SUBSET', unicode: null, math: '', name: 'べき集合', nameEn: 'SUBSET',
    category: 'sets', summary: 'S のすべての部分集合からなる集合',
    detail: 'SUBSET S は、S の部分集合をすべて集めた集合（べき集合）です。',
    c: '（直接の対応なし）', python: '（直接の対応なし）', example: 'SUBSET S', related: ['subseteq', 'unionOp'],
  },
  {
    id: 'unionOp', ascii: 'UNION', unicode: null, math: '⋃', name: '和集合（集合の集合）', nameEn: 'UNION',
    category: 'sets', summary: '集合の集合に含まれる要素をすべて合わせた集合',
    detail: 'UNION S は、S の要素である集合すべての和集合です。\\cup が2つの集合の和集合なのに対し、UNION は集合の集合に使います。',
    c: '（直接の対応なし）', python: 'set().union(*S)', example: 'UNION S', related: ['cup', 'subsetOp'],
  },
  {
    id: 'equiv', ascii: '\\equiv', unicode: '≡', math: '≡', name: '同値（≡）', nameEn: 'EQUIV',
    category: 'equality', summary: '<=> と同じ同値演算子（真偽値に使用）',
    detail: '\\equiv は TLA+ の組み込み演算子で、<=> と同じく2つの真偽値が一致することを表します。≡ はその Unicode 表記です。',
    c: '（直接の対応なし）', python: '==（真偽値）', example: 'P \\equiv Q', related: ['iff', 'eq'], completionOnly: true,
  },
  {
    id: 'temporalAll', ascii: '\\AA', unicode: null, math: '∀∀', name: '時相全称量化', nameEn: 'TEMPORAL FOR ALL',
    category: 'quantifiers', summary: '振る舞い全体に対する時相的な全称量化（TLC 非対応）',
    detail: '\\AA x : F は時相全称量化子で、振る舞いの各時点で x の値を選ぶ時相的な量化を表します。通常の \\A x \\in S : F（同じ値に対する全称量化）とは異なります。TLC はこの演算子をサポートしていません。',
    c: '（直接の対応なし）', python: '（直接の対応なし）', example: '\\AA x : F', related: ['A', 'temporalE'],
  },
  {
    id: 'temporalE', ascii: '\\EE', unicode: null, math: '∃∃', name: '時相存在量化（隠蔽）', nameEn: 'TEMPORAL EXISTS',
    category: 'quantifiers', summary: '時点ごとに異なる値を選べる存在量化（TLC 非対応）',
    detail: '\\EE x : F は時相存在量化子で、振る舞いの各時点で異なる x の値を選ぶことを許し、内部状態の隠蔽（hiding）などに使われます。通常の \\E x \\in S : F とは異なり、TLC はこの演算子をサポートしていません。',
    c: '（直接の対応なし）', python: '（直接の対応なし）', example: '\\EE x : F', related: ['E', 'temporalAll'],
  },
  {
    id: 'times', ascii: '\\times', unicode: '×', math: '×', name: '直積', nameEn: 'TIMES',
    category: 'sets', summary: '集合の直積（組の集合）', completionOnly: true,
    detail: 'S \\times T は、S の要素と T の要素の組全体の集合です。',
    c: '（直接の対応なし）', python: '{(x, y) for x in S for y in T}', example: 'S \\times T', related: ['tupleOpen'],
  },
  {
    id: 'div', ascii: '\\div', unicode: '÷', math: '÷', name: '整数除算', nameEn: 'DIV',
    category: 'other', summary: '整数の割り算（切り捨て）', completionOnly: true,
    detail: 'a \\div b は整数 a を b で割った商です（整数演算）。',
    c: 'a / b（整数）', python: 'a // b', example: '7 \\div 2', replExample: '7 \\div 2', replResult: '3', related: ['mod', 'pow'],
  },
  {
    id: 'mod', ascii: '%', unicode: null, math: 'mod', name: '剰余', nameEn: 'MOD',
    category: 'other', summary: '整数の割り算の余り', completionOnly: true,
    detail: 'a % b は整数 a を b で割った余りです。',
    c: '%', python: '%', example: '7 % 2', replExample: '7 % 2', replResult: '1', related: ['div'],
  },
  {
    id: 'pow', ascii: '^', unicode: null, math: '^', name: 'べき乗', nameEn: 'POWER',
    category: 'other', summary: 'a の b 乗', completionOnly: true,
    detail: 'a ^ b は a の b 乗です。',
    c: 'pow(a, b)', python: 'a ** b', example: '2 ^ 3', replExample: '2 ^ 3', replResult: '8', related: ['div'],
  },
  {
    id: 'range', ascii: '..', unicode: null, math: '..', name: '整数区間', nameEn: 'RANGE',
    category: 'other', summary: 'a から b までの整数の集合', completionOnly: true,
    detail: '1..3 は {1, 2, 3} と同じ集合です。',
    c: 'for ループの範囲', python: 'range(1, 4)', example: '1..3', replExample: '1..3', replResult: '{1, 2, 3}', related: ['in'],
  },
  {
    id: 'recordAppend', ascii: ':>', unicode: null, math: '', name: 'レコード追加', nameEn: 'RECORD APPEND',
    category: 'functions', summary: 'レコードにフィールドを追加する', completionOnly: true,
    detail: 'r :> [field |-> value] のように、レコードへ新しいフィールドを追加します。',
    c: '（オブジェクトのマージ）', python: '{**r, "field": value}', example: 'r :> [field |-> value]', related: ['map'],
  },
  {
    id: 'compose', ascii: '@@', unicode: null, math: '∘', name: '関数合成', nameEn: 'COMPOSE',
    category: 'functions', summary: '2つの関数を合成する', completionOnly: true,
    detail: 'f @@ g は関数の合成を表します。',
    c: '（直接の対応なし）', python: 'lambda x: f(g(x))', example: 'f @@ g', related: ['map'],
  },
  {
    id: 'concat', ascii: '\\o', unicode: null, math: '∘', name: '連接', nameEn: 'CONCATENATE',
    category: 'functions', summary: '列（シーケンス）を連結する', completionOnly: true,
    detail: 's \\o t は列 s と列 t を連結した列です。',
    c: '（直接の対応なし）', python: 's + t', example: '<<1>> \\o <<2>>', replExample: '<<1>> \\o <<2>>', replResult: '<<1, 2>>', related: ['tupleOpen'],
  },
];

const STD_OPERATORS = {
  TLC: {
    Print: 'Print(out, val) — 値を出力', Assert: 'Assert(P, msg) — 表明', ToString: 'ToString(v)',
    JavaTime: 'JavaTime — 現在時刻', Permutations: 'Permutations(S) — 順列', SortSeq: 'SortSeq(S, Op)',
    Sort: 'Sort(S, Op)', RandomElement: 'RandomElement(S)', TLCEval: 'TLCEval(e)',
  },
  Integers: {
    Int: 'Int — 整数全体', '..': 'a..b — 整数区間', '%': 'a % b — 剰余', '\\div': 'a \\div b — 整数除算',
    '^': 'a ^ b — べき乗',
  },
  Naturals: { Nat: 'Nat — 自然数全体' },
  Sequences: {
    Len: 'Len(seq)', Append: 'Append(seq, e)', Head: 'Head(seq)', Tail: 'Tail(seq)',
    SubSeq: 'SubSeq(seq, m, n)', SelectSeq: 'SelectSeq(seq, Test)', Seq: 'Seq(S) — 有限列全体',
    '\\o': 's \\o t — 連接', Flatten: 'Flatten(seq)', Reverse: 'Reverse(seq)',
  },
  FiniteSets: {
    IsFiniteSet: 'IsFiniteSet(S)', Cardinality: 'Cardinality(S) — 要素数',
    FoldSet: 'FoldSet(Op, base, S)', FoldLeft: 'FoldLeft(Op, base, seq)',
  },
  Bags: {
    Bag: 'Bag(S)', Copies: 'Copies(e, n)', BagUnion: 'BagUnion(b1, b2)', BagIn: 'e \\in b',
  },
  Randomization: { RandomElement: 'RandomElement(S)' },
  Json: { ToJson: 'ToJson(v)', FromJson: 'FromJson(s)', JsonSerialize: 'JsonSerialize(v)' },
  IOUtils: { Assert: 'Assert(P, msg)', PrintT: 'PrintT(v)' },
  CSV: { ToCSV: 'ToCSV(records)' },
  Bitwise: { BitwiseAnd: 'BitwiseAnd(a, b)', BitwiseOr: 'BitwiseOr(a, b)' },
};

function entryKey(entry) {
  return entry.id || entry.ascii;
}

function makeStdEntries() {
  const entries = [];
  const seen = new Set();
  for (const [mod, ops] of Object.entries(STD_OPERATORS)) {
    for (const [op, doc] of Object.entries(ops)) {
      // Core entries already cover operators such as \div, %, ^, .., \o.
      if (seen.has(op)) continue;
      // Skip operators better represented by the core dictionary.
      if (CORE.some((e) => e.ascii === op)) continue;
      seen.add(op);
      entries.push({
        id: `std-${mod}-${op}`, ascii: op, unicode: null, math: '', name: op, nameEn: '',
        category: 'std', module: mod, summary: doc, detail: `EXTENDS ${mod}: ${doc}`,
        c: '', python: '', example: doc.split(' — ')[0], related: [], std: true,
        completion: true, palette: true,
      });
    }
  }
  return entries;
}

export const SYMBOL_DICTIONARY = [...CORE, ...makeStdEntries()];
export const STD_MODULE_NAMES = Object.keys(STD_OPERATORS);

const BY_TOKEN = new Map();
for (const entry of SYMBOL_DICTIONARY) {
  const keys = [entry.ascii, entry.unicode, entry.math, ...(entry.aliases || [])]
    .filter((x) => typeof x === 'string' && x.length > 0);
  for (const key of keys) {
    if (!BY_TOKEN.has(key)) BY_TOKEN.set(key, entry);
  }
}
// Map every supported ASCII alias from the shared table (e.g. \land, \leq).
for (const [ascii, unicode] of ASCII_TO_UNICODE) {
  const entry = BY_TOKEN.get(unicode);
  if (entry && !BY_TOKEN.has(ascii)) BY_TOKEN.set(ascii, entry);
}
for (const [unicode, ascii] of UNICODE_TO_ASCII) {
  if (!BY_TOKEN.has(unicode) && BY_TOKEN.has(ascii)) BY_TOKEN.set(unicode, BY_TOKEN.get(ascii));
}

export function symbolById(id) {
  return SYMBOL_DICTIONARY.find((e) => entryKey(e) === id) || null;
}

export function lookupSymbol(token) {
  if (!token) return null;
  return BY_TOKEN.get(token) || BY_TOKEN.get(String(token).trim()) || null;
}

export function listSymbols({ paletteOnly = false, includeStd = true } = {}) {
  return SYMBOL_DICTIONARY.filter((e) => {
    if (paletteOnly && e.palette === false) return false;
    if (paletteOnly && e.completionOnly) return false;
    if (!includeStd && e.category === 'std') return false;
    return true;
  });
}

export function symbolsByCategory({ paletteOnly = false } = {}) {
  const groups = [];
  for (const category of SYMBOL_CATEGORIES) {
    const entries = listSymbols({ paletteOnly }).filter((e) => e.category === category.id);
    if (entries.length > 0) groups.push({ ...category, entries });
  }
  // Any entry with an unknown category should remain reachable.
  const known = new Set(SYMBOL_CATEGORIES.map((c) => c.id));
  const other = listSymbols({ paletteOnly }).filter((e) => !known.has(e.category));
  if (other.length > 0) groups.push({ id: 'other', label: 'その他', entries: other });
  return groups;
}

export function categoryLabel(id) {
  return SYMBOL_CATEGORIES.find((c) => c.id === id)?.label || id;
}

export function displaySymbol(entry, notation = 'ascii') {
  if (!entry) return '';
  if (notation === 'unicode' && entry.unicode) return entry.unicode;
  return entry.ascii;
}

export function alternateSymbol(entry, notation = 'ascii') {
  if (!entry) return '';
  if (notation === 'unicode' && entry.unicode) return entry.ascii;
  return entry.unicode || '';
}

export function symbolCompletionOptions() {
  const options = [];
  const seen = new Set();
  const push = (opt) => {
    if (!opt?.label || seen.has(opt.label)) return;
    seen.add(opt.label);
    options.push(opt);
  };
  for (const entry of SYMBOL_DICTIONARY) {
    if (entry.completion === false) continue;
    const detail = entry.module ? `${entry.module}: ${entry.summary}` : `${entry.name}: ${entry.summary}`;
    const info = symbolInfoText(entry);
    // Preserve the old completion type distinction: standard module functions
    // vs operators.
    const type = entry.std ? 'function' : 'operator';
    push({ label: entry.ascii, type, detail, info });
    for (const alias of entry.aliases || []) {
      if (alias === entry.ascii || alias === entry.unicode) continue;
      push({ label: alias, type, detail, info });
    }
    if (entry.unicode && entry.unicode !== entry.ascii) {
      push({
        label: entry.unicode, type: 'operator',
        detail: `${entry.ascii} · ${entry.name}: ${entry.summary}`,
        info, apply: entry.unicode,
      });
    }
  }
  return options;
}

export function symbolInfoText(entry) {
  if (!entry) return '';
  const lines = [];
  const title = [entry.ascii, entry.unicode && entry.unicode !== entry.ascii ? entry.unicode : null,
    entry.name, entry.nameEn ? `(${entry.nameEn})` : null].filter(Boolean).join(' ');
  lines.push(title);
  if (entry.summary) lines.push(entry.summary);
  if (entry.detail && entry.detail !== entry.summary) lines.push(entry.detail);
  if (entry.c || entry.python) {
    lines.push(`C: ${entry.c || '—'} / Python: ${entry.python || '—'}`);
  }
  if (entry.example) lines.push(`例: ${entry.example}`);
  return lines.join('\n');
}

export function symbolMatches(entry, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return true;
  const haystack = [
    entry.ascii, entry.unicode, entry.math, entry.name, entry.nameEn, entry.summary,
    entry.detail, entry.category, categoryLabel(entry.category), entry.c, entry.python,
    entry.example, entry.module, ...(entry.aliases || []),
  ].filter(Boolean).join(' ').toLowerCase();
  return haystack.includes(q);
}

export function replLessonSymbolHints(symbolIds = []) {
  return symbolIds.map((id) => symbolById(id)).filter(Boolean);
}

export function conversionMapSummary() {
  return {
    asciiCount: ASCII_TO_UNICODE.size,
    unicodeCount: UNICODE_TO_ASCII.size,
    pairs: TLA_UNICODE_OPERATORS,
  };
}


function isWordLike(tok) {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(tok);
}

function isBackslashWord(tok) {
  return /^\\[A-Za-z]+$/.test(tok);
}

const TOKEN_CANDIDATES = [...new Set(SYMBOL_DICTIONARY.flatMap((e) => [
  e.ascii, e.unicode, ...(e.aliases || []),
]).filter((x) => typeof x === 'string' && x.length > 0))]
  .sort((a, b) => b.length - a.length || a.localeCompare(b));

const TOKEN_CANDIDATE_SET = new Set(TOKEN_CANDIDATES);

function candidateBoundaryOk(text, start, end, token) {
  if (isWordLike(token)) {
    if (start > 0 && /[A-Za-z0-9_]/.test(text[start - 1])) return false;
    if (end < text.length && /[A-Za-z0-9_]/.test(text[end])) return false;
  } else if (isBackslashWord(token)) {
    if (end < text.length && /[A-Za-z]/.test(text[end])) return false;
  }
  return true;
}

/**
 * Find the symbol dictionary token at or next to an offset in a line.
 * Returns { token, start, end, entry } or null.
 */
export function tokenAt(text, pos) {
  if (typeof text !== 'string') return null;
  const offset = Math.max(0, Math.min(Number(pos) || 0, text.length));
  // Prefer a token containing the character at offset; then fall back to a
  // token ending exactly at offset (cursor/hover at the right edge).
  for (const edgeMode of ['inside', 'edge']) {
    for (const token of TOKEN_CANDIDATES) {
      const len = token.length;
      const minStart = Math.max(0, offset - len - 1);
      const maxStart = Math.min(offset, text.length - len);
      for (let start = minStart; start <= maxStart; start++) {
        if (!text.startsWith(token, start)) continue;
        const end = start + len;
        if (edgeMode === 'inside') {
          if (!(start <= offset && offset < end)) continue;
        } else if (!(start < offset && offset <= end)) {
          continue;
        }
        if (!candidateBoundaryOk(text, start, end, token)) continue;
        const entry = lookupSymbol(token);
        if (entry) return { token, start, end, entry };
      }
    }
  }
  // Identifier fallback (e.g. UNCHANGED, Len) that may not be in the
  // candidate list because only completion-only aliases were excluded.
  const identRe = /[A-Za-z_][A-Za-z0-9_]*/g;
  let m;
  while ((m = identRe.exec(text))) {
    if (m.index <= offset && offset <= m.index + m[0].length) {
      if (TOKEN_CANDIDATE_SET.has(m[0])) continue;
      const entry = lookupSymbol(m[0]);
      if (entry) return { token: m[0], start: m.index, end: m.index + m[0].length, entry };
    }
  }
  return null;
}
