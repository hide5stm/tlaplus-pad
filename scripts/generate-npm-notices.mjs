import fs from 'node:fs';

const lock = JSON.parse(fs.readFileSync('package-lock.json', 'utf8'));
const entries = [];

for (const [key, pkg] of Object.entries(lock.packages || {})) {
  if (!key.startsWith('node_modules/')) continue;
  if (!pkg.version) continue;
  const name = key.slice('node_modules/'.length).replace(/\/node_modules\//g, ' > ');
  const license = typeof pkg.license === 'string'
    ? pkg.license
    : (pkg.license?.type || 'UNKNOWN');
  entries.push({ name, version: pkg.version, license, dev: Boolean(pkg.dev) });
}

entries.sort((a, b) => a.name.localeCompare(b.name));

const byLicense = new Map();
for (const e of entries) {
  const list = byLicense.get(e.license) || [];
  list.push(e);
  byLicense.set(e.license, list);
}

const lines = [
  '# Third-party npm packages',
  '',
  'このファイルは `npm run notices:npm` で package-lock.json から自動生成されます。',
  '完全なライセンス本文は、各パッケージの配布物（`node_modules/<name>/LICENSE`）に含まれます。',
  '',
  '| Package | Version | License | Scope |',
  '|---|---|---|---|',
];

for (const e of entries) {
  lines.push(`| \`${e.name}\` | ${e.version} | ${e.license} | ${e.dev ? 'dev' : 'runtime'} |`);
}
lines.push('');
fs.writeFileSync('THIRD_PARTY_NPM.md', lines.join('\n'));
console.log(`Wrote THIRD_PARTY_NPM.md (${entries.length} packages)`);
