import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JAR } from './java.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// tla2tools.jar v1.8.0 distributed from the official release page.
const TLA_TOOLS_RELEASE = 'v1.8.0';
// Fallback only; normally derived from META-INF/MANIFEST.MF (Build-TimeStamp).
const TLC_BUILD_FALLBACK = '2026.12.13.190036';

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

function tlcBuildFromManifest(manifest) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/.exec(manifest['Build-TimeStamp'] || '');
  if (!m) return TLC_BUILD_FALLBACK;
  return `${m[1]}.${m[2]}.${m[3]}.${m[4]}${m[5]}${m[6]}`;
}

export async function readVersions() {
  let studio = '0.2.10';
  try {
    const pkg = JSON.parse(await fs.readFile(path.join(ROOT, 'package.json'), 'utf8'));
    studio = pkg.version || studio;
  } catch {
    // keep fallback
  }

  const manifest = await readManifest();
  let sha256 = null;
  try {
    sha256 = createHash('sha256').update(await fs.readFile(JAR)).digest('hex');
  } catch {
    // jar is missing; /api/health reports that separately
  }
  return {
    studio,
    tlaTools: {
      release: TLA_TOOLS_RELEASE,
      implementation: manifest['Implementation-Version'] || '2.0 2026-12-13',
      build: manifest['Build-TimeStamp'] || '2026-12-13T19:00:36.848Z',
      git: manifest['X-Git-ShortRevision'] || '5b5eae3',
      sha256,
    },
    tlc: tlcBuildFromManifest(manifest),
    sbom: 'sbom.spdx.json',
  };
}
