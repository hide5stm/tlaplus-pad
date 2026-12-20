// Validation rules shared by the example generator, frontend metadata loader
// and tests. Examples and REPL lessons live under examples/ as external data.

export const PROVENANCE_VALUES = ['original', 'adapted', 'third-party', 'unverified'];

export function validateExampleMetadata(meta) {
  const errors = [];
  if (!meta || typeof meta !== 'object') return ['metadata is missing'];

  if (typeof meta.license !== 'string' || !meta.license.trim()) {
    errors.push('license is required');
  } else if (!/^[A-Za-z0-9][A-Za-z0-9.+-]*$/.test(meta.license.trim())) {
    errors.push(`license must be an SPDX-like identifier: ${meta.license}`);
  }

  const provenance = meta.provenance;
  if (!PROVENANCE_VALUES.includes(provenance)) {
    errors.push(`unsupported provenance: ${String(provenance)}`);
  }
  if (typeof meta.provenanceNote !== 'string' || !meta.provenanceNote.trim()) {
    errors.push('provenanceNote is required');
  }
  if (!Array.isArray(meta.references) || meta.references.length === 0
    || meta.references.some((r) => typeof r !== 'string' || !r.trim())) {
    errors.push('references must contain at least one non-empty string');
  }
  if (typeof meta.limitations !== 'string' || !meta.limitations.trim()) {
    errors.push('limitations is required');
  }

  // Third-party and adapted models need enough source information to satisfy
  // attribution/license obligations and to reproduce the provenance audit.
  if (provenance === 'third-party' || provenance === 'adapted') {
    for (const key of ['author', 'sourceRevision', 'modifications', 'attribution']) {
      if (typeof meta[key] !== 'string' || !meta[key].trim()) {
        errors.push(`${key} is required for ${provenance} examples`);
      }
    }
    if (typeof meta.sourceUrl !== 'string' || !/^https?:\/\/\S+$/i.test(meta.sourceUrl.trim())) {
      errors.push(`sourceUrl must be an http(s) URL for ${provenance} examples`);
    }
  }
  return errors;
}
