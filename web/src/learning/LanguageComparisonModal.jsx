import React, { useEffect, useState } from 'react';
import { LANGUAGE_GUIDES } from './examples.generated.js';

export default function LanguageComparisonModal({ onClose }) {
  const guides = LANGUAGE_GUIDES.guides || [];
  const [guideId, setGuideId] = useState(guides[0]?.id || '');
  const guide = guides.find((item) => item.id === guideId) || guides[0];

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!guide) return null;
  return (
    <div className="modal-backdrop comparison-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="comparison-modal" role="dialog" aria-modal="true" aria-label="C / PlusCal / TLA+ 対比">
        <div className="about-head">
          <div>
            <h2>{LANGUAGE_GUIDES.title}</h2>
            <p>{LANGUAGE_GUIDES.intro}</p>
          </div>
          <button className="about-close" onClick={onClose} title="閉じる (Esc)">×</button>
        </div>

        {Array.isArray(LANGUAGE_GUIDES.caveats) && LANGUAGE_GUIDES.caveats.length > 0 && (
          <div className="comparison-caveats" role="note">
            <strong>注意：</strong>
            <ul>
              {LANGUAGE_GUIDES.caveats.map((item, i) => <li key={i}>{item}</li>)}
            </ul>
          </div>
        )}

        <div className="comparison-layout">
          <nav className="comparison-guide-list" aria-label="対比ガイドの一覧">
            {guides.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`comparison-guide-btn ${item.id === guide.id ? 'active' : ''}`}
                onClick={() => setGuideId(item.id)}
                aria-pressed={item.id === guide.id}
              >
                {item.title}
              </button>
            ))}
          </nav>

          <section className="comparison-content" aria-label={guide.title}>
            <h3>{guide.title}</h3>
            <p className="comparison-scenario">{guide.scenario}</p>
            <div className="comparison-grid">
              <div className="comparison-col">
                <div className="comparison-col-head"><span className="lang-badge c">C</span>手続き型コード</div>
                <pre><code>{guide.c}</code></pre>
              </div>
              <div className="comparison-col">
                <div className="comparison-col-head"><span className="lang-badge pluscal">PlusCal</span>抽象アルゴリズム</div>
                <pre><code>{guide.pluscal}</code></pre>
              </div>
              <div className="comparison-col">
                <div className="comparison-col-head"><span className="lang-badge tla">TLA+</span>状態の関係</div>
                <pre><code>{guide.tla}</code></pre>
              </div>
            </div>

            <div className="comparison-points">
              {(guide.points || []).map((point, i) => (
                <div key={`${point.language}-${i}`} className="comparison-point">
                  <span className="comparison-point-lang">{point.language}</span>
                  <span>{point.text}</span>
                </div>
              ))}
            </div>

            <div className="comparison-pitfalls">
              <h4>つまずきやすい点</h4>
              <ul>
                {(guide.pitfalls || []).map((item, i) => <li key={i}>{item}</li>)}
              </ul>
            </div>
          </section>
        </div>
        <div className="comparison-note">
          C / Python との対応は理解のための近似です。TLA+ では代入ではなく、現在状態と次状態の関係を書きます。
        </div>
      </div>
    </div>
  );
}
