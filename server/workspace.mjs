import fs from 'node:fs/promises';
import path from 'node:path';
import { isPlusCal, sanitizeModuleName } from './java.mjs';
import { runJvm } from './docker.mjs';
import { parsePcalDiagnostics } from './parse.mjs';
import { buildLineMap, mapPosition } from './line-map.js';

export const DEFAULT_CFG = 'SPECIFICATION Spec\n\nINVARIANT Invariant\n';

const FILE_RE = /^[A-Za-z_][A-Za-z0-9_.-]*\.(tla|cfg)$/;

/**
 * Normalise a workspace request.  Accepts either
 *   { files: [{name, content}], main, cfg }
 * or the legacy single-file form { spec, cfg }.
 */
export function collectWorkspace(body = {}) {
  const files = new Map();

  if (Array.isArray(body.files) && body.files.length > 0) {
    for (const f of body.files) {
      const name = String(f?.name ?? '');
      if (!FILE_RE.test(name) || name.includes('/') || name.includes('\\')) {
        throw new Error(`不正なファイル名です: ${name || '(空)'}`);
      }
      if (typeof f.content !== 'string') throw new Error(`${name}: 内容が不正です`);
      if (f.content.length > 1_000_000) throw new Error(`${name}: ファイルが大きすぎます`);
      files.set(name, f.content);
    }
  } else if (typeof body.spec === 'string') {
    const mod = sanitizeModuleName(body.spec);
    files.set(`${mod}.tla`, body.spec);
  }

  const tlaNames = [...files.keys()].filter((n) => n.endsWith('.tla'));
  if (tlaNames.length === 0) throw new Error('.tla ファイルがありません');

  let main = typeof body.main === 'string' && files.has(body.main) && body.main.endsWith('.tla')
    ? body.main
    : tlaNames[0];

  let cfg = typeof body.cfg === 'string' ? body.cfg : '';
  if (!cfg) {
    const cfgName = [...files.keys()].find((n) => n.endsWith('.cfg'));
    if (cfgName) cfg = files.get(cfgName);
  }

  return { files, main, cfg, tlaNames };
}

export async function writeTlaFiles(dir, files) {
  for (const [name, content] of files) {
    if (name.endsWith('.tla')) {
      await fs.writeFile(path.join(dir, name), content, 'utf8');
    }
  }
}

/**
 * Translate every PlusCal module in the workspace in place.
 * Returns { translations: {name: tlaText}, diagnostics }.
 */
export async function translateAll(dir, files, tlaNames, { signal = null } = {}) {
  const translations = {};
  const lineMaps = {};
  const diagnostics = [];

  for (const name of tlaNames) {
    const original = files.get(name) ?? '';
    const fullPath = path.join(dir, name);
    let translated = original;
    if (isPlusCal(original)) {
      const result = await runJvm('pcal.trans', [name], { runDir: dir, timeoutMs: 30_000, signal });
      const output = `${result.stdout}\n${result.stderr}`;
      const diags = parsePcalDiagnostics(output).map((d) => ({ ...d, file: name }));
      if (diags.length > 0) {
        diagnostics.push(...diags);
      } else if (result.code !== 0 || result.timedOut || result.overflow || result.diskExceeded || result.aborted) {
        diagnostics.push({
          source: 'pcal', severity: 'error', file: name, line: 1, col: 1,
          message: result.timedOut ? 'PlusCal 変換がタイムアウトしました' : 'PlusCal 変換が異常終了しました',
        });
      } else {
        translated = await fs.readFile(fullPath, 'utf8').catch(() => original);
      }
    }
    translations[name] = translated;
    lineMaps[name] = buildLineMap(original, translated);
  }

  return { translations, diagnostics, lineMaps };
}

export function moduleToFile(translations) {
  const map = new Map();
  for (const [name, content] of Object.entries(translations)) {
    const m = /^\s*----\s*MODULE\s+([A-Za-z][A-Za-z0-9_]*)\s*----/m.exec(content);
    if (m) map.set(m[1], name);
  }
  return map;
}

export function attachFiles(diagnostics, moduleMap, fallback, lineMaps = {}) {
  return diagnostics.map((d) => {
    const file = (d.module && moduleMap.get(d.module)) || fallback;
    const info = lineMaps[file];
    const start = mapPosition(info, d.line || 1, d.col || 1);
    const end = d.endLine ? mapPosition(info, d.endLine, d.endCol || d.col || 1) : null;
    return {
      ...d,
      file,
      line: start.line,
      col: start.col,
      endLine: end?.line,
      endCol: end?.col,
      translatedLine: d.line,
      translatedCol: d.col,
    };
  });
}
