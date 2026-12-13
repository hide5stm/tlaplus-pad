import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JAR } from './java.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// tla2tools.jar v1.8.0 was built from this revision (see META-INF/MANIFEST.MF).
const TLA_TOOLS_RELEASE = 'v1.8.0';
const TLC_BUILD = '2026.12.06.053005';

function readManifest() {
  return new Promise((resolve) => {
    execFile('unzip', ['-p', JAR, 'META-INF/MANIFEST.MF'], { timeout: 5000 }, (error, stdout) => {
      if (error) return resolve({});
      const result = {};
      for (const line of stdout.split(/\r?\n/)) {
        const idx = line.indexOf(':');
        if (idx < 0) continue;
        result[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
      }
      resolve(result);
    });
  });
}

export async function readVersions() {
  let studio = '0.1.0';
  try {
    const pkg = JSON.parse(await fs.readFile(path.join(ROOT, 'package.json'), 'utf8'));
    studio = pkg.version || studio;
  } catch {
    // keep fallback
  }

  const manifest = await readManifest();
  return {
    studio,
    tlaTools: {
      release: TLA_TOOLS_RELEASE,
      implementation: manifest['Implementation-Version'] || '2.0 2026-12-06',
      build: manifest['Build-TimeStamp'] || '2026-12-06T05:30:05.2Z',
      git: manifest['X-Git-ShortRevision'] || 'ee917f6',
    },
    tlc: TLC_BUILD,
  };
}
