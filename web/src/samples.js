import { EXAMPLE_DATA } from './learning/examples.generated.js';

// Build the legacy runtime shapes from the external definitions under examples/.
export const EXAMPLE_METADATA = {};
export const SAMPLES = {};
export const COURSE = [];

for (const example of EXAMPLE_DATA) {
  const meta = {
    license: example.license,
    provenance: example.provenance,
    provenanceNote: example.provenanceNote,
    references: example.references,
    limitations: example.limitations,
  };
  EXAMPLE_METADATA[example.id] = meta;
  SAMPLES[example.id] = {
    name: example.sampleName || example.title,
    spec: example.spec,
    cfg: example.cfg,
    specName: example.specName,
    cfgName: example.cfgName,
    meta,
  };
  COURSE.push({
    key: example.id,
    chapter: example.chapter,
    title: example.title,
    level: example.level,
    goal: example.goal,
    expected: example.expected,
    concepts: example.concepts,
    meta,
  });
}

export function validateExampleMetadata(meta) {
  const errors = [];
  if (!meta || typeof meta !== 'object') return ['metadata is missing'];
  if (typeof meta.license !== 'string' || !meta.license.trim()) errors.push('license is required');
  const provenance = meta.provenance;
  if (!['original', 'adapted', 'third-party', 'unverified'].includes(provenance)) {
    errors.push(`unsupported provenance: ${String(provenance)}`);
  }
  if (typeof meta.provenanceNote !== 'string' || !meta.provenanceNote.trim()) {
    errors.push('provenanceNote is required');
  }
  if (!Array.isArray(meta.references) || meta.references.length === 0
    || meta.references.some((r) => typeof r !== 'string' || !r.trim())) {
    errors.push('references must contain at least one reference');
  }
  if (typeof meta.limitations !== 'string' || !meta.limitations.trim()) {
    errors.push('limitations is required');
  }
  return errors;
}
