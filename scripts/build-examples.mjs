#!/usr/bin/env node
// Generate web/src/learning/examples.generated.js from the external examples/ data.
// External files are the single source of truth for course examples, REPL lessons
// and the language comparison guides.

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXAMPLES_DIR = path.join(ROOT, 'examples');
const OUTPUT_FILE = path.join(ROOT, 'web', 'src', 'learning', 'examples.generated.js');
const SAFE_FILE_RE = /^[A-Za-z_][A-Za-z0-9_.-]*\.(tla|cfg)$/;
const ALLOWED_PROVENANCE = new Set(['original', 'adapted', 'third-party', 'unverified']);
const ALLOWED_EXPECTED = new Set(['success', 'invariant-violation', 'deadlock']);

function fail(message) {
  throw new Error(`[examples] ${message}`);
}

function requiredString(obj, key, where, { allowEmpty = false } = {}) {
  const value = obj?.[key];
  if (typeof value !== 'string' || (!allowEmpty && !value.trim())) {
    fail(`${where}: "${key}" must be a non-empty string`);
  }
  return value;
}

function validateMetadata(meta, where) {
  requiredString(meta, 'license', where);
  if (!ALLOWED_PROVENANCE.has(meta.provenance)) {
    fail(`${where}: unsupported provenance "${String(meta.provenance)}"`);
  }
  requiredString(meta, 'provenanceNote', where);
  if (!Array.isArray(meta.references) || meta.references.length === 0
    || meta.references.some((r) => typeof r !== 'string' || !r.trim())) {
    fail(`${where}: references must be a non-empty array of strings`);
  }
  requiredString(meta, 'limitations', where);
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
    await fs.access(file);
  } catch {
    fail(`${label}: missing ${path.relative(ROOT, file)}`);
  }
  return file;
}

async function buildExamples() {
  const rootManifest = await readJson(path.join(EXAMPLES_DIR, 'manifest.json'), 'examples manifest');
  if (!Array.isArray(rootManifest.examples) || rootManifest.examples.length === 0) {
    fail('examples/manifest.json: "examples" must be a non-empty array');
  }
  const seen = new Set();
  const examples = [];
  for (const id of rootManifest.examples) {
    if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(id)) {
      fail(`invalid example id "${String(id)}"`);
    }
    if (seen.has(id)) fail(`duplicate example id "${id}"`);
    seen.add(id);
    const dir = path.join(EXAMPLES_DIR, id);
    const where = `examples/${id}`;
    const manifest = await readJson(path.join(dir, 'manifest.json'), `${where}/manifest.json`);
    if (manifest.id !== id) fail(`${where}: manifest.id "${manifest.id}" must match directory name`);
    requiredString(manifest, 'chapter', where);
    requiredString(manifest, 'title', where);
    requiredString(manifest, 'level', where);
    requiredString(manifest, 'goal', where);
    if (!ALLOWED_EXPECTED.has(manifest.expected)) {
      fail(`${where}: unsupported expected outcome "${String(manifest.expected)}"`);
    }
    if (!Array.isArray(manifest.concepts) || manifest.concepts.length === 0) {
      fail(`${where}: concepts must be a non-empty array`);
    }
    requiredString(manifest, 'sampleName', where);
    validateMetadata(manifest, where);
    for (const fileName of [manifest.spec, manifest.cfg]) {
      if (typeof fileName !== 'string' || !SAFE_FILE_RE.test(fileName)) {
        fail(`${where}: invalid spec/cfg filename "${String(fileName)}"`);
      }
    }
    if (!manifest.spec.endsWith('.tla')) fail(`${where}: spec must be a .tla file`);
    if (!manifest.cfg.endsWith('.cfg')) fail(`${where}: cfg must be a .cfg file`);
    await requireFile(dir, manifest.spec, where);
    await requireFile(dir, manifest.cfg, where);
    for (const extra of ['README.ja.md', 'README.en.md', 'LICENSE']) {
      await requireFile(dir, extra, where);
    }
    const spec = await readText(path.join(dir, manifest.spec), `${where}/${manifest.spec}`);
    const cfg = await readText(path.join(dir, manifest.cfg), `${where}/${manifest.cfg}`);
    // The TLC config must reference a module whose declaration matches the spec.
    const moduleName = /^\s*----\s*MODULE\s+([A-Za-z][A-Za-z0-9_]*)\s*----/m.exec(spec)?.[1];
    if (!moduleName) fail(`${where}/${manifest.spec}: missing TLA+ MODULE header`);
    if (!/^\s*====/m.test(spec)) fail(`${where}/${manifest.spec}: missing module terminator "===="`);

    examples.push({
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
    });
  }
  return examples;
}

async function buildReplCourse() {
  const file = path.join(EXAMPLES_DIR, 'repl', 'lessons.json');
  const data = await readJson(file, 'REPL lessons');
  if (typeof data.mode !== 'string' || !data.mode.trim()) fail('examples/repl/lessons.json: mode required');
  if (!Array.isArray(data.lessons) || data.lessons.length === 0) fail('examples/repl/lessons.json: lessons required');
  const seen = new Set();
  const lessons = data.lessons.map((lesson, i) => {
    const where = `examples/repl/lessons.json[${i}]`;
    requiredString(lesson, 'id', where);
    if (seen.has(lesson.id)) fail(`${where}: duplicate lesson id "${lesson.id}"`);
    seen.add(lesson.id);
    requiredString(lesson, 'title', where);
    requiredString(lesson, 'expression', where);
    requiredString(lesson, 'expected', where);
    requiredString(lesson, 'prompt', where);
    requiredString(lesson, 'hint', where);
    if (!Array.isArray(lesson.symbols)) fail(`${where}: symbols must be an array`);
    return { ...lesson, mode: data.mode };
  });
  return {
    mode: data.mode,
    progressKey: typeof data.progressKey === 'string' && data.progressKey ? data.progressKey : null,
    lessons,
  };
}

async function buildLanguageGuides() {
  const data = await readJson(path.join(EXAMPLES_DIR, 'guides', 'language-comparison.json'), 'language guides');
  requiredString(data, 'title', 'examples/guides/language-comparison.json');
  requiredString(data, 'intro', 'examples/guides/language-comparison.json');
  if (!Array.isArray(data.guides) || data.guides.length === 0) {
    fail('examples/guides/language-comparison.json: guides must be a non-empty array');
  }
  const seen = new Set();
  for (const [i, guide] of data.guides.entries()) {
    const where = `examples/guides/language-comparison.json.guides[${i}]`;
    requiredString(guide, 'id', where);
    if (seen.has(guide.id)) fail(`${where}: duplicate guide id "${guide.id}"`);
    seen.add(guide.id);
    for (const key of ['title', 'scenario', 'c', 'pluscal', 'tla']) requiredString(guide, key, where);
    if (!Array.isArray(guide.points) || guide.points.length === 0) fail(`${where}: points required`);
    if (!Array.isArray(guide.pitfalls) || guide.pitfalls.length === 0) fail(`${where}: pitfalls required`);
  }
  return { title: data.title, intro: data.intro, guides: data.guides };
}

const examples = await buildExamples();
const replCourse = await buildReplCourse();
const languageGuides = await buildLanguageGuides();

const output = `// Generated by scripts/build-examples.mjs from examples/.\n// Do not edit this file by hand; edit the files under examples/ instead.\n\nexport const EXAMPLE_DATA = ${JSON.stringify(examples, null, 2)};\n\nexport const REPL_COURSE_DATA = ${JSON.stringify(replCourse, null, 2)};\n\nexport const LANGUAGE_GUIDES = ${JSON.stringify(languageGuides, null, 2)};\n`;

let previous = '';
try { previous = await fs.readFile(OUTPUT_FILE, 'utf8'); } catch { /* first build */ }
if (previous !== output) {
  await fs.mkdir(path.dirname(OUTPUT_FILE), { recursive: true });
  await fs.writeFile(OUTPUT_FILE, output);
}
console.log(`[examples] ${examples.length} examples, ${replCourse.lessons.length} REPL lessons, ${languageGuides.guides.length} guides -> ${path.relative(ROOT, OUTPUT_FILE)}`);
