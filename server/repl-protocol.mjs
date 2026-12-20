import { StringDecoder } from 'node:string_decoder';
import { endsWithReplPrompt } from '../shared/repl-protocol.js';

export const DEFAULT_MAX_OUTPUT = 200_000;
export const DEFAULT_RETAIN_OUTPUT = Math.floor(DEFAULT_MAX_OUTPUT * 0.75);

/**
 * Server-side REPL output buffer and input acceptance state.
 * Offsets are JS UTF-16 code-unit positions in the decoded output string:
 *   outputStart = absolute start offset of retained output
 *   outputEnd   = outputStart + output.length (exclusive)
 * Appending bytes decodes UTF-8 incrementally so multi-byte characters split
 * across chunks stay intact.
 */
export class ReplProtocolState {
  constructor({
    maxOutput = DEFAULT_MAX_OUTPUT,
    retainOutput = Math.min(DEFAULT_RETAIN_OUTPUT, maxOutput),
    decoder = new StringDecoder('utf8'),
  } = {}) {
    this.maxOutput = maxOutput;
    this.retainOutput = Math.max(0, Math.min(retainOutput, maxOutput));
    this.decoder = decoder;
    this.output = '';
    this.outputOffset = 0;
    this.revision = 0;
    this.alive = true;
    this.exitCode = null;
    this.pendingInput = null;
  }

  get outputStart() {
    return this.outputOffset;
  }

  get outputEnd() {
    return this.outputOffset + this.output.length;
  }

  appendBytes(chunk) {
    return this.appendText(this.decoder.write(chunk));
  }

  appendText(text) {
    const normalized = String(text ?? '').replace(/\r/g, '');
    if (!normalized) return false;
    this.output += normalized;
    this.revision++;
    if (this.output.length > this.maxOutput) {
      const excess = this.output.length - this.retainOutput;
      this.output = this.output.slice(excess);
      this.outputOffset += excess;
      this.revision++;
    }
    this._updatePendingInput();
    return true;
  }

  flushDecoder() {
    const rest = this.decoder.end();
    if (rest) this.appendText(rest);
    return rest || '';
  }

  _updatePendingInput() {
    const pending = this.pendingInput;
    if (!pending || pending.lost) return;
    if (this.outputOffset > pending.acceptedAtOutputEnd) {
      // The evaluation boundary (and potentially the start of its output) was
      // trimmed by the output cap. Keep the input marked lost so the session
      // rejects further input instead of guessing a result.
      pending.lost = true;
      return;
    }
    const start = pending.acceptedAtOutputEnd - this.outputOffset;
    if (start < 0) return;
    const fresh = this.output.slice(start);
    if (endsWithReplPrompt(fresh)) {
      this.pendingInput = null;
    }
  }

  acceptInput(requestId) {
    if (!this.alive) return { accepted: false, reason: 'ended' };
    if (this.pendingInput) {
      return { accepted: false, reason: this.pendingInput.lost ? 'lost' : 'busy' };
    }
    const boundary = this.outputEnd;
    this.pendingInput = {
      requestId,
      acceptedAtOutputEnd: boundary,
      acceptedRevision: this.revision,
      lost: false,
    };
    return {
      accepted: true,
      requestId,
      acceptedAtOutputEnd: boundary,
      acceptedRevision: this.revision,
    };
  }

  cancelInput(requestId) {
    if (this.pendingInput?.requestId === requestId) this.pendingInput = null;
  }

  markEnded(exitCode = null) {
    this.flushDecoder();
    let changed = false;
    if (this.alive) {
      this.alive = false;
      changed = true;
    }
    if (this.exitCode !== exitCode) {
      this.exitCode = exitCode;
      changed = true;
    }
    if (changed) this.revision++;
    this.pendingInput = null;
  }

  snapshot() {
    return {
      revision: this.revision,
      outputStart: this.outputOffset,
      outputEnd: this.outputEnd,
      output: this.output,
      alive: this.alive,
      exitCode: this.exitCode,
    };
  }
}
