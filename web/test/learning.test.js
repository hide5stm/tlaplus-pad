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
  isReplPromptComplete, canonicalizeReplValue, parseReplFrame,
} from '../src/learning/repl.js';
import { REPL_LESSONS } from '../src/learning/repl-lessons.js';
import { COURSE, SAMPLES, EXAMPLE_METADATA, validateExampleMetadata } from '../src/samples.js';
import { LANGUAGE_GUIDES } from '../src/learning/examples.generated.js';
import {
  validateRootManifest, validateExampleManifest, validateSpecModuleName,
  validateReplCourseData, validateGuideData,
} from '../../scripts/build-examples.mjs';
import { SPDX_LIST_METADATA, SPDX_LICENSE_IDS } from '../../shared/spdx-licenses.js';
import { checkExampleResult } from '../src/learning/example-check.js';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import CourseMetaDetails from '../src/learning/CourseMetaDetails.js';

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

test('temporal quantifiers and corrected dictionary content are accurate', () => {
  const temporalAll = lookupSymbol('\\AA');
  const temporalE = lookupSymbol('\\EE');
  assert.equal(temporalAll?.id, 'temporalAll');
  assert.equal(temporalE?.id, 'temporalE');
  assert.notEqual(temporalAll?.id, lookupSymbol('\\A')?.id);
  assert.notEqual(temporalE?.id, lookupSymbol('\\E')?.id);
  assert.equal(temporalAll?.unicode, null);
  assert.equal(temporalE?.unicode, null);
  assert.match(temporalAll?.detail || '', /TLC/);
  assert.match(temporalE?.detail || '', /TLC/);
  assert.match(symbolById('choose').name, /条件を満たす値/);
  assert.match(symbolById('choose').detail, /一意とは限り/);
  assert.match(symbolById('A').c, /C標準にはない/);
  assert.match(symbolById('E').c, /C標準にはない/);
  assert.match(symbolById('cup').c, /C標準にはない/);
  assert.match(symbolById('cap').c, /C標準にはない/);
  assert.match(symbolById('subset').detail, /定義が必要/);
  assert.match(symbolById('supseteq').detail, /定義が必要/);
  assert.match(symbolById('equiv').detail, /<=>/);
  assert.equal(symbolById('equiv').unicode, '≡');
});

test('tokenAt finds multi-character ASCII and Unicode operators at any character', () => {
  for (const token of ['<=>', '\\subseteq', '\\notin', '/\\', '\\/', '[]', '<>', '~>', '->', ':=', '|->', '\\AA', '\\EE']) {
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
  assert.equal(convertAsciiToUnicode('\\AA x : F'), '\\AA x : F');
  assert.equal(convertAsciiToUnicode('\\EE x : F'), '\\EE x : F');
  assert.equal(convertUnicodeToAscii('\\AA x : F'), '\\AA x : F');
  assert.equal(ASCII_TO_UNICODE.has('\\AA'), false);
  assert.equal(ASCII_TO_UNICODE.has('\\EE'), false);
  assert.equal(ASCII_TO_UNICODE.has('\\subset'), false);
  assert.equal(ASCII_TO_UNICODE.has('\\supseteq'), false);
  assert.equal(ASCII_TO_UNICODE.has('\\implies'), false);
  assert.equal(convertAsciiToUnicode('\\implies TRUE'), '\\implies TRUE');
  assert.equal(convertAsciiToUnicode('\\subset'), '\\subset');
  assert.equal(convertAsciiToUnicode('{1} \\union {2}'), '{1} ∪ {2}');
  assert.equal(convertAsciiToUnicode('{1} \\intersect {1}'), '{1} ∩ {1}');
  assert.equal(ASCII_TO_UNICODE.get('\\land'), '∧');
  assert.equal(UNICODE_TO_ASCII.get('∨'), '\\/');
  assert.equal(UNICODE_TO_ASCII.get('≤'), '<=');
});

test('Unicode reverse conversion keeps operator boundaries and block-comment delimiters', () => {
  assert.equal(convertUnicodeToAscii('∀A ∈ {1} : A = 1'), '\\A A \\in {1} : A = 1');
  assert.equal(convertUnicodeToAscii('x∈S'), 'x \\in S');
  assert.equal(convertUnicodeToAscii('A⊆B'), 'A \\subseteq B');
  assert.equal(convertUnicodeToAscii('P≡Q'), 'P \\equiv Q');
  assert.equal(convertAsciiToUnicode('\\A A \\in S : A = 1'), '∀ A ∈ S : A = 1');
  assert.equal(convertAsciiToUnicode('==== (* EOF *)'), '==== (* EOF *)');
  assert.equal(convertAsciiToUnicode('  ==== (* EOF *) \\* end'), '  ==== (* EOF *) \\* end');
  assert.equal(asciiOperatorEndingAt('==== (* EOF *)', 4), null);
  assert.equal(asciiOperatorEndingAt('  ==== (* EOF *)', 6), null);
});

test('conversion leaves comments, strings and module delimiters untouched', () => {
  const src = [
    '---- MODULE U ----',
    'EXTENDS Integers',
    '\\* comment \\/ => ==',
    '(* nested (* \\in *) comment *)',
    'S == "a \\/ b == c"',
    'Inv == x \\in {1, 2} /\\ x <= 3',
    '==== \\* End of module',
    '(*--algorithm P {\n  variables y = 0;\n  inc: y := y + 1;\n} *)',
  ].join('\n');
  const converted = convertAsciiToUnicode(src);
  assert.match(converted, /\\\* comment \\\/ => ==/);
  assert.match(converted, /\(\* nested \(\* \\in \*\) comment \*\)/);
  assert.match(converted, /S ≜ "a \\\/ b == c"/);
  assert.match(converted, /Inv ≜ x ∈ \{1, 2\} ∧ x ≤ 3/);
  assert.match(converted, /\n==== \\\* End of module/);
  assert.ok(converted.includes('inc: y := y + 1;'));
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
  assert.equal(asciiOperatorEndingAt('==== \\* End of module', 4), null);
});

test('REPL protocol frames strip only one trailing prompt and preserve string markers', () => {
  assert.deepEqual(parseReplFrame('TRUE\n(tla+) '), { complete: true, value: 'TRUE', raw: 'TRUE\n(tla+) ' });
  assert.equal(normalizeReplResult('TRUE\n(tla+) '), 'TRUE');
  assert.equal(normalizeReplResult('{1, 2, 3}\n(tla+) '), '{1, 2, 3}');
  assert.equal(parseReplFrame('\x1b[32mTRUE\x1b[0m\n(tla+) ').value, 'TRUE');
  assert.equal(parseReplFrame('TRUE\n(tla').complete, false);
  assert.equal(parseReplFrame('(tla+) TRUE\n(tla+) ').value, '(tla+) TRUE');
  assert.equal(parseReplFrame('"A(tla+) X"\n(tla+) ').value, '"A(tla+) X"');
  assert.equal(stripAnsi('\x1b[32mTRUE\x1b[0m'), 'TRUE');
  assert.equal(isReplPromptComplete('TRUE\n'), false);
  assert.equal(isReplPromptComplete('TRUE\n(tla+) '), true);
  assert.equal(isReplPromptComplete('line1\nline2\n(tla+) \n'), true);
  assert.equal(isReplPromptComplete('(tla+) TRUE\n(tla+) '), true);
});

test('REPL stale prefix mismatches do not fall back to the whole buffer', () => {
  const before = '(tla+)\n1\n(tla+)\n2\n(tla+) ';
  const older = '(tla+)\n1\n(tla+) ';
  assert.equal(extractReplResult(before, older), null);
  assert.equal(normalizeReplResult(older), '(tla+)\n1');
  assert.equal(extractReplResult('old', 'oldline1\nline2\n(tla+) '), 'line1\nline2');
  // Startup logs before an actual trailing prompt are not silently discarded
  // as if they were an inner prompt marker.
  assert.equal(extractReplResult('old', 'oldDec 16 warning\n(tla+) TRUE\n(tla+) '), 'Dec 16 warning\n(tla+) TRUE');
});

test('REPL result comparison is pure value comparison (T02-01..09)', () => {
  // T02-01/02: prompt-looking text inside values is never protocol.
  assert.equal(matchesReplExpected('"A(tla+) X"', '"B(tla+) X"'), false);
  assert.equal(matchesReplExpected('"A(tla+) X"', '"A(tla+) X"'), true);
  // T02-03: sets containing marker strings ignore set order.
  assert.equal(matchesReplExpected('{"(tla+) X", "Y"}', '{"Y", "(tla+) X"}'), true);
  // T02-04/05/06: tuples inside sets and nested containers.
  assert.equal(matchesReplExpected('{<<3, 4>>, <<1, 2>>}', '{<<1, 2>>, <<3, 4>>}'), true);
  assert.equal(matchesReplExpected('{<<4, 3>>, <<1, 2>>}', '{<<1, 2>>, <<3, 4>>}'), false);
  assert.equal(matchesReplExpected('{{<<2, 1>>}, {<<1, 2>>}}', '{{<<1, 2>>}, {<<2, 1>>}}'), true);
  // T02-07: commas, escapes and parentheses in strings are preserved.
  assert.equal(matchesReplExpected('{"a, b", "c\\\"d", "(x)"}', '{"(x)", "c\\\"d", "a, b"}'), true);
  assert.equal(matchesReplExpected('{"a, b"}', '{"a", "b"}'), false);
  // T02-08/09: incomplete/error/unknown frames and extracted values do not match.
  assert.equal(parseReplFrame('TRUE\n(tla').complete, false);
  assert.equal(matchesReplExpected('Error evaluating expression', 'TRUE'), false);
  assert.equal(matchesReplExpected('TRUE', 'FALSE'), false);
  assert.equal(matchesReplExpected('TRUE', 'TRUE'), true);
});

test('REPL comparison ignores simple set order but keeps tuple order', () => {
  assert.equal(matchesReplExpected('{3, 2, 1}', '{1, 2, 3}'), true);
  assert.equal(canonicalizeReplValue('{{2}, {1}}'), '{{1}, {2}}');
  assert.equal(matchesReplExpected('<<4, 2, 6>>', '<<2, 4, 6>>'), false);
  assert.equal(matchesReplExpected('<<2, 4, 6>>', '<<2, 4, 6>>'), true);
  assert.equal(matchesReplExpected('{<<3, 4>>, <<1, 2>>}', '{<<1, 2>>, <<3, 4>>}'), true);
  assert.equal(matchesReplExpected('{<<4, 3>>, <<1, 2>>}', '{<<1, 2>>, <<3, 4>>}'), false);
  assert.equal(canonicalizeReplValue('{{<<2, 1>>}, {<<1, 2>>}}'), '{{<<1, 2>>}, {<<2, 1>>}}');
  assert.equal(canonicalizeReplValue('{"a, b", "c"}'), '{"a, b", "c"}');
});

test('T02-10: pinned TLC REPL output fixture matches all 10 lesson expected values', async () => {
  const { readFileSync } = await import('node:fs');
  const fixture = JSON.parse(readFileSync(
    new URL('./fixtures/tlc-repl-frames.json', import.meta.url), 'utf8',
  ));
  assert.equal(fixture.frames.length, REPL_LESSONS.length);
  assert.deepEqual(
    fixture.frames.map((f) => f.id),
    REPL_LESSONS.map((l) => l.id),
  );
  for (const [i, lesson] of REPL_LESSONS.entries()) {
    const frame = fixture.frames[i];
    assert.equal(frame.expression, lesson.expression, lesson.id);
    assert.equal(frame.expected, lesson.expected, lesson.id);
    const parsed = parseReplFrame(frame.rawFresh);
    assert.equal(parsed.complete, true, lesson.id);
    assert.equal(parsed.value, frame.extracted, lesson.id);
    assert.equal(matchesReplExpected(parsed.value, lesson.expected), true, lesson.id);
    assert.match(parsed.value, /\S/, lesson.id);
  }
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
    assert.equal(lesson.mode, 'experience');
    for (const id of lesson.symbols || []) assert.ok(symbolById(id), `unknown symbol ${id}`);
  }
});

test('every example has valid provenance, license, references and limitations metadata', () => {
  for (const key of Object.keys(SAMPLES)) {
    assert.ok(EXAMPLE_METADATA[key], `missing metadata for sample ${key}`);
    assert.deepEqual(validateExampleMetadata(EXAMPLE_METADATA[key]), [], key);
  }
  for (const item of COURSE) {
    const meta = item.meta;
    assert.ok(meta, `missing meta for ${item.key}`);
    assert.deepEqual(validateExampleMetadata(meta), [], item.key);
    assert.ok(SAMPLES[item.key]?.meta === meta);
  }
  assert.match(EXAMPLE_METADATA['dining-deadlock'].limitations, /4 本のフォーク/);
  assert.match(EXAMPLE_METADATA['dining-safe'].limitations, /4 本のフォーク/);
  assert.doesNotMatch(EXAMPLE_METADATA['dining-deadlock'].limitations, /5 本/);
  assert.equal(EXAMPLE_METADATA.counter.provenance, 'unverified');
  // Third-party licenses such as CC BY 4.0 must be representable.
  const thirdParty = {
    license: 'CC-BY-4.0',
    provenance: 'third-party',
    provenanceNote: 'Raft specification by Diego Ongaro, used under CC BY 4.0',
    references: ['Diego Ongaro, raft.tla, https://github.com/ongardie/raft.tla'],
    limitations: 'Reduced 3-server model; not a full Raft implementation.',
    author: 'Diego Ongaro',
    sourceUrl: 'https://github.com/ongardie/raft.tla',
    sourceRevision: 'commit 6a8f7d1',
    modifications: 'Reduced to 3 servers and 2 terms',
    attribution: 'Raft specification by Diego Ongaro, CC BY 4.0',
  };
  assert.deepEqual(validateExampleMetadata(thirdParty), []);
  assert.notDeepEqual(validateExampleMetadata({ ...thirdParty, provenance: 'unknown' }), []);
  assert.notDeepEqual(validateExampleMetadata({ ...thirdParty, license: '' }), []);
  assert.notDeepEqual(validateExampleMetadata({ ...thirdParty, license: 'not a license!' }), []);
  for (const key of ['author', 'sourceUrl', 'sourceRevision', 'modifications', 'attribution']) {
    const broken = { ...thirdParty };
    delete broken[key];
    assert.notDeepEqual(validateExampleMetadata(broken), [], `missing ${key} must fail`);
  }
  assert.notDeepEqual(validateExampleMetadata({ ...thirdParty, sourceUrl: 'ftp://bad.example/x' }), []);
  assert.notDeepEqual(validateExampleMetadata({ ...thirdParty, sourceUrl: 'https://?' }), []);
  assert.notDeepEqual(validateExampleMetadata({ ...thirdParty, sourceUrl: '' }), []);
  assert.notDeepEqual(validateExampleMetadata({ ...thirdParty, sourceUrl: 'https://user:pass@example.org/x' }), []);
  assert.notDeepEqual(validateExampleMetadata({ ...thirdParty, license: 'not-a-license' }), []);
  assert.notDeepEqual(validateExampleMetadata({ ...thirdParty, provenance: 'adapted', author: '' }), []);
  assert.ok(EXAMPLE_METADATA.counter.licenseText.includes('MIT License'));
  assert.ok(SPDX_LIST_METADATA.licenseListVersion && SPDX_LICENSE_IDS.has('MIT'));
  assert.equal(SPDX_LICENSE_IDS.has('not-a-license'), false);
});

test('provenance/license UI renders attribution as text without executing HTML (T04-07)', () => {
  const meta = {
    license: 'CC-BY-4.0', provenance: 'third-party', provenanceNote: 'note',
    author: 'A <img src=x onerror=alert(1)>', sourceUrl: 'https://example.org/spec',
    sourceRevision: 'rev1', modifications: 'mod', references: ['ref'],
    limitations: 'limit', attribution: '<script>alert(1)</script>',
    licenseText: 'License <b>text</b>',
  };
  assert.deepEqual(validateExampleMetadata(meta), []);
  const html = renderToStaticMarkup(React.createElement(CourseMetaDetails, { meta }));
  assert.equal(html.includes('<script>alert(1)</script>'), false);
  assert.equal(html.includes('<img src=x onerror=alert(1)>'), false);
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(html.includes('License &lt;b&gt;text&lt;/b&gt;'));
});

test('example TLC result classifier rejects partial/error results', () => {
  assert.equal(checkExampleResult('success', { ok: true, stage: 'tlc', exhaustive: true, outcome: { kind: 'success', exhaustive: true } }).ok, true);
  assert.equal(checkExampleResult('success', { ok: true, stage: 'tlc', exhaustive: false, outcome: { kind: 'success-bounded', exhaustive: false } }).ok, false);
  assert.equal(checkExampleResult('success', { ok: false, stage: 'tlc', error: 'timeout', outcome: { kind: 'error' } }).ok, false);
  assert.equal(checkExampleResult('success', { ok: false, stage: 'sandbox', error: 'timeout' }).ok, false);
  assert.equal(checkExampleResult('invariant-violation', { ok: false, stage: 'tlc', outcome: { kind: 'invariant-violation', conclusive: true } }).ok, true);
  assert.equal(checkExampleResult('invariant-violation', { ok: false, stage: 'tlc', outcome: { kind: 'deadlock' } }).ok, false);
  assert.equal(checkExampleResult('deadlock', { ok: false, stage: 'tlc', outcome: { kind: 'deadlock', conclusive: true } }).ok, true);
  assert.equal(checkExampleResult('deadlock', { ok: false, stage: 'tlc', outcome: { kind: 'analysis-failed' } }).ok, false);
});

test('external state-machine examples are included in the generated course', () => {
  assert.equal(COURSE.length, 10);
  const expected = {
    'simple-counter': ['08', 'success'],
    'traffic-light': ['09', 'success'],
    'producer-consumer': ['10', 'success'],
  };
  for (const [id, [chapter, outcome]] of Object.entries(expected)) {
    const item = COURSE.find((c) => c.key === id);
    assert.ok(item, `missing course item ${id}`);
    assert.equal(item.chapter, chapter);
    assert.equal(item.expected, outcome);
    assert.ok(SAMPLES[id]?.spec.includes('MODULE'));
    assert.ok(SAMPLES[id]?.cfg.includes('SPECIFICATION') || SAMPLES[id]?.cfg.includes('INIT'));
    assert.deepEqual(validateExampleMetadata(item.meta), []);
  }
  assert.match(SAMPLES['simple-counter'].spec, /SimpleCounter/);
  assert.match(SAMPLES['traffic-light'].spec, /TrafficLight/);
  assert.match(SAMPLES['traffic-light'].spec, /VARIABLE ns, ew, phase/);
  assert.match(SAMPLES['producer-consumer'].spec, /ProducerConsumer/);
  assert.match(SAMPLES['producer-consumer'].cfg, /BufferSize = 2/);
});

test('external language comparison guides contain C / PlusCal / TLA+ content', () => {
  assert.ok(LANGUAGE_GUIDES.title.includes('C'));
  assert.ok(LANGUAGE_GUIDES.guides.length >= 3);
  assert.equal(new Set(LANGUAGE_GUIDES.guides.map((g) => g.id)).size, LANGUAGE_GUIDES.guides.length);
  for (const guide of LANGUAGE_GUIDES.guides) {
    assert.ok(guide.title && guide.scenario);
    assert.ok(guide.c && guide.pluscal && guide.tla);
    assert.ok(guide.points.length >= 3);
    assert.ok(guide.pitfalls.length >= 2);
  }
  const ids = LANGUAGE_GUIDES.guides.map((g) => g.id);
  assert.deepEqual(ids, ['conditional-increment', 'atomic-two-steps', 'guard-bounded-counter']);
});

test('example generator validators reject malformed data', () => {
  const root = {
    schemaVersion: 1,
    examples: ['counter'],
    replCourse: 'repl/lessons.json',
    languageGuides: 'guides/language-comparison.json',
  };
  assert.doesNotThrow(() => validateRootManifest(root));
  assert.throws(() => validateRootManifest({ ...root, schemaVersion: 2 }), /schemaVersion/);
  assert.throws(() => validateRootManifest({ ...root, examples: ['counter', 'counter'] }), /duplicate/);
  assert.throws(() => validateRootManifest({ ...root, examples: ['../escape'] }), /invalid id/);

  const manifest = {
    id: 'demo', chapter: '01', title: 'T', level: '入門', goal: 'G', expected: 'success',
    concepts: ['a'], sampleName: 'S', spec: 'Demo.tla', cfg: 'Demo.cfg',
    license: 'MIT', provenance: 'unverified', provenanceNote: 'n', references: ['r'], limitations: 'l',
  };
  assert.doesNotThrow(() => validateExampleManifest(manifest, 'demo'));
  assert.throws(() => validateExampleManifest({ ...manifest, concepts: [null] }, 'demo'), /concepts/);
  assert.throws(() => validateExampleManifest({ ...manifest, expected: 'other' }, 'demo'), /expected/);
  assert.throws(() => validateExampleManifest({ ...manifest, id: 'other' }, 'demo'), /must match/);
  assert.doesNotThrow(() => validateSpecModuleName('---- MODULE Demo ----\n====\n', 'Demo.tla'));
  assert.throws(() => validateSpecModuleName('---- MODULE Wrong ----\n====\n', 'Demo.tla'), /does not match/);

  const repl = {
    mode: 'experience',
    lessons: [{
      id: '00-01', title: 'T', expression: 'TRUE', expected: 'TRUE',
      prompt: 'P', hint: 'H', concepts: ['c'], symbols: ['or'],
    }],
  };
  assert.doesNotThrow(() => validateReplCourseData(repl));
  assert.throws(() => validateReplCourseData({ ...repl, mode: '' }), /mode/);
  assert.throws(() => validateReplCourseData({
    ...repl,
    lessons: [{ ...repl.lessons[0], symbols: [null] }],
  }), /symbols/);

  const guides = {
    title: 'Title',
    intro: 'Intro',
    guides: [{
      id: 'demo', title: 'D', scenario: 'S', c: 'c', pluscal: 'p', tla: 't',
      points: [{ language: 'C', text: 'point' }],
      pitfalls: ['pitfall'],
    }],
  };
  assert.doesNotThrow(() => validateGuideData(guides));
  assert.throws(() => validateGuideData({
    ...guides,
    guides: [{ ...guides.guides[0], points: [null] }],
  }), /points/);
  assert.throws(() => validateGuideData({
    ...guides,
    guides: [{ ...guides.guides[0], pitfalls: [{}] }],
  }), /pitfalls/);
  assert.throws(() => validateGuideData({
    ...guides,
    guides: [{ ...guides.guides[0], id: 'BAD ID' }],
  }), /invalid guide id/);
});
