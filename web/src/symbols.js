import { getParser } from './analysis.js';

function textSignature(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${text.length}:${(hash >>> 0).toString(16)}`;
}

function lineStarts(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1);
  return starts;
}

function posOf(starts, offset) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= offset) lo = mid;
    else hi = mid - 1;
  }
  return { line: lo + 1, col: offset - starts[lo] + 1 };
}

export function wordAt(text, pos) {
  let start = Math.max(0, Math.min(pos, text.length));
  let end = start;
  while (start > 0 && /[A-Za-z0-9_]/.test(text[start - 1])) start--;
  while (end < text.length && /[A-Za-z0-9_]/.test(text[end])) end++;
  const word = text.slice(start, end);
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(word)) return null;
  return { word, from: start, to: end };
}

/**
 * Extract definitions and identifier references from one TLA+ / PlusCal file.
 * Returns { symbols, refs } with offsets plus line/col information.
 */
export async function analyzeTlaFile(fileId, fileName, text) {
  const parser = await getParser();
  const tree = parser.parse(text);
  const starts = lineStarts(text);
  const symbols = [];
  const refs = [];
  const scopes = [];
  const defKeys = new Set();
  const refKeys = new Set();

  const keyOf = (node) => `${node.startIndex}:${node.endIndex}`;

  const symbolInfo = (node, kind, scopeDepth = 0) => {
    const p = posOf(starts, node.startIndex);
    return {
      fileId,
      fileName,
      name: node.text,
      kind,
      scopeDepth,
      from: node.startIndex,
      to: node.endIndex,
      line: p.line,
      col: p.col,
    };
  };

  const addSymbol = (node, kind, scopeDepth = 0) => {
    if (!node || node.type !== 'identifier') return null;
    const key = keyOf(node);
    if (defKeys.has(key)) return null;
    defKeys.add(key);
    const info = symbolInfo(node, kind, scopeDepth);
    symbols.push(info);
    return info;
  };

  const addScope = (from, to, bindings) => {
    if (!bindings || bindings.length === 0 || from >= to) return;
    scopes.push({ from, to, bindings });
  };

  const boundInfos = (node, scopeDepth) => node.namedChildren
    .filter((c) => c.type === 'quantifier_bound')
    .flatMap((bound) => bound.namedChildren.filter((c) => c.type === 'identifier'))
    .map((id) => symbolInfo(id, 'boundVar', scopeDepth));

  const addRef = (node, kind = 'ref') => {
    if (!node) return;
    const key = keyOf(node);
    if (refKeys.has(key)) return;
    refKeys.add(key);
    const p = posOf(starts, node.startIndex);
    const lineText = text.slice(starts[p.line - 1], text.indexOf('\n', node.startIndex) === -1 ? text.length : text.indexOf('\n', node.startIndex));
    refs.push({
      fileId,
      fileName,
      name: node.text,
      kind,
      from: node.startIndex,
      to: node.endIndex,
      line: p.line,
      col: p.col,
      context: lineText.trim().slice(0, 160),
    });
  };

  const visit = (node, depth = 0) => {
    switch (node.type) {
      case 'module': {
        addSymbol(node.childForFieldName('name'), 'module');
        break;
      }
      case 'constant_declaration': {
        for (const c of node.namedChildren) if (c.type === 'identifier') addSymbol(c, 'constant');
        break;
      }
      case 'variable_declaration': {
        for (const c of node.namedChildren) if (c.type === 'identifier') addSymbol(c, 'variable');
        break;
      }
      case 'recursive_declaration': {
        for (const c of node.namedChildren) if (c.type === 'identifier') addSymbol(c, 'operator');
        break;
      }
      case 'operator_definition': {
        const name = node.childForFieldName('name');
        addSymbol(name, 'operator', depth);
        const eq = node.namedChildren.find((c) => c.type === 'def_eq');
        const params = [];
        for (const c of node.namedChildren) {
          if (c === name || c === eq) continue;
          if (c.type === 'identifier' && (!eq || c.startIndex < eq.startIndex)) {
            const info = addSymbol(c, 'param', depth);
            if (info) params.push(info);
          }
        }
        if (eq) addScope(eq.endIndex, node.endIndex, params);
        break;
      }
      case 'let_in': {
        const bindings = node.namedChildren
          .filter((c) => c.type === 'operator_definition')
          .map((c) => c.childForFieldName('name'))
          .filter((c) => c && c.type === 'identifier')
          .map((c) => symbolInfo(c, 'operator', depth + 1));
        addScope(node.startIndex, node.endIndex, bindings);
        break;
      }
      case 'bounded_quantification':
      case 'unbounded_quantification': {
        const bindings = boundInfos(node, depth + 1);
        const body = node.namedChildren[node.namedChildren.length - 1];
        if (body) addScope(body.startIndex, node.endIndex, bindings);
        break;
      }
      case 'choose': {
        const bound = node.namedChildren.find((c) => c.type === 'identifier');
        const body = node.namedChildren[node.namedChildren.length - 1];
        if (bound && body) addScope(body.startIndex, node.endIndex, [symbolInfo(bound, 'boundVar', depth + 1)]);
        break;
      }
      case 'set_filter':
      case 'function_literal': {
        const bindings = boundInfos(node, depth + 1);
        const body = node.namedChildren[node.namedChildren.length - 1];
        if (body) addScope(body.startIndex, node.endIndex, bindings);
        break;
      }
      case 'set_map': {
        const bindings = boundInfos(node, depth + 1);
        const bound = node.namedChildren.find((c) => c.type === 'quantifier_bound');
        const body = node.namedChildren[0];
        if (bound && body) addScope(node.startIndex, bound.startIndex, bindings);
        break;
      }
      case 'theorem':
      case 'lemma':
      case 'proposition':
      case 'corollary': {
        addSymbol(node.childForFieldName('name'), 'theorem');
        break;
      }
      case 'pcal_algorithm': {
        addSymbol(node.childForFieldName('name'), 'algorithm', depth);
        break;
      }
      case 'pcal_process': {
        addSymbol(node.childForFieldName('name'), 'processVar', depth);
        break;
      }
      case 'pcal_proc_decl': {
        addSymbol(node.childForFieldName('name'), 'procedure', depth);
        for (const c of node.namedChildren) {
          if (c.type !== 'pcal_proc_var_decl') continue;
          for (const d of c.namedChildren) if (d.type === 'identifier') addSymbol(d, 'param', depth);
        }
        break;
      }
      case 'pcal_var_decl': {
        addSymbol(node.namedChildren.find((c) => c.type === 'identifier'), 'pcalVariable', depth);
        break;
      }
      case 'pcal_with': {
        addSymbol(node.namedChildren.find((c) => c.type === 'identifier'), 'boundVar', depth);
        break;
      }
      case 'pcal_algorithm_body': {
        addSymbol(node.childForFieldName('label'), 'label', depth);
        break;
      }
      case 'pcal_goto': {
        addRef(node.childForFieldName('statement'), 'label');
        break;
      }
      case 'identifier_ref': {
        addRef(node);
        break;
      }
      case 'identifier': {
        addRef(node);
        break;
      }
      default:
        break;
    }
    const childDepth = (node.type === 'operator_definition' || node.type === 'let_in') ? depth + 1 : depth;
    for (const child of node.namedChildren) visit(child, childDepth);
  };

  try {
    visit(tree.rootNode);
  } finally {
    tree.delete?.();
  }

  // Identifier nodes that are definitions are not references.
  const filteredRefs = refs.filter((r) => !defKeys.has(`${r.from}:${r.to}`));

  // Remove duplicate symbols (same source position).
  const seen = new Set();
  const uniqueSymbols = [];
  for (const s of symbols) {
    const key = `${s.from}:${s.to}:${s.kind}`;
    if (seen.has(key)) continue;
    seen.add(key);
    uniqueSymbols.push(s);
  }

  return {
    symbols: uniqueSymbols.sort((a, b) => a.from - b.from),
    refs: filteredRefs,
    scopes,
    contentSignature: textSignature(text),
  };
}

const CFG_RE = /^[ \t]*(SPECIFICATION|INIT|NEXT|INVARIANT|PROPERTY|CONSTANT|CONSTANTS|SYMMETRY|VIEW|CONSTRAINT|ACTION_CONSTRAINT|ASSUME|CHECK_DEADLOCK|POSTCONDITION|ALIAS|SPEC)\b[ \t]*(.*)$/gm;

export function analyzeCfgFile(fileId, fileName, text) {
  const starts = lineStarts(text);
  const symbols = [];
  for (const m of text.matchAll(CFG_RE)) {
    const keyword = m[1];
    const rest = (m[2] || '').split(/[ \t=]/).filter(Boolean)[0];
    const offset = m.index + m[0].indexOf(keyword);
    const p = posOf(starts, offset);
    symbols.push({
      fileId,
      fileName,
      name: rest ? `${keyword} ${rest}` : keyword,
      kind: 'cfg',
      from: offset,
      to: offset + keyword.length,
      line: p.line,
      col: p.col,
    });
  }
  return { symbols, refs: [] };
}

export async function analyzeWorkspace(files, previous = []) {
  const previousById = new Map((previous || []).map((entry) => [entry.fileId, entry]));
  const results = [];
  for (const file of files) {
    const signature = textSignature(file.content);
    const cached = previousById.get(file.id);
    if (cached && cached.fileName === file.name && cached.contentSignature === signature) {
      results.push(cached);
      continue;
    }
    if (file.name.endsWith('.tla')) {
      try {
        results.push({
          fileId: file.id,
          fileName: file.name,
          ...(await analyzeTlaFile(file.id, file.name, file.content)),
        });
      } catch (err) {
        console.warn(`解析に失敗: ${file.name}`, err);
      }
    } else if (file.name.endsWith('.cfg')) {
      results.push({
        fileId: file.id,
        fileName: file.name,
        ...analyzeCfgFile(file.id, file.name, file.content),
        contentSignature: signature,
        scopes: [],
      });
    }
  }
  return results;
}

export const KIND_LABELS = {
  module: 'モジュール',
  operator: '演算子',
  constant: '定数',
  variable: '変数',
  param: '引数',
  theorem: '定理',
  algorithm: 'アルゴリズム',
  processVar: 'プロセス',
  procedure: '手続き',
  pcalVariable: 'PlusCal 変数',
  boundVar: '束縛変数',
  label: 'ラベル',
  cfg: '設定',
};
