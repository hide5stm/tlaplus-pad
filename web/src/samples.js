import { EXAMPLE_DATA } from './learning/examples.generated.js';
import { validateExampleMetadata } from '../../shared/example-metadata.js';

export { validateExampleMetadata };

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
    licenseText: example.licenseText,
  };
  for (const key of ['author', 'sourceUrl', 'sourceRevision', 'modifications', 'attribution']) {
    if (example[key] !== undefined) meta[key] = example[key];
  }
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
