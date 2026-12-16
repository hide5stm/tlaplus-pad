// TLA+ / PlusCal formatter.
// It intentionally keeps line structure and only performs safe rewrites:
// - trailing whitespace / leading tab cleanup, blank-line normalization
// - `==` spacing in operator definitions
// - indentation for operator bodies, LET/IN, logical bullets, IF/THEN/ELSE
// - brace-based indentation inside PlusCal (`(*--algorithm ... *)`) blocks
// Comments and string literals are not rewritten.

const TOP_LEVEL_RE = /^(?:----|====|EXTENDS\b|CONSTANT\b|CONSTANTS\b|VARIABLE\b|VARIABLES\b|ASSUME\b|THEOREM\b|LEMMA\b|PROPOSITION\b|COROLLARY\b|RECURSIVE\b|INSTANCE\b|LOCAL\b)/;
const TOP_DEF_RE = /^([A-Za-z_][A-Za-z0-9_]*)(\s*\([^)]*\))?\s*(==|≜)\s*(.*)$/;

function normalizeOneDef(line) {
  const m = TOP_DEF_RE.exec(line);
  if (!m) return line;
  const params = m[2] ? m[2].replace(/\s+/g, ' ').replace(/\s*\(/, '(').replace(/\)\s*$/, ')') : '';
  return `${m[1]}${params} ${m[3]}${m[4] ? ` ${m[4]}` : ''}`;
}

function normalizeDefinitionEq(line) {
  const letMatch = /^(LET\s+)(.*)$/.exec(line);
  if (letMatch) {
    const rest = normalizeOneDef(letMatch[2]);
    if (rest !== letMatch[2]) return `${letMatch[1]}${rest}`;
  }
  return normalizeOneDef(line);
}

function countBraces(line, { blockComments = true } = {}) {
  let open = 0;
  let close = 0;
  let quote = false;
  let escaped = false;
  let lineComment = false;
  let blockDepth = 0;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    const next = line[i + 1];
    if (lineComment) continue;
    if (blockDepth > 0) {
      if (blockComments && ch === '(' && next === '*') { blockDepth++; i++; }
      else if (ch === '*' && next === ')') { blockDepth--; i++; }
      continue;
    }
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') quote = false;
      continue;
    }
    if (ch === '"') { quote = true; continue; }
    if (ch === '\\' && next === '*') { lineComment = true; i++; continue; }
    if (blockComments && ch === '(' && next === '*') { blockDepth++; i++; continue; }
    if (ch === '{') open++;
    else if (ch === '}') close++;
  }
  return { open, close };
}

function leadingCloseBraces(line) {
  const m = /^(\s*)(\}+)/.exec(line);
  return m ? m[2].length : 0;
}

function normalizeBaseLines(text) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const hadFinalNewline = /\r?\n$/.test(text);
  const rawLines = text.replace(/\r\n/g, '\n').split('\n');
  const lines = [];
  let blankRun = 0;
  for (const raw of rawLines) {
    let line = raw.replace(/[ \t]+$/, '');
    line = line.replace(/^\t+/, (tabs) => '  '.repeat(tabs.length));
    if (line === '') {
      blankRun++;
      if (blankRun > 1) continue;
      lines.push('');
      continue;
    }
    blankRun = 0;
    lines.push(line);
  }
  return { lines, eol, hadFinalNewline };
}

export function formatTlaText(text, { ensureFinalNewline = false, indent = 2 } = {}) {
  if (typeof text !== 'string' || text === '') return text;
  const { lines, eol, hadFinalNewline } = normalizeBaseLines(text);
  const unit = ' '.repeat(indent);
  const out = [];

  let inPlusCal = false;
  let pcalDepth = 0;
  let blockCommentDepth = 0;

  let inDefinition = false;
  let letLevels = [];
  let pendingExtra = 0;
  let ifStack = [];

  const emit = (level, content) => {
    out.push(`${unit.repeat(Math.max(0, level))}${content}`);
  };

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (raw === '') {
      out.push('');
      continue;
    }
    const trimmed = raw.trim();
    const originalIndent = raw.length - raw.trimStart().length;

    // ---- PlusCal algorithm block (inside a TLA+ comment) ----
    if (!inPlusCal && /^\(\*--(?:fair\s+)?algorithm\b/.test(trimmed)) {
      inPlusCal = true;
      pcalDepth = 0;
      const depth = 0;
      emit(depth, trimmed);
      const { open, close } = countBraces(trimmed, { blockComments: false });
      pcalDepth = Math.max(0, pcalDepth + open - close);
      continue;
    }
    if (inPlusCal) {
      const closesComment = /\}\s*\*\)\s*$/.test(trimmed);
      const closes = leadingCloseBraces(trimmed);
      const depth = Math.max(0, pcalDepth - closes);
      emit(depth, trimmed);
      const { open, close } = countBraces(trimmed, { blockComments: false });
      pcalDepth = Math.max(0, pcalDepth + open - close);
      if (closesComment && pcalDepth === 0) inPlusCal = false;
      continue;
    }

    // ---- multi-line block comments: preserve contents ----
    if (blockCommentDepth > 0 || /^\(\*/.test(trimmed)) {
      if (blockCommentDepth > 0) out.push(raw);
      else emit(0, trimmed);
      let depth = blockCommentDepth;
      for (let j = 0; j < trimmed.length - 1; j++) {
        if (trimmed[j] === '(' && trimmed[j + 1] === '*') { depth++; j++; }
        else if (trimmed[j] === '*' && trimmed[j + 1] === ')') { depth = Math.max(0, depth - 1); j++; }
      }
      blockCommentDepth = depth;
      continue;
    }

    // ---- standalone comments preserve their relative indentation ----
    if (trimmed.startsWith('\\*')) {
      const level = inDefinition ? 1 + letLevels.length + pendingExtra : Math.floor(originalIndent / indent);
      emit(level, trimmed);
      continue;
    }

    const line = normalizeDefinitionEq(trimmed);
    const startsTopDef = TOP_DEF_RE.test(line);
    const isTopLevel = TOP_LEVEL_RE.test(line);

    if (isTopLevel || (startsTopDef && (letLevels.length === 0 || !inDefinition))) {
      inDefinition = startsTopDef;
      letLevels = [];
      pendingExtra = 0;
      ifStack = [];
      if (isTopLevel && !startsTopDef) inDefinition = false;
      emit(0, line);
      continue;
    }

    if (!inDefinition) {
      emit(0, line);
      continue;
    }

    // ---- inside a top-level operator definition ----
    let level = 1 + letLevels.length + pendingExtra;
    const currentIf = ifStack.length > 0 ? ifStack[ifStack.length - 1] : null;
    if (currentIf != null && pendingExtra > 0) level = currentIf + pendingExtra;
    const startsBullet = line.startsWith('\\/') || line.startsWith('/\\')
      || line.startsWith('∨') || line.startsWith('∧');

    if (line === 'IN' || /^IN\b/.test(line)) {
      const popped = letLevels.pop();
      pendingExtra = 0;
      if (popped != null) level = popped;
      else level = Math.max(1, level - 1);
      emit(level, line);
      if (line === 'IN') pendingExtra = 1;
      continue;
    }

    if (/^THEN\b/.test(line) || /^ELSE\b/.test(line)) {
      pendingExtra = 0;
      if (currentIf != null) level = currentIf;
      emit(level, line);
      const bare = /^(?:THEN|ELSE)\s*$/.test(line);
      if (bare || /(?:THEN|ELSE)\s*$/.test(line)) pendingExtra = 1;
      continue;
    }

    if (/^IF\b/.test(line) && !/\bTHEN\b/.test(line)) {
      pendingExtra = 0;
      emit(level, line);
      ifStack.push(level);
      pendingExtra = 1;
      continue;
    }

    if (startsBullet) {
      pendingExtra = 0;
      if (currentIf != null) level = currentIf;
      else level = 1 + letLevels.length;
      emit(level, line);
      if (/:\s*$/.test(line)) pendingExtra = 1;
      continue;
    }

    if (/^LET\b/.test(line)) {
      pendingExtra = 0;
      level = 1 + letLevels.length;
      emit(level, line);
      if (!/\bIN\b/.test(line)) letLevels.push(level);
      continue;
    }

    emit(level, line);
    pendingExtra = 0;
    if (/\bTHEN\s*$/.test(line) || /\bELSE\s*$/.test(line)) pendingExtra = 1;
    else if (/:\s*$/.test(line)) pendingExtra = 1;
  }

  while (out.length > 1 && out[out.length - 1] === '' && out[out.length - 2] === '') out.pop();
  let result = out.join(eol);
  if (ensureFinalNewline || hadFinalNewline) {
    result = result.replace(/(?:\r?\n)+$/, '');
    result += eol;
  }
  return result;
}
