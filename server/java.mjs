import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SERVER_DIR = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(SERVER_DIR, '..');
export const JAR = path.resolve(process.env.PAD_JAR_PATH || path.join(ROOT, 'tools', 'tla2tools.jar'));
export const RUNTIME_DIR = path.resolve(process.env.PAD_RUNTIME_DIR || path.join(ROOT, 'runtime'));


export async function ensureRuntime() {
  await fs.mkdir(RUNTIME_DIR, { recursive: true });
}

export async function makeRunDir() {
  await ensureRuntime();
  return fs.mkdtemp(path.join(RUNTIME_DIR, 'run-'));
}

export async function removeRunDir(dir) {
  await fs.rm(dir, { recursive: true, force: true });
}

export function sanitizeModuleName(spec, fallback = 'Spec') {
  const m = String(spec || '').match(/^\s*----\s*MODULE\s+([A-Za-z][A-Za-z0-9_]*)\s*----/m);
  return m ? m[1] : fallback;
}

export function isPlusCal(spec) {
  return /--\s*algorithm\s|--\s*fair\s+algorithm\s/.test(String(spec || ''));
}
