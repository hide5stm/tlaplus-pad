import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
const outRoot = path.join(root, 'licenses', 'npm');
fs.rmSync(outRoot, { recursive: true, force: true });
fs.mkdirSync(outRoot, { recursive: true });

const licenseFileRe = /^(LICEN[CS]E|COPYING|NOTICE|UNLICENSE)/i;
const index = [];

for (const [key, meta] of Object.entries(lock.packages || {})) {
  if (!key.startsWith('node_modules/') || !meta.version) continue;
  const dir = path.join(root, key);
  if (!fs.existsSync(dir)) continue;

  let pkg;
  try {
    pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  } catch {
    continue;
  }
  const name = pkg.name || key.slice('node_modules/'.length);
  const dest = path.join(outRoot, name);
  fs.mkdirSync(dest, { recursive: true });

  let copied = 0;
  for (const entry of fs.readdirSync(dir)) {
    if (!licenseFileRe.test(entry)) continue;
    const src = path.join(dir, entry);
    if (!fs.statSync(src).isFile()) continue;
    fs.copyFileSync(src, path.join(dest, entry));
    copied++;
  }
  if (copied === 0) {
    fs.writeFileSync(path.join(dest, 'NOTICE.txt'),
      `Package: ${name}\nVersion: ${meta.version}\nLicense: ${pkg.license || meta.license || 'UNKNOWN'}\n`,
      'utf8');
  }
  index.push({ name, version: meta.version, license: pkg.license || meta.license || null });
}

fs.writeFileSync(path.join(outRoot, 'index.json'), JSON.stringify(index, null, 2) + '\n');
console.log(`Collected licenses for ${index.length} npm packages into licenses/npm/`);
