import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SYMBOL_DICTIONARY, SYMBOL_CATEGORIES, lookupSymbol, symbolsByCategory,
  symbolCompletionOptions, tokenAt, symbolById, symbolMatches,
} from '../src/learning/symbols.js';
import {
  convertAsciiToUnicode, convertUnicodeToAscii, findOperatorChanges,
  asciiOperatorEndingAt, ASCII_TO_UNICODE, UNICODE_TO_ASCII,
} from '../../shared/tla-unicode.js';
import {
  extractReplResult, matchesReplExpected, normalizeReplResult, stripAnsi,
} from '../src/learning/repl.js';
import { REPL_LESSONS } from '../src/learning/repl-lessons.js';
import { COURSE, SAMPLES, EXAMPLE_METADATA } from '../src/samples.js';

test('symbol dictionary is unique and complete', () => {
  const ids = SYMBOL_DICTIONARY.map((entry) => entry.id);
  assert.equal(new Set(ids).size, ids.length);
  const ascii = SYMBOL_DICTIONARY.map((entry) => entry.ascii);
  assert.equal(new Set(ascii).size, ascii.length);
  for (const entry of SYMBOL_DICTIONARY) {
    assert.ok(entry.id && entry.ascii && entry.name, `missing fields: ${entry.ascii}`);
    assert.ok(entry.category && SYMBOL_CATEGORIES.some((c) => c.id === entry.category));
    assert.ok(entry.summary, `missing summary: ${entry.id}`);
  }
  const groups = symbolsByCategory({ paletteOnly: true });
  assert.ok(groups.length >= 5);
  assert.ok(groups.some((g) => g.id === 'logic' && g.entries.length >= 5));
  assert.ok(groups.some((g) => g.id === 'std' && g.entries.length > 0));
});

test('symbol lookup resolves ASCII, Unicode and aliases to the same entry', () => {
  assert.equal(lookupSymbol('\\/')?.id, 'or');
  assert.equal(lookupSymbol('∨')?.id, 'or');
  assert.equal(lookupSymbol('\\lor')?.id, 'or');
  assert.equal(lookupSymbol('/\\')?.id, 'and');
  assert.equal(lookupSymbol('∧')?.id, 'and');
  assert.equal(lookupSymbol('=>')?.id, 'implies');
  assert.equal(lookupSymbol('⇒')?.id, 'implies');
  assert.equal(lookupSymbol('\\notin')?.id, 'notin');
  assert.equal(lookupSymbol('∉')?.id, 'notin');
  assert.equal(lookupSymbol('\\leq')?.id, 'leq');
  assert.equal(lookupSymbol('≤')?.id, 'leq');
  assert.equal(lookupSymbol('Len')?.category, 'std');
  assert.equal(lookupSymbol('UNCHANGED')?.id, 'unchanged');
  assert.equal(lookupSymbol('no-such-symbol'), null);
});

test('tokenAt finds multi-character ASCII and Unicode operators at any character', () => {
  for (const token of ['<=>', '\\subseteq', '\\notin', '/\\', '\\/', '[]', '<>', '~>', '->', ':=', '|->']) {
    const line = `x ${token} y`;
    for (let i = 2; i < 2 + token.length; i++) {
      const match = tokenAt(line, i);
      assert.equal(match?.token, token, `line=${line} pos=${i}`);
    }
  }
  for (const token of ['∨', '∧', '⇒', '⇔', '∈', '∉', '∀', '∃', '∪', '∩', '≤', '≥', '≠', '□', '◇', '↝', '↦', '≜', '≔']) {
    const line = `x ${token} y`;
    assert.equal(tokenAt(line, 2)?.token, token);
  }
  assert.equal(tokenAt('x \\/ y', 4)?.token, '\\/');
  assert.equal(tokenAt('x \\/ y', 1), null);
  assert.equal(tokenAt('UNCHANGED x', 0)?.entry.id, 'unchanged');
  assert.equal(tokenAt('x\' = 1', 1)?.entry.id, 'prime');
  assert.equal(tokenAt('MyLen', 2), null);
});

test('symbol completion includes ASCII and Unicode operator forms', () => {
  const options = symbolCompletionOptions();
  const labels = new Set(options.map((o) => o.label));
  assert.ok(labels.has('\\subseteq'));
  assert.ok(labels.has('\\in'));
  assert.ok(labels.has('∨'));
  assert.ok(labels.has('∈'));
  assert.ok(labels.has('Len'));
  const or = options.find((o) => o.label === '\\/');
  assert.match(or.detail, /論理和/);
});

test('ASCII <-> Unicode conversion handles longest matches and aliases', () => {
  assert.equal(convertAsciiToUnicode('TRUE \\/ FALSE'), 'TRUE ∨ FALSE');
  assert.equal(convertAsciiToUnicode('TRUE /\\ FALSE'), 'TRUE ∧ FALSE');
  assert.equal(convertAsciiToUnicode('x <=> y'), 'x ⇔ y');
  assert.equal(convertAsciiToUnicode('x => y'), 'x ⇒ y');
  assert.equal(convertAsciiToUnicode('x <= y >= z'), 'x ≤ y ≥ z');
  assert.equal(convertAsciiToUnicode('x \\notin S'), 'x ∉ S');
  assert.equal(convertAsciiToUnicode('x \\in S'), 'x ∈ S');
  assert.equal(convertAsciiToUnicode('\\A x \\in S : x \\in S'), '∀ x ∈ S : x ∈ S');
  assert.equal(convertAsciiToUnicode('x ~> y'), 'x ↝ y');
  assert.equal(convertAsciiToUnicode('~x'), '¬x');
  assert.equal(convertAsciiToUnicode('[x \\in S |-> x]'), '[x ∈ S ↦ x]');
  assert.equal(convertAsciiToUnicode('x := x + 1'), 'x ≔ x + 1');
  assert.equal(convertAsciiToUnicode('<<1, 2>>'), '⟨1, 2⟩');
  assert.equal(ASCII_TO_UNICODE.get('\\land'), '∧');
  assert.equal(UNICODE_TO_ASCII.get('∨'), '\\/');
  assert.equal(UNICODE_TO_ASCII.get('≤'), '<=');
});

test('conversion leaves comments, strings and module delimiters untouched', () => {
  const src = [
    '---- MODULE U ----',
    'EXTENDS Integers',
    '\\* comment \\/ => ==',
    '(* nested (* \\in *) comment *)',
    'S == "a \\/ b == c"',
    'Inv == x \\in {1, 2} /\\ x <= 3',
    '====',
  ].join('\n');
  const converted = convertAsciiToUnicode(src);
  assert.match(converted, /\\\* comment \\\/ => ==/);
  assert.match(converted, /\(\* nested \(\* \\in \*\) comment \*\)/);
  assert.match(converted, /S ≜ "a \\\/ b == c"/);
  assert.match(converted, /Inv ≜ x ∈ \{1, 2\} ∧ x ≤ 3/);
  assert.match(converted, /\n====$/);
  const back = convertUnicodeToAscii(converted);
  assert.equal(back, src);
});

test('conversion supports selection ranges and typed token ending', () => {
  const text = 'A == x \\/ y /\\ z\nB == 1';
  const changes = findOperatorChanges(text, 'ascii-to-unicode', { from: 5, to: 14 });
  assert.deepEqual(changes.map((c) => [c.from, c.to, c.insert]), [
    [7, 9, '∨'],
    [12, 14, '∧'],
  ]);
  const ending = asciiOperatorEndingAt('x \\/', 4);
  assert.equal(ending?.ascii, '\\/');
  assert.equal(ending?.unicode, '∨');
  assert.equal(asciiOperatorEndingAt('x \\notin', 9)?.ascii, '\\notin');
  assert.equal(asciiOperatorEndingAt('x <=>', 5)?.ascii, '<=>');
  assert.equal(asciiOperatorEndingAt('Foo ==', 6)?.ascii, '==');
  assert.equal(asciiOperatorEndingAt('====', 4), null);
  assert.equal(asciiOperatorEndingAt('  ====', 6), null);
});

test('REPL result extraction strips prompts and startup logs', () => {
  assert.equal(normalizeReplResult('TRUE\n(tla+) '), 'TRUE');
  assert.equal(normalizeReplResult('{1, 2, 3}\n(tla+) '), '{1, 2, 3}');
  assert.equal(stripAnsi('\x1b[32mTRUE\x1b[0m'), 'TRUE');
  assert.equal(
    extractReplResult('old\x1b[0m', 'old\x1b[0mDec 16 warning\n(tla+) TRUE\n(tla+) '),
    'TRUE',
  );
  assert.equal(matchesReplExpected('TRUE\n(tla+) ', 'TRUE'), true);
  assert.equal(matchesReplExpected('FALSE\n(tla+) ', 'TRUE'), false);
});

test('Level 0 REPL exercises are complete and well-formed', () => {
  assert.equal(REPL_LESSONS.length, 10);
  assert.equal(new Set(REPL_LESSONS.map((l) => l.id)).size, 10);
  const expected = {
    '00-01': ['TRUE \\/ FALSE', 'TRUE'],
    '00-02': ['TRUE /\\ FALSE', 'FALSE'],
    '00-03': ['~FALSE', 'TRUE'],
    '00-04': ['FALSE => TRUE', 'TRUE'],
    '00-05': ['2 \\in {1, 2, 3}', 'TRUE'],
    '00-06': ['{1, 2} \\cup {2, 3}', '{1, 2, 3}'],
    '00-07': ['\\A x \\in 1..3 : x > 0', 'TRUE'],
    '00-08': ['\\E x \\in 1..3 : x = 4', 'FALSE'],
    '00-09': ['[x \\in 1..3 |-> x * 2]', '<<2, 4, 6>>'],
    '00-10': ['Len(<<10, 20, 30>>)', '3'],
  };
  for (const lesson of REPL_LESSONS) {
    assert.deepEqual([lesson.expression, lesson.expected], expected[lesson.id], lesson.id);
    assert.ok(lesson.title && lesson.prompt && lesson.hint);
    for (const id of lesson.symbols || []) assert.ok(symbolById(id), `unknown symbol ${id}`);
  }
});

test('every example has provenance, license, references and limitations metadata', () => {
  const allowedProvenance = new Set(['original', 'adapted', 'third-party', 'unverified']);
  for (const key of Object.keys(SAMPLES)) {
    assert.ok(EXAMPLE_METADATA[key], `missing metadata for sample ${key}`);
  }
  for (const item of COURSE) {
    const meta = item.meta;
    assert.ok(meta, `missing meta for ${item.key}`);
    assert.equal(meta.license, 'MIT');
    assert.ok(allowedProvenance.has(meta.provenance));
    assert.ok(Array.isArray(meta.references) && meta.references.length > 0);
    assert.ok(typeof meta.limitations === 'string' && meta.limitations.length > 10);
    assert.ok(SAMPLES[item.key]?.meta === meta);
  }
});
