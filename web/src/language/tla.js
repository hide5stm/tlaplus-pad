import { StreamLanguage } from '@codemirror/language';
import { visibleBindings } from '../scopes.js';

// ---------------------------------------------------------------------------
// Tokenizer (highlighting)
// ---------------------------------------------------------------------------

const KEYWORDS = [
  // TLA+
  'MODULE', 'EXTENDS', 'CONSTANT', 'CONSTANTS', 'VARIABLE', 'VARIABLES', 'ASSUME',
  'THEOREM', 'LEMMA', 'PROPOSITION', 'COROLLARY', 'PROOF', 'QED', 'BY', 'OBVIOUS',
  'OMITTED', 'DEF', 'DEFINE', 'INSTANCE', 'LOCAL', 'LET', 'IN', 'IF', 'THEN', 'ELSE',
  'CASE', 'OTHER', 'CHOOSE', 'DOMAIN', 'SUBSET', 'UNION', 'ENABLED', 'UNCHANGED',
  'EXCEPT', 'WITH', 'RECURSIVE', 'WITNESS', 'HIDE', 'USE', 'TAKE', 'PICK', 'HAVE',
  'SUFFICES', 'NEW', 'ONLY', 'STATE', 'TEMPORAL', 'ACTION', 'CONSTANT',
  // PlusCal (C syntax + classic keywords)
  'algorithm', 'fair', 'process', 'procedure', 'macro', 'variables', 'define',
  'begin', 'end', 'either', 'or', 'while', 'do', 'if', 'else', 'elsif', 'when',
  'await', 'assert', 'print', 'skip', 'goto', 'call', 'return', 'with', 'atomic',
  'step', 'to', 'of', 'in', 'then',
];

const ATOMS = ['TRUE', 'FALSE', 'BOOLEAN', 'STRING'];

const OPERATORS = [
  // long symbolic operators first
  '\\sqsupseteq', '\\sqsubseteq', '\\subseteq', '\\supseteq', '\\setminus', '\\sqsupset',
  '\\sqsubset', '\\intersect', '\\subseteq', '\\supset', '\\subset', '\\notin', '\\union',
  '\\otimes', '\\oplus', '\\preceq', '\\leadsto', '\\approx', '\\asymp', '\\propto',
  '\\bullet', '\\bigcirc', '\\diamond', '\\Diamond', '\\sqcap', '\\sqcup', '\\uplus',
  '\\equiv', '\\lnot', '\\land', '\\lor', '\\not', '\\neg', '\\iff', '\\implies',
  '\\times', '\\cdot', '\\circ', '\\star', '\\div', '\\mod', '\\leq', '\\geq', '\\neq',
  '\\prec', '\\cong', '\\doteq', '\\sim', '\\simeq', '\\ll', '\\gg', '\\in', '\\o',
  '\\X', '\\AA', '\\EE', '\\CC', '\\TT', '\\FF', '\\OO', '\\A', '\\E', '\\Box',
  '\\Diamond', '\\langle', '\\rangle', '\\not=', '\\cup', '\\cap', '\\union',
  // ASCII
  '<=>', '=>', '=<', '|->', '->', '<-', '~>', '/\\', '\\/', '[]', '<>', '==',
  '/=', '##', '..', '...', ':>', '@@', ':=', '::=', '+=', '-=', '++',
];

const HEADER_RE = /^(?:-{4,}|={4,})/;

function consumeBlockComment(stream, state) {
  while (!stream.eol()) {
    if (stream.match('(*')) {
      state.commentDepth++;
    } else if (stream.match('*)')) {
      state.commentDepth--;
      if (state.commentDepth === 0) break;
    } else {
      stream.next();
    }
  }
  return 'comment';
}

export const tlaLanguage = StreamLanguage.define({
  name: 'tlaplus',
  startState: () => ({ commentDepth: 0 }),
  token(stream, state) {
    if (state.commentDepth > 0) return consumeBlockComment(stream, state);

    if (stream.match('(*')) {
      state.commentDepth = 1;
      return consumeBlockComment(stream, state);
    }
    if (stream.match('\\*')) {
      stream.skipToEnd();
      return 'comment';
    }
    if (stream.sol() && stream.match(HEADER_RE)) return 'meta';
    if (stream.eatSpace()) return null;

    if (stream.match(/^"(?:[^"\\]|\\.)*"?/)) return 'string';
    if (stream.match(/^(?:\d+(?:\.\d+)?|\.\d+)/)) return 'number';

    for (const op of OPERATORS) {
      if (stream.match(op)) return 'operator';
    }

    if (stream.match(/^[A-Za-z_][A-Za-z0-9_]*/)) {
      const word = stream.current();
      if (KEYWORDS.includes(word)) return 'keyword';
      if (ATOMS.includes(word)) return 'atom';
      if (/^[A-Z][A-Z0-9_]*$/.test(word) && word.length > 1) return 'typeName';
      return 'variableName';
    }

    if (stream.match(/^[{}\[\]()<>]/)) return 'bracket';
    if (stream.match(/^[,;:]/)) return 'punctuation';

    stream.next();
    return null;
  },
  languageData: {
    commentTokens: { line: '\\*', block: { open: '(*', close: '*)' } },
    closeBrackets: { brackets: ['(', '[', '{', '<<'] },
    indentOnInput: /^\s*(\}|\)|\]|end\b|else\b|elsif\b|\bor\b)/,
  },
});

// ---------------------------------------------------------------------------
// Completion data
// ---------------------------------------------------------------------------

export const MODULE_NAMES = [
  'TLC', 'Integers', 'Naturals', 'Sequences', 'FiniteSets', 'Bags', 'Reals',
  'Randomization', 'Json', 'IOUtils', 'CSV', 'SVG', 'Bitwise', 'Folds', 'TLCExt',
];

const SYMBOLS = [
  ['\\in', '∈  (要素である)'], ['\\notin', '∉  (要素でない)'], ['\\subseteq', '⊆  (部分集合)'],
  ['\\subset', '⊂'], ['\\supseteq', '⊇'], ['\\cup', '∪  (和集合)'], ['\\cap', '∩  (積集合)'],
  ['\\union', '和集合 (∪)'], ['\\intersect', '積集合 (∩)'], ['\\setminus', '差集合'],
  ['\\A', '∀  (全称量化)'], ['\\E', '∃  (存在量化)'], ['\\AA', '∀ (TLA+ 形式)'], ['\\EE', '∃ (TLA+ 形式)'],
  ['\\/', '∨  (論理和)'], ['/\\', '∧  (論理積)'], ['~', '¬  (否定)'], ['=>', '⇒  (含意)'],
  ['<=>', '⇔  (同値)'], ['\\equiv', '≡'], ['=', '='], ['/=', '≠'], ['#', '≠'],
  ['\\leq', '≤'], ['\\geq', '≥'], ['<', '<'], ['>', '>'],
  ['[]', '□  (常に)'], ['<>', '◇  (いつか)'], ['~>', '⇝  (リードsto)'], ['ENABLED', 'ENABLED A  (実行可能)'],
  ['UNCHANGED', 'UNCHANGED x  (変化しない)'],
  ['|->', '↦  (関数/レコード)'], ['[A]_v', 'スティッタリング', '<<A>>_v'],
  ['<<', 'タプル開始'], ['>>', 'タプル終了'],
  ['EXCEPT', '関数更新: [f EXCEPT ![x] = v]'],
  ['\\o', '∘  (連接)'], ['\\div', '整数除算'], ['\\mod', '剰余'], ['^', 'べき乗'],
  ['..', 'a..b  (整数区間)'], [':>', 'レコード追加'], ['@@', '関数合成'],
  ['DOMAIN', 'DOMAIN f'], ['SUBSET', 'SUBSET S'], ['UNION', 'UNION S'], ['CHOOSE', 'CHOOSE x \\in S : P(x)'],
];

const TLA_KEYWORD_COMPLETIONS = [
  ['MODULE', '---- MODULE Name ----'], ['EXTENDS', 'EXTENDS Integers, TLC'],
  ['CONSTANT', 'CONSTANT N'], ['VARIABLE', 'VARIABLE x'], ['ASSUME', 'ASSUME N \\in Nat'],
  ['THEOREM', 'THEOREM Spec => Invariant'], ['INSTANCE', 'INSTANCE Module WITH a <- b'],
  ['LET', 'LET d == ... IN ...'], ['IF', 'IF cond THEN ... ELSE ...'],
  ['CASE', 'CASE cond -> ... [] OTHER -> ...'], ['CHOOSE', 'CHOOSE x \\in S : P(x)'],
  ['DEFINE', 'DEFINE Name == ...'], ['RECURSIVE', 'RECURSIVE F(_)'],
  ['LOCAL', 'LOCAL INSTANCE Integers'], ['WF_', 'WF_vars(A)'], ['SF_', 'SF_vars(A)'],
];

const PCAL_KEYWORD_COMPLETIONS = [
  ['algorithm', '(*--algorithm Name {\n  variables x = 0;\n\n  process (p \\in {1, 2}) {\n    step: x := x + 1;\n  }\n} *)', 'PlusCal C-syntax アルゴリズム'],
  ['variables', 'variables x = 0, y = {};'],
  ['process', 'process (p \\in {1, 2}) {\n  \n}'],
  ['procedure', 'procedure Name(arg) {\n  \n  return;'],
  ['while', 'while (cond) {\n  \n};'],
  ['if', 'if (cond) {\n  \n} else {\n  \n};'],
  ['either', 'either {\n  \n} or {\n  \n};'],
  ['with', 'with (x \\in S) {\n  \n};'],
  ['await', 'await (cond);'], ['when', 'when (cond);'], ['assert', 'assert (cond);'],
  ['print', 'print value;'], ['skip', 'skip;'], ['goto', 'goto label;'],
  ['call', 'call Proc(args);'], ['return', 'return;'],
  ['fair', 'fair process (p \\in S) {'],
  ['atomic', 'atomic {'],
  ['define', 'define {\n  \n}'],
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

const OPERATOR_DOCS = {};
for (const mod of Object.keys(STD_OPERATORS)) {
  for (const [name, doc] of Object.entries(STD_OPERATORS[mod])) {
    OPERATOR_DOCS[name] = `${mod}: ${doc}`;
  }
}

const ALL_KEYWORDS = new Set([...KEYWORDS, ...ATOMS]);
const MODULE_KEYWORDS = new Set(['SPECIFICATION', 'INIT', 'NEXT', 'INVARIANT', 'PROPERTY',
  'CONSTANT', 'CONSTANTS', 'SYMMETRY', 'VIEW', 'CONSTRAINT', 'ACTION_CONSTRAINT', 'ASSUME',
  'CHECK_DEADLOCK', 'POSTCONDITION', 'ALIAS', 'SPEC', 'INIT', 'NEXT']);

// ---------------------------------------------------------------------------
// Completion source
// ---------------------------------------------------------------------------

export function insideCommentOrString(text, pos) {
  const before = text.slice(0, pos);
  const lineStart = before.lastIndexOf('\n') + 1;
  if (before.slice(lineStart).includes('\\*')) return true;

  let depth = 0;
  for (let i = 0; i < before.length - 1; i++) {
    if (before[i] === '(' && before[i + 1] === '*') { depth++; i++; }
    else if (before[i] === '*' && before[i + 1] === ')') { depth = Math.max(0, depth - 1); i++; }
  }
  if (depth > 0) return true;

  let quotes = 0;
  for (let i = 0; i < before.length; i++) {
    if (before[i] === '"' && before[i - 1] !== '\\') quotes++;
  }
  return quotes % 2 === 1;
}

function specIdentifiers(doc) {
  const text = doc.toString();
  const ids = new Map();
  for (const m of text.matchAll(/\b[A-Za-z_][A-Za-z0-9_]*\b/g)) {
    const name = m[0];
    if (ALL_KEYWORDS.has(name)) continue;
    if (!ids.has(name)) ids.set(name, { label: name, type: 'variable', detail: 'このファイルの識別子' });
  }
  // label names inside PlusCal algorithms
  const start = text.indexOf('(*--algorithm');
  if (start >= 0) {
    const end = text.indexOf('} *)', start);
    const body = text.slice(start, end > 0 ? end : text.length);
    for (const m of body.matchAll(/^\s*([A-Za-z_]\w*)\s*:/gm)) {
      ids.set(m[1], { label: m[1], type: 'label', detail: 'PlusCal ラベル', boost: 2 });
    }
  }
  return ids;
}

export function makeTlaCompletionSource(getContext) {
  return (context) => {
    const text = context.state.doc.toString();
    if (insideCommentOrString(text, context.pos)) return null;

    const ws = getContext?.() || {};

    const line = context.state.doc.lineAt(context.pos);

    // After EXTENDS, complete module names (standard + local modules)
    const extendsMatch = /(?:^|\n)\s*EXTENDS\b([^=\n]*)$/.exec(text.slice(Math.max(0, line.from - 2000), context.pos));
    if (extendsMatch) {
      const word = context.matchBefore(/[A-Za-z_][A-Za-z0-9_]*/);
      const from = word ? word.from : context.pos;
      const modules = [...new Set([...MODULE_NAMES, ...(ws.modules || [])])];
      return {
        from,
        options: modules.map((m) => ({ label: m, type: 'namespace' })),
        validFor: /^[A-Za-z_][A-Za-z0-9_]*$/,
      };
    }

    const word = context.matchBefore(/\\?[A-Za-z_][A-Za-z0-9_]*/);
    if (!word && !context.explicit) return null;

    const options = [];
    const seen = new Set();
    const push = (opt) => {
      if (seen.has(opt.label)) return;
      seen.add(opt.label);
      options.push(opt);
    };

    // Lexical scope first: parameters, LET definitions and bound variables.
    for (const binding of visibleBindings(ws.scopes || [], context.pos)) {
      push({
        label: binding.name,
        type: binding.kind === 'operator' ? 'function' : 'variable',
        detail: `スコープ内 · ${binding.kind}`,
        boost: 4,
      });
    }

    // Definitions from the current file (cheap path for very large files).
    for (const symbol of ws.fileSymbols || []) {
      if (options.length >= 500) break;
      push({
        label: symbol.name,
        type: symbol.kind === 'operator' ? 'function' : 'variable',
        detail: `このファイル · ${symbol.kind}`,
        boost: 2,
      });
    }

    // Full-text identifiers make editing tolerant of incomplete definitions.
    // Skip the whole-document scan for very large files.
    if (text.length <= 300_000) {
      for (const opt of specIdentifiers(context.state.doc).values()) push(opt);
    }

    // Symbols defined in other workspace modules
    for (const s of ws.symbols || []) {
      if (options.length >= 500) break;
      if (!s.name || seen.has(s.name)) continue;
      push({
        label: s.name,
        type: s.kind === 'operator' ? 'function' : 'variable',
        detail: `${s.fileName} · ${s.kind}`,
      });
    }

    for (const [label, detail, apply] of PCAL_KEYWORD_COMPLETIONS) {
      push({ label, type: 'keyword', detail, info: detail, apply: apply || undefined, boost: 1 });
    }
    for (const [label, detail] of TLA_KEYWORD_COMPLETIONS) {
      push({ label, type: 'keyword', detail, info: detail });
    }
    for (const kw of ['TRUE', 'FALSE', 'BOOLEAN', 'STRING']) {
      push({ label: kw, type: 'atom' });
    }
    for (const [label, detail] of SYMBOLS) {
      push({ label, type: 'operator', detail, info: detail });
    }
    for (const mod of Object.keys(STD_OPERATORS)) {
      for (const [op, doc] of Object.entries(STD_OPERATORS[mod])) {
        push({ label: op, type: 'function', detail: doc, info: `EXTENDS ${mod}\n${doc}` });
      }
    }

    return {
      from: word ? word.from : context.pos,
      options,
      validFor: /^\\?[A-Za-z_][A-Za-z0-9_]*$/,
    };
  };
}

export function cfgCompletionSource(getSpecText) {
  return (context) => {
    const text = context.state.doc.toString();
    const line = context.state.doc.lineAt(context.pos);
    const before = text.slice(line.from, context.pos);
    const word = context.matchBefore(/[A-Za-z_][A-Za-z0-9_]*/);
    if (!word && !context.explicit) return null;

    const options = [];
    const seen = new Set();
    const push = (opt) => { if (!seen.has(opt.label)) { seen.add(opt.label); options.push(opt); } };

    for (const kw of MODULE_KEYWORDS) {
      push({ label: kw, type: 'keyword', detail: 'TLC 設定' });
    }
    for (const [label, apply] of [
      ['SPECIFICATION Spec', 'SPECIFICATION Spec'],
      ['INIT Init', 'INIT Init'],
      ['NEXT Next', 'NEXT Next'],
      ['INVARIANT Invariant', 'INVARIANT Invariant'],
      ['PROPERTY Property', 'PROPERTY Property'],
      ['CONSTANT N = 1', 'CONSTANT\n    N = 1'],
      ['CHECK_DEADLOCK FALSE', 'CHECK_DEADLOCK FALSE'],
    ]) {
      push({ label: label.split(' ')[0], type: 'keyword', detail: label, apply });
    }
    push({ label: 'TRUE', type: 'atom' });
    push({ label: 'FALSE', type: 'atom' });

    const spec = getSpecText?.() || '';
    for (const m of spec.matchAll(/\b[A-Za-z_][A-Za-z0-9_]*\b/g)) {
      if (ALL_KEYWORDS.has(m[0])) continue;
      push({ label: m[0], type: 'variable', detail: '仕様で定義された識別子' });
    }
    if (/^\s*$/.test(before) && options.length === 0) return null;
    return { from: word ? word.from : context.pos, options, validFor: /^[A-Za-z_][A-Za-z0-9_]*$/ };
  };
}

// ---------------------------------------------------------------------------
// Hover documentation
// ---------------------------------------------------------------------------

const HOVER_DOCS = {
  '\\in': '`x \\in S` — x は集合 S の要素',
  '\\notin': '`x \\notin S` — x は S の要素ではない',
  '\\subseteq': '`A \\subseteq B` — A は B の部分集合',
  '\\cup': '`A \\cup B` — 和集合',
  '\\cap': '`A \\cap B` — 積集合',
  '\\A': '`\\A x \\in S : P(x)` — 全称量化',
  '\\E': '`\\E x \\in S : P(x)` — 存在量化',
  '[]': '`[]P` — 常に P（時相演算子）',
  '<>': '`<>P` — いつか P',
  '~>': '`P ~> Q` — P が起こればいつか Q',
  '|->': '`x |-> e` — 関数/レコードのマッピング',
  EXCEPT: '`[f EXCEPT ![x] = v]` — 関数の更新',
  UNCHANGED: '`UNCHANGED x` — x が変化しない',
  ENABLED: '`ENABLED A` — アクション A が実行可能',
  Print: 'TLC: `Print(out, val)` — val を出力して返す',
  Len: 'Sequences: `Len(seq)` — 列の長さ',
  Cardinality: 'FiniteSets: `Cardinality(S)` — 有限集合の要素数',
};

export function hoverForWord(word) {
  const doc = HOVER_DOCS[word] || OPERATOR_DOCS[word];
  if (!doc) return null;
  return doc;
}
