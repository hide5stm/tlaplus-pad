import { Parser, Language } from 'web-tree-sitter';
import coreWasmUrl from 'web-tree-sitter/web-tree-sitter.wasm?url';
import tlaWasmUrl from '@lumis-sh/wasm-tlaplus/tree-sitter-tlaplus.wasm?url';

let parserPromise = null;

export function getParser() {
  if (!parserPromise) {
    parserPromise = (async () => {
      await Parser.init({ locateFile: () => coreWasmUrl });
      const language = await Language.load(tlaWasmUrl);
      const parser = new Parser();
      parser.setLanguage(language);
      return parser;
    })().catch((err) => {
      console.warn('tree-sitter-tlaplus の読み込みに失敗しました。簡易 lint で動作します。', err);
      parserPromise = null;
      throw err;
    });
  }
  return parserPromise;
}

function nodeText(text, node, limit = 48) {
  const raw = text.slice(node.startIndex, node.endIndex).replace(/\s+/g, ' ').trim();
  return raw.length > limit ? `${raw.slice(0, limit)}…` : raw;
}

function collectParseErrors(node, text, out) {
  if (out.length >= 100) return;
  if (node.type === 'ERROR') {
    out.push({
      from: Math.min(node.startIndex, text.length),
      to: Math.max(node.endIndex, node.startIndex + 1),
      severity: 'error',
      source: 'tree-sitter',
      message: nodeText(text, node)
        ? `構文エラー: 解釈できない入力 "${nodeText(text, node)}"`
        : '構文エラー',
    });
    return;
  }
  if (node.isMissing) {
    out.push({
      from: Math.min(node.startIndex, text.length),
      to: Math.min(Math.max(node.endIndex, node.startIndex + 1), text.length),
      severity: 'error',
      source: 'tree-sitter',
      message: `"${node.type}" が不足しています`,
    });
    return;
  }
  for (const child of node.children) collectParseErrors(child, text, out);
}

function lineStartOffsets(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1);
  return starts;
}

function offsetOf(starts, line, col = 1) {
  const base = starts[Math.min(Math.max(line - 1, 0), starts.length - 1)] ?? 0;
  return base + Math.max(col - 1, 0);
}

export function manualLint(text) {
  const out = [];
  if (!text.trim()) return out;
  const starts = lineStartOffsets(text);
  const module = /^\s*----\s*MODULE\s+([A-Za-z][A-Za-z0-9_]*)\s*----/m.exec(text);
  if (!module) {
    out.push({
      from: 0, to: Math.min(text.length, 40), severity: 'warning', source: 'studio',
      message: 'モジュール宣言がありません: "---- MODULE Name ----" で始めてください',
    });
  }
  if (!/^\s*={4,}\s*$/m.test(text)) {
    out.push({
      from: Math.max(0, text.length - 1), to: text.length, severity: 'warning', source: 'studio',
      message: 'モジュール終端 "====" がありません',
    });
  }

  const algo = text.indexOf('(*--algorithm');
  if (algo >= 0) {
    const close = text.indexOf('} *)', algo);
    if (close < 0) {
      out.push({
        from: algo, to: algo + 14, severity: 'error', source: 'studio',
        message: 'PlusCal アルゴリズムが "} *)" で閉じられていません',
      });
    } else {
      const body = text.slice(algo, close);
      const labels = new Map();
      for (const m of body.matchAll(/^\s*([A-Za-z_]\w*)\s*:/gm)) {
        const name = m[1];
        const line = text.slice(0, algo + m.index).split('\n').length;
        if (labels.has(name)) {
          out.push({
            from: offsetOf(starts, line, 1), to: offsetOf(starts, line, 40),
            severity: 'warning', source: 'studio',
            message: `ラベル "${name}" が重複しています`,
          });
        } else {
          labels.set(name, line);
        }
      }
    }
  }

  // Unbalanced block comments (rough but useful while typing)
  let depth = 0;
  for (let i = 0; i < text.length - 1; i++) {
    if (text[i] === '(' && text[i + 1] === '*') { depth++; i++; }
    else if (text[i] === '*' && text[i + 1] === ')') { depth = Math.max(0, depth - 1); i++; }
  }
  if (depth > 0) {
    out.push({
      from: Math.max(0, text.lastIndexOf('(*')), to: text.length,
      severity: 'warning', source: 'studio',
      message: 'ブロックコメント "(* ... *)" が閉じられていません',
    });
  }

  return out;
}

/**
 * Local (fast) lint: tree-sitter syntax errors + studio rules.
 * Returns CodeMirror diagnostics ({from,to,severity,message,source}).
 */
export async function localLint(text) {
  const diagnostics = [];
  try {
    const parser = await getParser();
    const tree = parser.parse(text);
    try {
      if (tree.rootNode.hasError) collectParseErrors(tree.rootNode, text, diagnostics);
    } finally {
      tree.delete?.();
    }
  } catch {
    // tree-sitter unavailable: fall back to the rules below
  }
  diagnostics.push(...manualLint(text));
  return dedupe(diagnostics);
}

function dedupe(diagnostics) {
  const seen = new Set();
  const out = [];
  for (const d of diagnostics) {
    const key = `${d.from}:${d.to}:${d.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(d);
  }
  return out.sort((a, b) => a.from - b.from || a.to - b.to);
}

export function lineColToOffset(text, line, col = 1) {
  const starts = lineStartOffsets(text);
  return Math.min(offsetOf(starts, line, col), text.length);
}
