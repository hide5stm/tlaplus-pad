import React, { useEffect, useRef, useState } from 'react';
import { REPL_LESSONS, REPL_COURSE_PROGRESS_KEY } from './repl-lessons.js';
import { extractReplResult, isReplPromptComplete, matchesReplExpected } from './repl.js';
import { symbolById } from './symbols.js';
import { convertAsciiToUnicode } from '../../../shared/tla-unicode.js';

function loadProgress() {
  try {
    const raw = JSON.parse(localStorage.getItem(REPL_COURSE_PROGRESS_KEY) || '{}');
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  } catch {
    return {};
  }
}

export default function ReplCourseModal({ options, onClose }) {
  const [sessionId, setSessionId] = useState(null);
  const [starting, setStarting] = useState(true);
  const [alive, setAlive] = useState(true);
  const [output, setOutput] = useState('');
  const [error, setError] = useState('');
  const [progress, setProgress] = useState(loadProgress);
  const initialLesson = REPL_LESSONS.find((l) => !loadProgress()[l.id]?.completed) || REPL_LESSONS[0];
  const [lessonId, setLessonId] = useState(initialLesson.id);
  const [input, setInput] = useState(initialLesson.expression);
  const [feedback, setFeedback] = useState(null);
  const [runningLesson, setRunningLesson] = useState(false);
  const [showExpected, setShowExpected] = useState(false);
  const sessionRef = useRef(null);
  const outputRef = useRef('');
  const pendingRef = useRef(null);
  const outputPaneRef = useRef(null);

  const lesson = REPL_LESSONS.find((l) => l.id === lessonId) || REPL_LESSONS[0];
  const ready = output.includes('(tla+)');
  const completedCount = REPL_LESSONS.filter((l) => progress[l.id]?.completed).length;
  const pct = Math.round((completedCount / REPL_LESSONS.length) * 100);
  const nextLesson = REPL_LESSONS.find((l) => !progress[l.id]?.completed) || null;

  const clearPending = () => {
    const pending = pendingRef.current;
    if (pending?.timer) clearTimeout(pending.timer);
    pendingRef.current = null;
  };

  const failPending = (message) => {
    const pending = pendingRef.current;
    if (!pending) return;
    if (pending.timer) clearTimeout(pending.timer);
    pendingRef.current = null;
    setRunningLesson(false);
    if (message) setError(message);
  };

  const closeAll = async () => {
    clearPending();
    const id = sessionRef.current;
    sessionRef.current = null;
    if (id) {
      try {
        await fetch('/api/repl/close', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ sessionId: id }),
          keepalive: true,
        });
      } catch { /* ignore */ }
    }
    onClose();
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/repl/start', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ options }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
        if (cancelled) {
          fetch('/api/repl/close', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ sessionId: data.sessionId }),
            keepalive: true,
          }).catch(() => {});
          return;
        }
        sessionRef.current = data.sessionId;
        setSessionId(data.sessionId);
        setStarting(false);
      } catch (err) {
        if (!cancelled) {
          setError(String(err?.message || err));
          setStarting(false);
          setAlive(false);
        }
      }
    })();
    return () => {
      cancelled = true;
      const id = sessionRef.current;
      sessionRef.current = null;
      if (id) {
        fetch('/api/repl/close', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ sessionId: id }),
          keepalive: true,
        }).catch(() => {});
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => () => {
    if (pendingRef.current?.timer) clearTimeout(pendingRef.current.timer);
    pendingRef.current = null;
  }, []);

  useEffect(() => {
    if (!sessionId) return undefined;
    let stopped = false;
    const poll = async () => {
      try {
        const res = await fetch(`/api/repl/poll?sessionId=${encodeURIComponent(sessionId)}`);
        if (!res.ok) return;
        const data = await res.json();
        if (stopped || !data.ok) return;
        if (data.missing) {
          setAlive(false);
          failPending('REPL セッションが終了しました。もう一度開いてください。');
          return;
        }
        const nextOutput = data.output || '';
        outputRef.current = nextOutput;
        setOutput(nextOutput);
        setAlive(Boolean(data.alive));
        if (!data.alive) {
          failPending('REPL セッションが終了しました。もう一度開いてください。');
          return;
        }
        const pending = pendingRef.current;
        if (pending) {
          const freshRaw = nextOutput.startsWith(pending.before)
            ? nextOutput.slice(pending.before.length)
            : nextOutput;
          if (isReplPromptComplete(freshRaw)) {
            if (pending.timer) clearTimeout(pending.timer);
            pendingRef.current = null;
            setRunningLesson(false);
            const actual = extractReplResult(pending.before, nextOutput);
            const ok = matchesReplExpected(actual, pending.expected);
            setFeedback({ lessonId: pending.lessonId, ok, actual });
            if (ok) {
              setProgress((prev) => {
                const next = {
                  ...prev,
                  [pending.lessonId]: {
                    completed: true,
                    at: Date.now(),
                    result: actual,
                  },
                };
                try { localStorage.setItem(REPL_COURSE_PROGRESS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
                return next;
              });
            }
          }
        }
      } catch { /* retry */ }
    };
    poll();
    const timer = setInterval(poll, 300);
    return () => { stopped = true; clearInterval(timer); };
  }, [sessionId]);

  useEffect(() => {
    if (outputPaneRef.current) outputPaneRef.current.scrollTop = outputPaneRef.current.scrollHeight;
  }, [output]);

  const selectLesson = (next) => {
    if (runningLesson) return;
    setLessonId(next.id);
    setInput(next.expression);
    setFeedback(null);
    setShowExpected(false);
    setError('');
  };

  const resetProgress = () => {
    if (runningLesson) return;
    setProgress({});
    setFeedback(null);
    try { localStorage.removeItem(REPL_COURSE_PROGRESS_KEY); } catch { /* ignore */ }
  };

  const runLesson = async () => {
    if (!sessionId || !alive || starting || !ready || runningLesson) return;
    const expression = input.trim();
    if (!expression) {
      setError('式を入力してください');
      return;
    }
    setError('');
    setFeedback(null);
    setRunningLesson(true);
    const before = outputRef.current;
    const pending = {
      lessonId: lesson.id,
      expected: lesson.expected,
      before,
      startedAt: Date.now(),
      timer: null,
    };
    pending.timer = setTimeout(() => {
      if (pendingRef.current === pending) {
        pendingRef.current = null;
        setRunningLesson(false);
        setError('REPL の評価がタイムアウトしました。セッションを終了しました。モーダルを開き直してください。');
        // Terminate the session so a late response from the timed-out
        // expression cannot be attributed to a later attempt.
        const id = sessionRef.current;
        sessionRef.current = null;
        setSessionId(null);
        setAlive(false);
        if (id) {
          fetch('/api/repl/close', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ sessionId: id }),
            keepalive: true,
          }).catch(() => {});
        }
      }
    }, 15000);
    pendingRef.current = pending;
    try {
      const res = await fetch('/api/repl/input', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId, input: expression }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
    } catch (err) {
      if (pending.timer) clearTimeout(pending.timer);
      if (pendingRef.current === pending) pendingRef.current = null;
      setRunningLesson(false);
      setError(String(err?.message || err));
    }
  };

  const symbolHints = (lesson.symbols || []).map((id) => symbolById(id)).filter(Boolean);
  const unicodeForm = convertAsciiToUnicode(lesson.expression, { skipCommentsAndStrings: true });
  const lessonFeedback = feedback && feedback.lessonId === lesson.id ? feedback : null;

  return (
    <div className="modal-backdrop repl-backdrop repl-course-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) closeAll(); }}>
      <div className="repl-course-modal" role="dialog" aria-modal="true" aria-label="基礎演習（REPL）">
        <div className="about-head">
          <div>
            <h2>基礎演習（Level 0）</h2>
            <p>REPL で論理・集合・量化・関数に慣れる10問です。正しい結果が出ると完了になります。</p>
          </div>
          <button className="about-close" onClick={closeAll} title="閉じる">×</button>
        </div>

        <div className="course-toolbar">
          <span className="course-progress-text">完了 {completedCount} / {REPL_LESSONS.length}</span>
          <div className="course-progress-bar" aria-label="基礎演習の進捗"><i style={{ width: `${pct}%` }} /></div>
          <div className="spacer" />
          {nextLesson ? (
            <button className="tool" onClick={() => selectLesson(nextLesson)} disabled={runningLesson}>
              次のおすすめ: {nextLesson.id} {nextLesson.title}
            </button>
          ) : (
            <span className="repl-course-complete">すべての基礎演習を完了しました</span>
          )}
          <button className="tool" onClick={resetProgress} disabled={completedCount === 0 || runningLesson}>
            進捗をリセット
          </button>
        </div>

        <div className="repl-course-status">
          <span className={`repl-badge ${starting || !ready ? 'starting' : alive ? 'alive' : 'ended'}`}>
            {starting || !ready ? '起動中…' : alive ? '接続中' : '終了'}
          </span>
          <span className="repl-hint">式を編集して「実行して判定」を押します。TLC REPL が結果を返します。</span>
        </div>
        {error && <div className="repl-error">{error}</div>}

        <div className="repl-course-layout">
          <aside className="repl-lesson-list" aria-label="基礎演習の問題一覧">
            {REPL_LESSONS.map((item) => {
              const done = Boolean(progress[item.id]?.completed);
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`repl-lesson ${item.id === lesson.id ? 'active' : ''} ${done ? 'completed' : ''}`}
                  onClick={() => selectLesson(item)}
                  disabled={runningLesson}
                >
                  <span className="repl-lesson-id">{item.id}</span>
                  <span className="repl-lesson-title">{item.title}</span>
                  <span className="repl-lesson-check">{done ? '✓' : ''}</span>
                </button>
              );
            })}
          </aside>

          <section className="repl-exercise">
            <div className="repl-exercise-head">
              <span className="course-chapter">{lesson.chapter}</span>
              <h3>{lesson.title}</h3>
              <span className="repl-mode-badge" title="用意された式を実行して確認する体験型の演習です">体験</span>
              <span className="repl-exercise-id">{lesson.id}</span>
            </div>
            <p className="repl-exercise-prompt">{lesson.prompt}</p>
            <div className="repl-expression-box">
              <span className="cm-hover-label">式</span>
              <code>{lesson.expression}</code>
              {unicodeForm !== lesson.expression && (
                <span className="repl-unicode-alt">Unicode: <code>{unicodeForm}</code></span>
              )}
            </div>

            <label className="repl-exercise-input-label">
              実行する式
              <input
                className="repl-exercise-input"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={!alive || starting || !ready || runningLesson}
                aria-label="演習の式"
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); runLesson(); } }}
              />
            </label>
            <div className="repl-exercise-actions">
              <button className="primary" onClick={runLesson} disabled={!alive || starting || !ready || runningLesson || !input.trim()}>
                {runningLesson ? '評価中…' : '実行して判定'}
              </button>
              <button className="tool" onClick={() => setInput(lesson.expression)} disabled={!alive || starting || !ready || runningLesson}>
                式を戻す
              </button>
              <button className="tool" onClick={() => setShowExpected((v) => !v)} disabled={runningLesson}>
                期待結果を見る
              </button>
              {showExpected && <code className="repl-expected">期待結果: {lesson.expected}</code>}
            </div>

            {lessonFeedback && (
              <div className={`repl-feedback ${lessonFeedback.ok ? 'ok' : 'wrong'}`} role="status">
                {lessonFeedback.ok
                  ? `正解！ 結果: ${lessonFeedback.actual}`
                  : `期待結果と異なります。実際の結果: ${lessonFeedback.actual || '（なし）'}`}
              </div>
            )}

            <details className="repl-hint" open>
              <summary>ヒント</summary>
              <p>{lesson.hint}</p>
              {symbolHints.length > 0 && (
                <div className="repl-symbol-hints">
                  {symbolHints.map((entry) => (
                    <span key={entry.id} className="repl-symbol-hint">
                      <b>{entry.unicode ? `${entry.unicode} (${entry.ascii})` : entry.ascii}</b>
                      {' '}{entry.name} — {entry.summary}
                    </span>
                  ))}
                </div>
              )}
            </details>

            <div className="repl-exercise-output">
              <div className="repl-output-head">TLC REPL 出力</div>
              <pre ref={outputPaneRef} aria-label="基礎演習のREPL出力">{output || (starting ? 'REPL を起動しています…' : '')}</pre>
            </div>
          </section>
        </div>
        <div className="repl-note">
          基礎演習の進捗は TLC の例題コースとは別に保存されます。REPL は定数レベルの式を評価し、現在の仕様ファイルは自動では読み込みません。
        </div>
      </div>
    </div>
  );
}
