export const REPL_COURSE_PROGRESS_KEY = 'tlaplus-studio.repl-course.v1';

const RAW_REPL_LESSONS = [
  {
    id: '00-01', chapter: '00', title: '論理和（OR）', expression: 'TRUE \\/ FALSE', expected: 'TRUE',
    concepts: ['論理和', 'TRUE/FALSE'], symbols: ['or'],
    prompt: '\\/ は「または」を表します。TRUE \\/ FALSE を評価して結果を確認しましょう。',
    hint: '左右のどちらかが TRUE なら結果は TRUE になります。\\/ は Unicode の ∨ でも書けます。',
  },
  {
    id: '00-02', chapter: '00', title: '論理積（AND）', expression: 'TRUE /\\ FALSE', expected: 'FALSE',
    concepts: ['論理積'], symbols: ['and'],
    prompt: ' /\\ は「かつ」を表します。TRUE /\\ FALSE を評価してみましょう。'.trim(),
    hint: '左右の両方が TRUE のときだけ TRUE になります。 /\\ は Unicode の ∧ でも書けます。'.trim(),
  },
  {
    id: '00-03', chapter: '00', title: '否定（NOT）', expression: '~FALSE', expected: 'TRUE',
    concepts: ['否定'], symbols: ['not'],
    prompt: '~ は TRUE と FALSE を反転します。~FALSE を評価してみましょう。',
    hint: 'C の !、Python の not に近い演算子です。Unicode では ¬ と書けます。',
  },
  {
    id: '00-04', chapter: '00', title: '含意（IMPLIES）', expression: 'FALSE => TRUE', expected: 'TRUE',
    concepts: ['含意', '条件文'], symbols: ['implies'],
    prompt: '=> は「ならば」を表します。FALSE => TRUE がどうなるか確認しましょう。',
    hint: '前提（左側）が FALSE のとき、含意は無条件に TRUE になります。これは数学の含意の重要な性質です。',
  },
  {
    id: '00-05', chapter: '00', title: '集合の要素（IN）', expression: '2 \\in {1, 2, 3}', expected: 'TRUE',
    concepts: ['集合', '要素'], symbols: ['in'],
    prompt: '\\in は「集合の要素である」を表します。2 \\in {1, 2, 3} を評価してみましょう。',
    hint: '左の値が右の集合に含まれていれば TRUE です。Python の in に近いです。',
  },
  {
    id: '00-06', chapter: '00', title: '和集合（UNION）', expression: '{1, 2} \\cup {2, 3}', expected: '{1, 2, 3}',
    concepts: ['和集合', '集合演算'], symbols: ['cup'],
    prompt: '{1, 2} \\cup {2, 3} を評価して、和集合の結果を確認しましょう。',
    hint: '\\cup は2つの集合を合わせます。共通する 2 は1回だけ現れます。',
  },
  {
    id: '00-07', chapter: '00', title: '全称量化（FOR ALL）', expression: '\\A x \\in 1..3 : x > 0', expected: 'TRUE',
    concepts: ['全称量化', '整数区間'], symbols: ['A', 'in', 'gt', 'range'],
    prompt: '\\A は「すべての x について」を表します。\\A x \\in 1..3 : x > 0 を評価しましょう。',
    hint: '1..3 は {1, 2, 3} を表します。1, 2, 3 のすべてで x > 0 が成り立つか確認します。',
  },
  {
    id: '00-08', chapter: '00', title: '存在量化（EXISTS）', expression: '\\E x \\in 1..3 : x = 4', expected: 'FALSE',
    concepts: ['存在量化', '整数区間'], symbols: ['E', 'in', 'eq', 'range'],
    prompt: '\\E は「条件を満たす x が少なくとも1つある」を表します。\\E x \\in 1..3 : x = 4 を評価しましょう。',
    hint: '1..3 の中に 4 は含まれていないので、条件を満たす x は存在しません。',
  },
  {
    id: '00-09', chapter: '00', title: '関数マッピング', expression: '[x \\in 1..3 |-> x * 2]', expected: '<<2, 4, 6>>',
    concepts: ['関数', '|->', '関数適用'], symbols: ['map', 'range'],
    prompt: '[x \\in 1..3 |-> x * 2] を評価して、各 x を2倍にした関数を確認しましょう。',
    hint: '|-> は x に式の値を対応させます。TLC REPL はこの関数をタプル形式 <<2, 4, 6>> で表示します。',
  },
  {
    id: '00-10', chapter: '00', title: '列の長さ（Len）', expression: 'Len(<<10, 20, 30>>)', expected: '3',
    concepts: ['シーケンス', 'タプル', 'Len'], symbols: ['tupleOpen', 'tupleClose'],
    prompt: 'Len(<<10, 20, 30>>) を評価して、列（シーケンス）の長さを確認しましょう。',
    hint: '<< ... >> は順序付きの組（タプル）です。Len は列の要素数を返します。',
  },
];

export const REPL_LESSONS = RAW_REPL_LESSONS.map((lesson) => ({ ...lesson, mode: 'experience' }));
