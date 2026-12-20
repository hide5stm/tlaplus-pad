#!/usr/bin/env node
// Generate web/src/learning/examples.generated.js from the external examples/ data.
// External files are the single source of truth for course examples, REPL lessons
// and the language comparison guides.

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { validateExampleMetadata } from '../shared/example-metadata.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXAMPLES_DIR = path.join(ROOT, 'examples');
const OUTPUT_FILE = path.join(ROOT, 'web', 'src', 'learning', 'examples.generated.js');
const SAFE_FILE_RE = /^[A-Za-z_][A-Za-z0-9_.-]*\.(tla|cfg)$/;
const ALLOWED_EXPECTED = new Set(['success', 'invariant-violation', 'deadlock']);

function fail(message) {
  throw new Error(`[examples] ${message}`);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function requiredString(obj, key, where, { allowEmpty = false } = {}) {
  const value = obj?.[key];
  if (typeof value !== 'string' || (!allowEmpty && !value.trim())) {
    fail(`${where}: "${key}" must be a non-empty string`);
  }
  return value;
}

function requireStringArray(value, label, { allowEmpty = false } = {}) {
  if (!Array.isArray(value) || (!allowEmpty && value.length === 0)) {
    fail(`${label} must be a non-empty array of strings`);
  }
  for (const [i, item] of value.entries()) {
    if (!isNonEmptyString(item)) fail(`${label}[${i}] must be a non-empty string`);
  }
}

function safeRelativePath(value, label) {
  if (typeof value !== 'string' || !value.trim()) fail(`${label} must be a relative path`);
  if (path.isAbsolute(value) || value.includes('\\')) fail(`${label} must be a safe relative path: ${value}`);
  const normalized = path.posix.normalize(value);
  if (normalized === '..' || normalized.startsWith('../') || normalized.includes('/../')) {
    fail(`${label} must stay within examples/: ${value}`);
  }
  const resolved = path.resolve(EXAMPLES_DIR, normalized);
  if (resolved !== EXAMPLES_DIR && !resolved.startsWith(EXAMPLES_DIR + path.sep)) {
    fail(`${label} must stay within examples/: ${value}`);
  }
  return { normalized, resolved };
}

async function readJson(file, label) {
  let raw;
  try {
    raw = await fs.readFile(file, 'utf8');
  } catch (err) {
    fail(`cannot read ${label} (${path.relative(ROOT, file)}): ${err.message}`);
  }
  try {
    return JSON.parse(raw);
  } catch (err) {
    fail(`invalid JSON in ${path.relative(ROOT, file)}: ${err.message}`);
  }
}

async function readText(file, label) {
  try {
    return await fs.readFile(file, 'utf8');
  } catch (err) {
    fail(`cannot read ${label} (${path.relative(ROOT, file)}): ${err.message}`);
  }
}

async function requireFile(dir, name, label) {
  const file = path.join(dir, name);
  try {
    const stat = await fs.stat(file);
    if (!stat.isFile()) fail(`${label}: ${path.relative(ROOT, file)} is not a file`);
  } catch {
    fail(`${label}: missing ${path.relative(ROOT, file)}`);
  }
  return file;
}

export function validateRootManifest(data) {
  const where = 'examples/manifest.json';
  if (!data || typeof data !== 'object' || Array.isArray(data)) fail(`${where}: object required`);
  if (data.schemaVersion !== 1) {
    fail(`${where}: unsupported schemaVersion "${String(data.schemaVersion)}" (expected 1)`);
  }
  if (!Array.isArray(data.examples) || data.examples.length === 0) {
    fail(`${where}: "examples" must be a non-empty array`);
  }
  const seen = new Set();
  for (const [i, id] of data.examples.entries()) {
    if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(id)) {
      fail(`${where}: examples[${i}] has invalid id "${String(id)}"`);
    }
    if (seen.has(id)) fail(`${where}: duplicate example id "${id}"`);
    seen.add(id);
  }
  safeRelativePath(data.replCourse, `${where}.replCourse`);
  safeRelativePath(data.languageGuides, `${where}.languageGuides`);
  return data;
}

export function validateExampleManifest(manifest, id) {
  const where = `examples/${id}/manifest.json`;
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) fail(`${where}: object required`);
  if (manifest.id !== id) fail(`${where}: manifest.id "${String(manifest.id)}" must match directory name`);
  for (const key of ['chapter', 'title', 'level', 'goal', 'sampleName']) requiredString(manifest, key, where);
  if (!ALLOWED_EXPECTED.has(manifest.expected)) {
    fail(`${where}: unsupported expected outcome "${String(manifest.expected)}"`);
  }
  requireStringArray(manifest.concepts, `${where}.concepts`);
  for (const key of ['spec', 'cfg']) {
    const fileName = manifest[key];
    if (typeof fileName !== 'string' || !SAFE_FILE_RE.test(fileName)) {
      fail(`${where}: invalid ${key} filename "${String(fileName)}"`);
    }
  }
  if (!manifest.spec.endsWith('.tla')) fail(`${where}: spec must be a .tla file`);
  if (!manifest.cfg.endsWith('.cfg')) fail(`${where}: cfg must be a .cfg file`);
  const metadataErrors = validateExampleMetadata(manifest);
  if (metadataErrors.length > 0) fail(`${where}: ${metadataErrors.join('; ')}`);
  return manifest;
}

export function validateSpecModuleName(spec, fileName, where = 'spec') {
  const moduleName = /^\s*----\s*MODULE\s+([A-Za-z][A-Za-z0-9_]*)\s*----/m.exec(spec)?.[1];
  if (!moduleName) fail(`${where}: missing TLA+ MODULE header`);
  if (!/^\s*====/m.test(spec)) fail(`${where}: missing module terminator "===="`);
  const expected = path.basename(fileName, '.tla');
  if (moduleName !== expected) {
    fail(`${where}: module name "${moduleName}" does not match file name "${fileName}"`);
  }
  return moduleName;
}

export function validateReplCourseData(data) {
  const where = 'examples/repl/lessons.json';
  if (!data || typeof data !== 'object' || Array.isArray(data)) fail(`${where}: object required`);
  if (!isNonEmptyString(data.mode)) fail(`${where}: mode must be a non-empty string`);
  if (data.progressKey != null && !isNonEmptyString(data.progressKey)) {
    fail(`${where}: progressKey must be a non-empty string when present`);
  }
  if (!Array.isArray(data.lessons) || data.lessons.length === 0) fail(`${where}: lessons must be a non-empty array`);
  const seen = new Set();
  const lessons = data.lessons.map((lesson, i) => {
    const w = `${where}[${i}]`;
    if (!lesson || typeof lesson !== 'object' || Array.isArray(lesson)) fail(`${w}: object required`);
    for (const key of ['id', 'title', 'expression', 'expected', 'prompt', 'hint']) requiredString(lesson, key, w);
    if (!/^[0-9]{2}-[0-9]{2}$/.test(lesson.id)) fail(`${w}: id must look like 00-01`);
    if (seen.has(lesson.id)) fail(`${w}: duplicate lesson id "${lesson.id}"`);
    seen.add(lesson.id);
    requireStringArray(lesson.concepts, `${w}.concepts`);
    requireStringArray(lesson.symbols, `${w}.symbols`);
    return { ...lesson, mode: data.mode };
  });
  return {
    mode: data.mode,
    progressKey: typeof data.progressKey === 'string' && data.progressKey ? data.progressKey : null,
    lessons,
  };
}

export function validateGuideData(data) {
  const where = 'examples/guides/language-comparison.json';
  if (!data || typeof data !== 'object' || Array.isArray(data)) fail(`${where}: object required`);
  requiredString(data, 'title', where);
  requiredString(data, 'intro', where);
  if (!Array.isArray(data.guides) || data.guides.length === 0) {
    fail(`${where}: guides must be a non-empty array`);
  }
  if (data.caveats !== undefined) {
    requireStringArray(data.caveats, `${where}.caveats`);
  }
  const seen = new Set();
  for (const [i, guide] of data.guides.entries()) {
    const w = `${where}.guides[${i}]`;
    if (!guide || typeof guide !== 'object' || Array.isArray(guide)) fail(`${w}: object required`);
    requiredString(guide, 'id', w);
    if (!/^[a-z0-9][a-z0-9-]*$/.test(guide.id)) fail(`${w}: invalid guide id "${guide.id}"`);
    if (seen.has(guide.id)) fail(`${w}: duplicate guide id "${guide.id}"`);
    seen.add(guide.id);
    for (const key of ['title', 'scenario', 'c', 'pluscal', 'tla']) requiredString(guide, key, w);
    if (!Array.isArray(guide.points) || guide.points.length === 0) fail(`${w}: points must be a non-empty array`);
    for (const [j, point] of guide.points.entries()) {
      const pw = `${w}.points[${j}]`;
      if (!point || typeof point !== 'object' || Array.isArray(point)) fail(`${pw}: object required`);
      requiredString(point, 'language', pw);
      requiredString(point, 'text', pw);
    }
    requireStringArray(guide.pitfalls, `${w}.pitfalls`);
  }
  return {
    title: data.title,
    intro: data.intro,
    ...(data.caveats ? { caveats: data.caveats } : {}),
    guides: data.guides,
  };
}

async function buildExamples(rootManifest) {
  const examples = [];
  for (const id of rootManifest.examples) {
    const dir = path.join(EXAMPLES_DIR, id);
    const where = `examples/${id}`;
    const manifest = validateExampleManifest(
      await readJson(path.join(dir, 'manifest.json'), `${where}/manifest.json`),
      id,
    );
    await requireFile(dir, manifest.spec, where);
    await requireFile(dir, manifest.cfg, where);
    for (const extra of ['README.ja.md', 'README.en.md', 'LICENSE']) {
      await requireFile(dir, extra, where);
    }
    const spec = await readText(path.join(dir, manifest.spec), `${where}/${manifest.spec}`);
    const cfg = await readText(path.join(dir, manifest.cfg), `${where}/${manifest.cfg}`);
    const licenseText = await readText(path.join(dir, 'LICENSE'), `${where}/LICENSE`);
    if (!spec.trim()) fail(`${where}/${manifest.spec}: spec file is empty`);
    if (!cfg.trim()) fail(`${where}/${manifest.cfg}: cfg file is empty`);
    if (!licenseText.trim()) fail(`${where}/LICENSE: license file is empty`);
    validateSpecModuleName(spec, manifest.spec, `${where}/${manifest.spec}`);

    const entry = {
      id,
      chapter: manifest.chapter,
      title: manifest.title,
      level: manifest.level,
      goal: manifest.goal,
      expected: manifest.expected,
      concepts: manifest.concepts,
      sampleName: manifest.sampleName,
      specName: manifest.spec,
      cfgName: manifest.cfg,
      spec,
      cfg,
      license: manifest.license,
      provenance: manifest.provenance,
      provenanceNote: manifest.provenanceNote,
      references: manifest.references,
      limitations: manifest.limitations,
      licenseText,
    };
    // Optional provenance details for third-party/adapted examples.
    for (const key of ['author', 'sourceUrl', 'sourceRevision', 'modifications', 'attribution']) {
      if (manifest[key] !== undefined) entry[key] = manifest[key];
    }
    examples.push(entry);
  }
  return examples;
}

function generatedSource(examples, replCourse, languageGuides) {
  return `// Generated by scripts/build-examples.mjs from examples/.\n// Do not edit this file by hand; edit the files under examples/ instead.\n\nexport const EXAMPLE_DATA = ${JSON.stringify(examples, null, 2)};\n\nexport const REPL_COURSE_DATA = ${JSON.stringify(replCourse, null, 2)};\n\nexport const LANGUAGE_GUIDES = ${JSON.stringify(languageGuides, null, 2)};\n`;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const checkOnly = args.has('--check');
  const rootManifest = validateRootManifest(
    await readJson(path.join(EXAMPLES_DIR, 'manifest.json'), 'examples manifest'),
  );
  const replPath = safeRelativePath(rootManifest.replCourse, 'examples/manifest.json.replCourse');
  const guidePath = safeRelativePath(rootManifest.languageGuides, 'examples/manifest.json.languageGuides');
  const examples = await buildExamples(rootManifest);
  const replCourse = validateReplCourseData(
    await readJson(replPath.resolved, rootManifest.replCourse),
  );
  const languageGuides = validateGuideData(
    await readJson(guidePath.resolved, rootManifest.languageGuides),
  );
  const output = generatedSource(examples, replCourse, languageGuides);

  let previous = null;
  try { previous = await fs.readFile(OUTPUT_FILE, 'utf8'); } catch { /* first build */ }
  if (checkOnly) {
    if (previous !== output) {
      fail(`generated file is out of date: ${path.relative(ROOT, OUTPUT_FILE)} (run: npm run examples:build)`);
    }
    console.log(`[examples] generated file is up to date (${examples.length} examples, ${replCourse.lessons.length} REPL lessons, ${languageGuides.guides.length} guides)`);
    return;
  }
  if (previous !== output) {
    await fs.mkdir(path.dirname(OUTPUT_FILE), { recursive: true });
    await fs.writeFile(OUTPUT_FILE, output);
  }
  console.log(`[examples] ${examples.length} examples, ${replCourse.lessons.length} REPL lessons, ${languageGuides.guides.length} guides -> ${path.relative(ROOT, OUTPUT_FILE)}`);
}

const isEntry = process.argv[1]
  && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isEntry) {
  await main();
}
