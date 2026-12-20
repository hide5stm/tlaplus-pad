import React from 'react';

export const PROVENANCE_LABELS = {
  original: '独自実装（教育用モデル）',
  adapted: '既存モデルを改変',
  'third-party': '第三者提供',
  unverified: '出所未確認',
};

function provenanceLabel(provenance) {
  return PROVENANCE_LABELS[provenance] || provenance || '未記載';
}

/**
 * Course provenance/license details. All external strings are rendered as
 * React text children (never dangerouslySetInnerHTML), so HTML-like attribution
 * text is displayed literally and cannot execute.
 */
export default function CourseMetaDetails({ meta }) {
  if (!meta) return null;
  return React.createElement('details', { className: 'course-meta' },
    React.createElement('summary', null, '出所・ライセンス・制約'),
    React.createElement('dl', null,
      React.createElement('dt', null, 'ライセンス'),
      React.createElement('dd', null, meta.license),
      React.createElement('dt', null, '出所'),
      React.createElement('dd', null, `${provenanceLabel(meta.provenance)}${meta.provenanceNote ? ` — ${meta.provenanceNote}` : ''}`),
      ...(meta.author ? [
        React.createElement('dt', { key: 'author-dt' }, '著作者'),
        React.createElement('dd', { key: 'author-dd' }, meta.author),
      ] : []),
      ...(meta.sourceUrl ? [
        React.createElement('dt', { key: 'url-dt' }, '原典URL'),
        React.createElement('dd', { key: 'url-dd' }, meta.sourceUrl),
      ] : []),
      ...(meta.sourceRevision ? [
        React.createElement('dt', { key: 'rev-dt' }, 'リビジョン'),
        React.createElement('dd', { key: 'rev-dd' }, meta.sourceRevision),
      ] : []),
      ...(meta.modifications ? [
        React.createElement('dt', { key: 'mod-dt' }, '改変'),
        React.createElement('dd', { key: 'mod-dd' }, meta.modifications),
      ] : []),
      React.createElement('dt', null, '参考'),
      React.createElement('dd', null, (meta.references || []).join(' / ')),
      React.createElement('dt', null, '制約'),
      React.createElement('dd', null, meta.limitations),
      ...(meta.attribution ? [
        React.createElement('dt', { key: 'attr-dt' }, '帰属表示'),
        React.createElement('dd', { key: 'attr-dd' }, meta.attribution),
      ] : []),
    ),
    ...(meta.licenseText ? [
      React.createElement('details', { key: 'license-text', className: 'course-license-text' },
        React.createElement('summary', null, `${meta.license} ライセンス全文`),
        React.createElement('pre', null, meta.licenseText),
      ),
    ] : []),
  );
}
