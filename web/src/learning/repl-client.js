import { endsWithReplPrompt, parseReplFrame } from '../../../shared/repl-protocol.js';
import { matchesReplExpected } from './repl-value.js';

let requestCounter = 0;

function defaultRequestId() {
  requestCounter += 1;
  return `req-${Date.now().toString(36)}-${requestCounter.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Browser client for one REPL session.
 *
 * Guarantees:
 * - at most one poll request in flight; the next poll is scheduled only after
 *   the previous promise settles;
 * - request/session generations and epochs prevent stale responses from
 *   updating UI state or scoring an attempt;
 * - explicit input acceptance ack provides the absolute output boundary; an
 *   attempt only scores a complete frame after that boundary;
 * - timeout, malformed frames, missing/ended sessions and lost output
 *   boundaries terminate the session and never score an attempt;
 * - close/dispose invalidates timers and late responses idempotently.
 *
 * All side effects are injectable for deterministic tests (fetchImpl,
 * setTimer/clearTimer, makeRequestId, now).
 */
export class ReplSessionClient {
  constructor({
    fetchImpl = null,
    setTimer = (fn, ms) => setTimeout(fn, ms),
    clearTimer = (id) => clearTimeout(id),
    baseUrl = '',
    pollIntervalMs = 300,
    timeoutMs = 15000,
    onState = null,
    onAttemptResult = null,
    onAttemptError = null,
    makeRequestId = defaultRequestId,
    now = () => Date.now(),
  } = {}) {
    this.fetchImpl = fetchImpl || ((url, init) => fetch(url, init));
    this.setTimer = setTimer;
    this.clearTimer = clearTimer;
    this.baseUrl = baseUrl;
    this.pollIntervalMs = pollIntervalMs;
    this.timeoutMs = timeoutMs;
    this.onState = onState;
    this.onAttemptResult = onAttemptResult;
    this.onAttemptError = onAttemptError;
    this.makeRequestId = makeRequestId;
    this.now = now;

    this.disposed = false;
    this.generation = 0;
    this.lifecycleEpoch = 0;
    this.pollEpoch = 0;
    this.pollTimer = null;
    this.pollTimerToken = 0;
    this.pollInFlight = null;
    this.pollRequested = false;
    this.paused = false;

    this.sessionId = null;
    this.phase = 'idle';
    this.error = null;
    this.revision = -1;
    this.outputStart = 0;
    this.outputEnd = 0;
    this.output = '';
    this.alive = false;
    this.exitCode = null;
    this.startupPromptSeen = false;
    this.pendingAttempt = null;
    this.submittingKind = null;
  }

  getState() {
    const attemptPending = this.pendingAttempt?.kind === 'attempt';
    return {
      sessionId: this.sessionId,
      phase: this.phase,
      starting: this.phase === 'idle' || this.phase === 'starting',
      ready: this.phase === 'ready',
      alive: this.alive && !this.disposed && this.phase !== 'failed' && this.phase !== 'closed',
      busy: this.phase === 'submitting' || this.phase === 'waiting',
      attemptRunning: this.submittingKind === 'attempt' || attemptPending,
      commandRunning: this.submittingKind === 'command' || this.pendingAttempt?.kind === 'command',
      output: this.output,
      outputStart: this.outputStart,
      outputEnd: this.outputEnd,
      revision: this.revision,
      exitCode: this.exitCode,
      error: this.error,
      startupPromptSeen: this.startupPromptSeen,
    };
  }

  emit() {
    if (this.disposed) return;
    try {
      this.onState?.(this.getState());
    } catch { /* UI listener errors must not break protocol handling */ }
  }

  _isTerminal() {
    return this.phase === 'failed' || this.phase === 'closed' || !this.sessionId;
  }

  _cancelPollTimer() {
    if (this.pollTimer != null) {
      this.clearTimer(this.pollTimer);
      this.pollTimer = null;
    }
    this.pollTimerToken += 1;
  }

  _clearPendingTimer(pending = this.pendingAttempt) {
    if (pending?.timer) {
      this.clearTimer(pending.timer);
      pending.timer = null;
    }
  }

  _closeRemote(id) {
    if (!id) return Promise.resolve();
    return Promise.resolve()
      .then(() => this.fetchImpl(`${this.baseUrl}/api/repl/close`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId: id }),
        keepalive: true,
      }))
      .catch(() => {});
  }

  _failTerminal(message, { lessonId = null, requestId = null, closeRemote = true } = {}) {
    if (this.disposed || this.phase === 'failed' || this.phase === 'closed') return;
    const pending = this.pendingAttempt;
    const failedLessonId = lessonId ?? pending?.lessonId ?? null;
    const failedRequestId = requestId ?? pending?.requestId ?? null;
    this._clearPendingTimer(pending);
    this.pendingAttempt = null;
    this.submittingKind = null;
    this.phase = 'failed';
    this.alive = false;
    this.error = message;
    this.paused = false;
    this.pollRequested = false;
    this._cancelPollTimer();
    this.pollEpoch += 1;
    this.lifecycleEpoch += 1;
    const oldSessionId = this.sessionId;
    this.sessionId = null;
    this.generation += 1;
    this.emit();
    if (failedLessonId && this.onAttemptError) {
      try {
        this.onAttemptError({ lessonId: failedLessonId, requestId: failedRequestId, error: message });
      } catch { /* ignore listener errors */ }
    }
    if (closeRemote && oldSessionId) void this._closeRemote(oldSessionId);
  }

  async start(options = {}) {
    if (this.disposed) return null;
    this._cancelPollTimer();
    this._clearPendingTimer(this.pendingAttempt);
    this.pendingAttempt = null;
    this.submittingKind = null;
    this.generation += 1;
    const generation = this.generation;
    // A poll from a previous session/lifecycle may still be resolving. It is
    // guarded by generation/epoch checks; detach it so it cannot block the new
    // session's scheduling slot.
    this.pollInFlight = null;
    this.lifecycleEpoch += 1;
    this.pollEpoch += 1;
    this.phase = 'starting';
    this.error = null;
    this.sessionId = null;
    this.alive = false;
    this.exitCode = null;
    this.revision = -1;
    this.outputStart = 0;
    this.outputEnd = 0;
    this.output = '';
    this.startupPromptSeen = false;
    this.paused = false;
    this.pollRequested = false;
    this.emit();

    let res;
    let data;
    try {
      res = await this.fetchImpl(`${this.baseUrl}/api/repl/start`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ options }),
      });
      data = await res.json().catch(() => null);
    } catch (err) {
      if (this.disposed || generation !== this.generation) return null;
      this._failTerminal(`REPL の起動に失敗しました: ${String(err?.message || err)}`, { closeRemote: false });
      return null;
    }
    if (this.disposed || generation !== this.generation) {
      if (data?.sessionId) void this._closeRemote(data.sessionId);
      return null;
    }
    if (!res.ok || !data || data.ok !== true || typeof data.sessionId !== 'string') {
      this._failTerminal(data?.error || `REPL の起動に失敗しました (HTTP ${res.status})`, { closeRemote: false });
      return null;
    }
    this.sessionId = data.sessionId;
    this.alive = true;
    this.phase = 'starting';
    this.pollEpoch += 1;
    this.paused = false;
    this.emit();
    this._schedulePoll(0);
    return data.sessionId;
  }

  _schedulePoll(delay) {
    if (this.disposed || !this.sessionId || this._isTerminal() || this.paused) return;
    if (this.pollTimer != null) return;
    const token = ++this.pollTimerToken;
    this.pollTimer = this.setTimer(() => {
      this.pollTimer = null;
      if (token !== this.pollTimerToken || this.paused || this.disposed) return;
      void this._pollOnce();
    }, Math.max(0, delay));
  }

  async _fetchPoll(sessionId) {
    try {
      const res = await this.fetchImpl(
        `${this.baseUrl}/api/repl/poll?sessionId=${encodeURIComponent(sessionId)}`,
        { method: 'GET', headers: { accept: 'application/json' } },
      );
      let data = null;
      try { data = await res.json(); } catch { data = null; }
      return { kind: 'response', res, data };
    } catch (error) {
      return { kind: 'network-error', error };
    }
  }

  async _pollOnce() {
    if (this.disposed || !this.sessionId || this._isTerminal()) return;
    if (this.paused) { this.pollRequested = true; return; }
    if (this.pollInFlight) { this.pollRequested = true; return; }

    const generation = this.generation;
    const sessionId = this.sessionId;
    const epoch = this.pollEpoch;
    const request = this._fetchPoll(sessionId);
    this.pollInFlight = request;
    try {
      const outcome = await request;
      if (this.disposed || generation !== this.generation || sessionId !== this.sessionId || this._isTerminal()) return;
      if (epoch !== this.pollEpoch) return; // invalidated by submit/close
      if (outcome.kind === 'network-error') return;
      const { res, data } = outcome;
      if (res?.status === 404) {
        this._handleMissing();
        return;
      }
      if (!res || !res.ok) {
        this._failTerminal(`REPL 状態の取得に失敗しました (HTTP ${res?.status ?? 'error'})`, { closeRemote: false });
        return;
      }
      this._applyPoll(data, generation, epoch);
    } finally {
      if (this.pollInFlight === request) this.pollInFlight = null;
      if (this.disposed || generation !== this.generation || sessionId !== this.sessionId) return;
      if (this._isTerminal()) return;
      if (this.paused) { this.pollRequested = true; return; }
      if (this.pollRequested) {
        this.pollRequested = false;
        this._schedulePoll(0);
      } else if (this.pollTimer == null) {
        this._schedulePoll(this.pollIntervalMs);
      }
    }
  }

  _handleMissing() {
    this._failTerminal('REPL セッションが見つかりません。モーダルを開き直してください。', { closeRemote: false });
  }

  _applyPoll(data, generation, epoch) {
    if (this.disposed || generation !== this.generation || epoch !== this.pollEpoch) return;
    if (!data || data.ok !== true) {
      this._failTerminal('REPL 応答の形式が不正です。セッションを開き直してください。', { closeRemote: false });
      return;
    }
    if (data.missing) { this._handleMissing(); return; }
    if (data.sessionId !== undefined && data.sessionId !== this.sessionId) return;
    const { revision, outputStart, outputEnd, output, alive, exitCode } = data;
    if (!Number.isInteger(revision) || revision < 0
      || !Number.isInteger(outputStart) || outputStart < 0
      || !Number.isInteger(outputEnd) || outputEnd < outputStart
      || typeof output !== 'string' || output.length !== outputEnd - outputStart
      || typeof alive !== 'boolean') {
      this._failTerminal('REPL 応答の形式が不正です。セッションを開き直してください。', { closeRemote: false });
      return;
    }
    if (revision < this.revision) return; // stale snapshot
    if (outputStart < this.outputStart || outputEnd < this.outputEnd) return;
    this.revision = revision;
    this.outputStart = outputStart;
    this.outputEnd = outputEnd;
    this.output = output;
    this.alive = alive;
    this.exitCode = exitCode ?? null;

    if (!alive) {
      this._failTerminal(
        this.exitCode == null ? 'REPL セッションが終了しました。モーダルを開き直してください。'
          : `REPL セッションが終了しました (exit ${this.exitCode})。モーダルを開き直してください。`,
        { closeRemote: false },
      );
      return;
    }
    if (this.phase === 'starting') {
      if (endsWithReplPrompt(this.output)) {
        this.startupPromptSeen = true;
        this.phase = 'ready';
      }
      this.emit();
      return;
    }
    if (this.phase === 'waiting' && this.pendingAttempt) {
      this._maybeCompletePending();
    }
    if (!this._isTerminal()) this.emit();
  }

  _maybeCompletePending() {
    const pending = this.pendingAttempt;
    if (!pending) return;
    const boundary = pending.acceptedAtOutputEnd;
    if (this.outputEnd < boundary) return;
    if (this.outputStart > boundary) {
      if (pending.kind === 'command') {
        if (endsWithReplPrompt(this.output)) {
          this._clearPendingTimer(pending);
          this.pendingAttempt = null;
          this.phase = 'ready';
        }
        return;
      }
      this._failTerminal(
        'REPL 出力の上限により評価区間の先頭が失われました。セッションを終了しました。',
        { lessonId: pending.lessonId, requestId: pending.requestId, closeRemote: true },
      );
      return;
    }
    const freshRaw = this.output.slice(boundary - this.outputStart);
    const frame = parseReplFrame(freshRaw);
    if (!frame.complete) return;
    this._clearPendingTimer(pending);
    this.pendingAttempt = null;
    if (pending.kind === 'command') {
      this.phase = 'ready';
      return;
    }
    this.phase = this.alive ? 'ready' : 'failed';
    const result = {
      lessonId: pending.lessonId,
      requestId: pending.requestId,
      actual: frame.value,
      expected: pending.expected,
      ok: matchesReplExpected(frame.value, pending.expected),
      completedAt: this.now(),
    };
    try {
      this.onAttemptResult?.(result);
    } catch { /* ignore listener errors */ }
  }

  _handleAttemptTimeout(requestId) {
    const pending = this.pendingAttempt;
    if (!pending || pending.requestId !== requestId) return;
    if (this.disposed || this.phase !== 'waiting') return;
    const lessonId = pending.lessonId;
    this._failTerminal(
      'REPL の評価がタイムアウトしました。セッションを終了しました。モーダルを開き直してください。',
      { lessonId, requestId, closeRemote: true },
    );
  }

  async _submit(text, attemptInfo) {
    this.error = null;
    this.phase = 'submitting';
    this.paused = true;
    this.pollEpoch += 1;
    this.lifecycleEpoch += 1;
    const lifecycleEpoch = this.lifecycleEpoch;
    this._cancelPollTimer();
    this.emit();

    const generation = this.generation;
    const sessionId = this.sessionId;
    const requestId = this.makeRequestId();
    let res;
    let data;
    try {
      res = await this.fetchImpl(`${this.baseUrl}/api/repl/input`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId, input: text, requestId }),
      });
      data = await res.json().catch(() => null);
    } catch (err) {
      if (this.disposed || generation !== this.generation || sessionId !== this.sessionId
        || lifecycleEpoch !== this.lifecycleEpoch || this.phase !== 'submitting') {
        return { ok: false, stale: true };
      }
      this._failTerminal(
        '入力の送信結果を確認できませんでした。自動再送は行いません。セッションを開き直してください。',
        { lessonId: attemptInfo?.lessonId ?? null, requestId, closeRemote: true },
      );
      return { ok: false, error: String(err?.message || err) };
    }
    if (this.disposed || generation !== this.generation || sessionId !== this.sessionId
      || lifecycleEpoch !== this.lifecycleEpoch || this.phase !== 'submitting') {
      return { ok: false, stale: true };
    }
    if (!res.ok || !data || data.ok !== true) {
      const message = data?.error || `REPL 入力に失敗しました (HTTP ${res.status})`;
      this._failTerminal(`${message}。セッションを開き直してください。`, {
        lessonId: attemptInfo?.lessonId ?? null,
        requestId,
        closeRemote: true,
      });
      return { ok: false, error: message };
    }
    if (data.sessionId !== sessionId || data.requestId !== requestId
      || !Number.isInteger(data.acceptedAtOutputEnd) || data.acceptedAtOutputEnd < 0) {
      this._failTerminal('REPL 入力応答の形式が不正です。セッションを開き直してください。', {
        lessonId: attemptInfo?.lessonId ?? null,
        requestId,
        closeRemote: true,
      });
      return { ok: false, error: 'invalid acknowledgment' };
    }
    const kind = this.submittingKind === 'attempt' ? 'attempt' : 'command';
    this.submittingKind = null;
    const pending = {
      kind,
      ...(attemptInfo || {}),
      requestId,
      acceptedAtOutputEnd: data.acceptedAtOutputEnd,
      timer: null,
    };
    if (pending.kind === 'attempt') {
      pending.timer = this.setTimer(() => this._handleAttemptTimeout(requestId), this.timeoutMs);
    }
    this.pendingAttempt = pending;
    this.phase = 'waiting';
    this.paused = false;
    this.pollEpoch += 1;
    this.emit();
    this.pollRequested = true;
    if (!this.pollInFlight) {
      this.pollRequested = false;
      this._schedulePoll(0);
    }
    return { ok: true, requestId, acceptedAtOutputEnd: pending.acceptedAtOutputEnd };
  }

  async submitCommand(text) {
    if (this.disposed) return { ok: false, error: 'disposed', stale: true };
    if (this.phase !== 'ready' || this.pendingAttempt || this.submittingKind) {
      return { ok: false, error: 'REPL の準備ができていません' };
    }
    const input = String(text ?? '').trim();
    if (!input) return { ok: false, error: '式を入力してください' };
    this.submittingKind = 'command';
    return this._submit(input, null);
  }

  async runAttempt({ lessonId, expression, expected }) {
    if (this.disposed) return { ok: false, error: 'disposed', stale: true };
    if (this.phase !== 'ready' || this.pendingAttempt || this.submittingKind) {
      return { ok: false, error: 'REPL の評価が完了するまでお待ちください' };
    }
    const input = String(expression ?? '').trim();
    if (!input) return { ok: false, error: '式を入力してください' };
    this.submittingKind = 'attempt';
    return this._submit(input, { lessonId, expected });
  }

  async dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.phase = 'closed';
    this.alive = false;
    this.lifecycleEpoch += 1;
    this.pollEpoch += 1;
    this._cancelPollTimer();
    this._clearPendingTimer(this.pendingAttempt);
    this.pendingAttempt = null;
    this.submittingKind = null;
    this.paused = false;
    this.pollRequested = false;
    const id = this.sessionId;
    this.sessionId = null;
    this.generation += 1;
    await this._closeRemote(id);
  }
}
