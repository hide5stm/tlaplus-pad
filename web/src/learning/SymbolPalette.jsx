import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  displaySymbol, symbolMatches, symbolsByCategory, categoryLabel,
} from './symbols.js';

export default function SymbolPalette({ notation = 'ascii', onChangeNotation, onInsert, onClose }) {
  const [query, setQuery] = useState('');
  const searchRef = useRef(null);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    requestAnimationFrame(() => searchRef.current?.focus());
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const groups = useMemo(() => {
    return symbolsByCategory({ paletteOnly: true })
      .map((group) => ({
        ...group,
        entries: group.entries.filter((entry) => symbolMatches(entry, query)),
      }))
      .filter((group) => group.entries.length > 0);
  }, [query]);

  const total = groups.reduce((sum, group) => sum + group.entries.length, 0);

  return (
    <div className="modal-backdrop palette-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="palette-modal" role="dialog" aria-modal="true" aria-label="記号パレット">
        <div className="about-head">
          <div>
            <h2>記号パレット</h2>
            <p>記号を検索して、現在のカーソル位置に挿入します。ASCII と Unicode の両方に対応しています。</p>
          </div>
          <button className="about-close" onClick={onClose} title="閉じる (Esc)">×</button>
        </div>

        <div className="palette-toolbar">
          <input
            ref={searchRef}
            className="palette-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="記号・意味・C/Python で検索…"
            aria-label="記号を検索"
          />
          <div className="palette-notation" role="group" aria-label="挿入する記法">
            <button
              className={`tool ${notation === 'ascii' ? 'on' : ''}`}
              onClick={() => onChangeNotation('ascii')}
              aria-pressed={notation === 'ascii'}
              title="ASCII 表記で挿入（例: \\/）"
            >
              ASCII
            </button>
            <button
              className={`tool ${notation === 'unicode' ? 'on' : ''}`}
              onClick={() => onChangeNotation('unicode')}
              aria-pressed={notation === 'unicode'}
              title="Unicode 表記で挿入（例: ∨）"
            >
              Unicode
            </button>
          </div>
          <span className="palette-count">{total} 件</span>
        </div>

        <div className="palette-body">
          {groups.length === 0 ? (
            <div className="palette-empty">一致する記号がありません。別のキーワードで検索してください。</div>
          ) : (
            groups.map((group) => (
              <section key={group.id} className="palette-group">
                <h3>{group.label}<span>{group.entries.length}</span></h3>
                <div className="palette-grid">
                  {group.entries.map((entry) => {
                    const insertText = displaySymbol(entry, notation);
                    const forms = [
                      entry.unicode,
                      entry.ascii,
                    ].filter((x, i, arr) => x && arr.indexOf(x) === i);
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        className="palette-item"
                        onClick={() => onInsert(insertText)}
                        aria-label={`${insertText} ${entry.name} を挿入`}
                        title={`${entry.ascii}${entry.unicode ? ` / ${entry.unicode}` : ''} — ${entry.summary}`}
                      >
                        <span className="palette-glyph">{entry.unicode || entry.ascii}</span>
                        <span className="palette-info">
                          <span className="palette-name">{entry.name}</span>
                          <span className="palette-forms">{forms.join(' / ')}</span>
                          <span className="palette-summary">{entry.summary}</span>
                          {(entry.c || entry.python) && (
                            <span className="palette-analogy">
                              C: {entry.c || '—'} · Python: {entry.python || '—'}
                            </span>
                          )}
                        </span>
                        <span className="palette-insert">{insertText}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </div>
        <div className="palette-note">
          分類: {symbolsByCategory({ paletteOnly: true }).map((g) => categoryLabel(g.id)).join(' · ')}
          。クリックで挿入してパレットを閉じます。
        </div>
      </div>
    </div>
  );
}
