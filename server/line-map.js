function lineAt(text, offset) {
  let line = 1;
  for (let i = 0; i < offset && i < text.length; i++) {
    if (text[i] === '\n') line++;
  }
  return line;
}

/**
 * Build a mapping from generated (post-pcal) TLA+ positions back to the
 * original PlusCal source. For pure TLA+ files this is an identity mapping.
 */
export function buildLineMap(original, translated) {
  const info = {
    translated: false,
    identity: true,
    labels: new Map(),
    processes: new Map(),
    generated: [],
    algorithmLine: 1,
    translationStartLine: null,
  };
  if (original === translated) return info;

  const markerIndex = translated.indexOf('\\* BEGIN TRANSLATION');
  if (markerIndex < 0) return info;

  info.translated = true;
  info.identity = false;
  info.translationStartLine = lineAt(translated, markerIndex);

  // Locate labels and processes in the original PlusCal block.
  const originalLines = original.split(/\r?\n/);
  const algorithmIndex = originalLines.findIndex((l) => /\(\*--\s*algorithm|--fair\s+algorithm/.test(l));
  info.algorithmLine = algorithmIndex >= 0 ? algorithmIndex + 1 : 1;
  const start = algorithmIndex >= 0 ? algorithmIndex : 0;

  for (let i = start; i < originalLines.length; i++) {
    const line = originalLines[i];
    if (/\}\s*\*\)/.test(line) && i > start) break;
    const proc = /^\s*process\s*\(\s*([A-Za-z_][A-Za-z0-9_]*)/.exec(line);
    if (proc) {
      info.processes.set(proc[1], { line: i + 1, col: line.indexOf(proc[1]) + 1 });
      continue;
    }
    const label = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*:(?!=)/.exec(line);
    if (label) {
      info.labels.set(label[1], { line: i + 1, col: line.indexOf(label[1]) + 1 });
    }
  }

  // Generated operator definitions in the translation block.
  const translatedLines = translated.split(/\r?\n/);
  for (let i = info.translationStartLine; i < translatedLines.length; i++) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)(?:\([^)]*\))?\s*==/.exec(translatedLines[i]);
    if (m) info.generated.push({ name: m[1], line: i + 1 });
  }
  return info;
}

export function mapPosition(info, line, col = 1) {
  if (!info || info.identity || !info.translated) return { line, col };
  if (line < info.translationStartLine) return { line, col };

  let def = null;
  for (const candidate of info.generated) {
    if (candidate.line <= line) def = candidate;
    else break;
  }

  if (def) {
    const label = info.labels.get(def.name);
    if (label) return { line: label.line, col: label.col };
    const proc = info.processes.get(def.name);
    if (proc) return { line: proc.line, col: proc.col };
  }

  return { line: info.algorithmLine || 1, col: 1 };
}

/**
 * Rewrite "line N, col M ... of module X" locations in TLC coverage output
 * so they point at the original PlusCal source.
 */
export function mapCoverageText(text, moduleMap = new Map(), lineMaps = {}) {
  if (!text) return '';
  let currentModule = null;
  return text.split(/\r?\n/).map((line) => {
    const moduleMatch = /of module ([A-Za-z_][A-Za-z0-9_]*)/.exec(line);
    if (moduleMatch) currentModule = moduleMatch[1];
    const file = currentModule ? moduleMap.get(currentModule) : null;
    const info = file ? lineMaps[file] : null;
    if (!info || info.identity) return line;
    return line.replace(/line\s+(\d+),\s*col\s+(\d+)/g, (whole, l, c) => {
      const mapped = mapPosition(info, Number(l), Number(c));
      return `line ${mapped.line}, col ${mapped.col}`;
    });
  }).join('\n');
}
