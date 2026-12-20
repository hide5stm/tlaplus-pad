// Shared ASCII <-> Unicode operator mapping for TLA+ / PlusCal.
// The Unicode forms below are accepted by the pinned TLA+ Tools parser
// (SANY/TLC/PlusCal/REPL/Apalache). The prime symbol is intentionally not
// mapped because TLA+ Tools only accepts ASCII `'`.

export const TLA_UNICODE_OPERATORS = [
  // Canonical pairs verified against the pinned TLA+ Tools parser.
  // The first entry for a Unicode char is used for Unicode -> ASCII
  // conversion. Keep this list limited to syntax/semantics verified aliases:
  // \AA / \EE are temporal quantifiers and intentionally excluded, and
  // non-builtin comparisons such as \subset / \supseteq are documented in
  // the symbol dictionary but not auto-converted.
  { ascii: '<=>', unicode: '⇔' },
  { ascii: '=>', unicode: '⇒' },
  { ascii: '/\\', unicode: '∧' },
  { ascii: '\\/', unicode: '∨' },
  { ascii: '~', unicode: '¬' },
  { ascii: '<=', unicode: '≤' },
  { ascii: '>=', unicode: '≥' },
  { ascii: '/=', unicode: '≠' },
  { ascii: '\\in', unicode: '∈' },
  { ascii: '\\notin', unicode: '∉' },
  { ascii: '\\A', unicode: '∀' },
  { ascii: '\\E', unicode: '∃' },
  { ascii: '\\cup', unicode: '∪' },
  { ascii: '\\cap', unicode: '∩' },
  { ascii: '\\subseteq', unicode: '⊆' },
  { ascii: '[]', unicode: '□' },
  { ascii: '<>', unicode: '◇' },
  { ascii: '~>', unicode: '↝' },
  { ascii: '|->', unicode: '↦' },
  { ascii: '==', unicode: '≜' },
  { ascii: ':=', unicode: '≔' },
  { ascii: '<<', unicode: '⟨' },
  { ascii: '>>', unicode: '⟩' },
  { ascii: '\\times', unicode: '×' },
  { ascii: '\\div', unicode: '÷' },
  { ascii: '\\equiv', unicode: '≡' },
  // Verified ASCII aliases (not canonical on the Unicode -> ASCII side).
  { ascii: '\\leq', unicode: '≤' },
  { ascii: '\\geq', unicode: '≥' },
  { ascii: '\\land', unicode: '∧' },
  { ascii: '\\lor', unicode: '∨' },
  { ascii: '\\lnot', unicode: '¬' },
  { ascii: '\\neg', unicode: '¬' },
  { ascii: '\\union', unicode: '∪' },
  { ascii: '\\intersect', unicode: '∩' },
];

const ASCII_SORTED = [...TLA_UNICODE_OPERATORS].sort((a, b) => b.ascii.length - a.ascii.length);

export const ASCII_TO_UNICODE = new Map(ASCII_SORTED.map((p) => [p.ascii, p.unicode]));
export const UNICODE_TO_ASCII = new Map();
for (const pair of TLA_UNICODE_OPERATORS) {
  if (!UNICODE_TO_ASCII.has(pair.unicode)) UNICODE_TO_ASCII.set(pair.unicode, pair.ascii);
}

function isAlpha(ch) {
  return Boolean(ch && /[A-Za-z]/.test(ch));
}

function isIdentifierChar(ch) {
  return Boolean(ch && /[A-Za-z0-9_]/.test(ch));
}

function isModuleDelimiterLine(text, pos) {
  const lineStart = text.lastIndexOf('\n', Math.max(0, pos - 1)) + 1;
  let lineEnd = text.indexOf('\n', pos);
  if (lineEnd < 0) lineEnd = text.length;
  const line = text.slice(lineStart, lineEnd);
  const head = /^\s*={4,}/.exec(line);
  if (!head) return false;
  // Module terminator lines may carry trailing whitespace, \* line comments
  // and/or (* block comments *). Protect them from `==` -> `≜` conversion in
  // display, command and auto-input paths.
  const rest = line.slice(head[0].length);
  let i = 0;
  while (i < rest.length) {
    const ch = rest[i];
    const next = rest[i + 1];
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === '\\' && next === '*') return true;
    if (ch === '(' && next === '*') {
      let depth = 1;
      i += 2;
      while (i < rest.length && depth > 0) {
        if (rest[i] === '(' && rest[i + 1] === '*') { depth++; i += 2; }
        else if (rest[i] === '*' && rest[i + 1] === ')') { depth--; i += 2; }
        else i++;
      }
      continue;
    }
    return false;
  }
  return true;
}

export function asciiAliasBoundary(text, start, end) {
  const alias = text.slice(start, end);
  // Backslash-word aliases like \in must not match a prefix of \integer.
  if (alias.startsWith('\\') && /^\\[A-Za-z]/.test(alias)) {
    return !isAlpha(text[end]);
  }
  return true;
}

export function unicodeForAscii(token) {
  return ASCII_TO_UNICODE.get(token) || null;
}

export function asciiForUnicode(token) {
  return UNICODE_TO_ASCII.get(token) || null;
}

/**
 * Find operator matches in source order.
 * direction: 'ascii-to-unicode' | 'unicode-to-ascii'
 * Returns [{ from, to, insert, source }]
 */
export function findOperatorChanges(
  text,
  direction = 'ascii-to-unicode',
  { from = 0, to = text.length, skipCommentsAndStrings = true } = {},
) {
  const changes = [];
  const start = Math.max(0, Math.min(from, text.length));
  const end = Math.max(start, Math.min(to, text.length));
  const toUnicode = direction === 'ascii-to-unicode';
  let i = 0;

  const inRange = (a, b) => a >= start && b <= end;

  while (i < text.length) {
    const ch = text[i];
    const next = text[i + 1];

    if (skipCommentsAndStrings) {
      // (* nested block comment *)
      if (ch === '(' && next === '*') {
        let depth = 1;
        i += 2;
        while (i < text.length && depth > 0) {
          if (text[i] === '(' && text[i + 1] === '*') { depth++; i += 2; }
          else if (text[i] === '*' && text[i + 1] === ')') { depth--; i += 2; }
          else i++;
        }
        continue;
      }
      // \* line comment
      if (ch === '\\' && next === '*') {
        i += 2;
        while (i < text.length && text[i] !== '\n') i++;
        continue;
      }
      // "string literal"
      if (ch === '"') {
        i++;
        while (i < text.length) {
          if (text[i] === '\\') { i += 2; continue; }
          if (text[i] === '"') { i++; break; }
          i++;
        }
        continue;
      }
    }

    if (toUnicode) {
      let matched = null;
      for (const pair of ASCII_SORTED) {
        if (!text.startsWith(pair.ascii, i)) continue;
        if (!asciiAliasBoundary(text, i, i + pair.ascii.length)) continue;
        if (pair.ascii === '==' && isModuleDelimiterLine(text, i)) continue;
        matched = pair;
        break;
      }
      if (matched) {
        const j = i + matched.ascii.length;
        if (inRange(i, j) && matched.ascii !== matched.unicode) {
          changes.push({ from: i, to: j, insert: matched.unicode, source: matched.ascii });
        }
        i = j;
        continue;
      }
    } else if (UNICODE_TO_ASCII.has(ch)) {
      let ascii = UNICODE_TO_ASCII.get(ch);
      if (/^\\[A-Za-z]/.test(ascii)) {
        // Keep reverse-converted backslash-word operators from merging with
        // adjacent identifiers: ∀A -> \A A, x∈S -> x \in S.
        const prev = text[i - 1];
        const nextChar = text[i + 1];
        if (isIdentifierChar(prev)) ascii = ` ${ascii}`;
        if (isIdentifierChar(nextChar)) ascii = `${ascii} `;
      }
      if (inRange(i, i + 1)) {
        changes.push({ from: i, to: i + 1, insert: ascii, source: ch });
      }
      i++;
      continue;
    }
    i++;
  }
  return changes;
}

export function convertOperators(
  text,
  direction = 'ascii-to-unicode',
  options = {},
) {
  const changes = findOperatorChanges(text, direction, options);
  if (changes.length === 0) return text;
  let out = '';
  let pos = 0;
  for (const change of changes) {
    out += text.slice(pos, change.from) + change.insert;
    pos = change.to;
  }
  return out + text.slice(pos);
}

export function convertAsciiToUnicode(text, options = {}) {
  return convertOperators(text, 'ascii-to-unicode', options);
}

export function convertUnicodeToAscii(text, options = {}) {
  return convertOperators(text, 'unicode-to-ascii', options);
}

/** Longest ASCII alias ending at offset (used by typed auto-conversion). */
export function asciiOperatorEndingAt(text, offset) {
  const end = Math.max(0, Math.min(offset, text.length));
  for (const pair of ASCII_SORTED) {
    const start = end - pair.ascii.length;
    if (start < 0) continue;
    if (text.slice(start, end) !== pair.ascii) continue;
    if (!asciiAliasBoundary(text, start, end)) continue;
    if (pair.ascii === '==' && isModuleDelimiterLine(text, start)) continue;
    return { ...pair, from: start, to: end };
  }
  return null;
}
