import test from 'node:test';
import assert from 'node:assert/strict';
import { ReplProtocolState } from '../repl-protocol.mjs';

test('protocol state keeps absolute UTF-16 offsets and monotonic revision', () => {
  const state = new ReplProtocolState({ maxOutput: 20, retainOutput: 10 });
  state.appendText('Hello\n(tla+) ');
  assert.equal(state.outputStart, 0);
  assert.equal(state.outputEnd, state.output.length);
  assert.equal(state.snapshot().output.length, state.outputEnd - state.outputStart);
  const rev = state.revision;
  state.appendText('TRUE\n(tla+) ');
  assert.ok(state.revision > rev);
  assert.equal(state.outputEnd, state.outputStart + state.output.length);
  assert.ok(state.outputStart > 0);
  state.appendText('x'.repeat(30));
  assert.ok(state.output.length <= 10);
  assert.ok(state.outputStart > 0);
  assert.equal(state.outputEnd, state.outputStart + state.output.length);
  assert.equal(state.snapshot().output.length, state.outputEnd - state.outputStart);
});

test('protocol state tracks one accepted input and requires a fresh prompt', () => {
  const state = new ReplProtocolState();
  state.appendText('Welcome\n(tla+) ');
  const boundary = state.outputEnd;
  const ack = state.acceptInput('req-1');
  assert.equal(ack.accepted, true);
  assert.equal(ack.acceptedAtOutputEnd, boundary);
  assert.equal(ack.acceptedRevision, state.revision);
  assert.equal(state.acceptInput('req-2').accepted, false);
  assert.equal(state.acceptInput('req-2').reason, 'busy');
  // Data without a complete prompt does not release the input slot.
  state.appendText('TRUE\n(tla');
  assert.equal(state.acceptInput('req-2').reason, 'busy');
  state.appendText('+) ');
  assert.equal(state.pendingInput, null);
  assert.equal(state.acceptInput('req-2').accepted, true);
  state.cancelInput('req-2');
  assert.equal(state.acceptInput('req-3').accepted, true);
});

test('protocol state marks a pending input lost when trimming crosses its boundary', () => {
  const state = new ReplProtocolState({ maxOutput: 12, retainOutput: 6 });
  state.appendText('start (tla+) ');
  const boundary = state.outputEnd;
  assert.equal(state.acceptInput('req-1').accepted, true);
  state.appendText('1234567890');
  assert.ok(state.outputStart > boundary);
  assert.equal(state.pendingInput.lost, true);
  const next = state.acceptInput('req-2');
  assert.equal(next.accepted, false);
  assert.equal(next.reason, 'lost');
});

test('protocol state keeps UTF-8 characters intact across split byte chunks', () => {
  const state = new ReplProtocolState();
  const bytes = Buffer.from('∀x ∈ S: TRUE\n(tla+) ', 'utf8');
  const chunks = [bytes.subarray(0, 1), bytes.subarray(1, 3), bytes.subarray(3, 9), bytes.subarray(9)];
  for (const chunk of chunks) state.appendBytes(chunk);
  assert.equal(state.output, '∀x ∈ S: TRUE\n(tla+) ');
  assert.equal(state.outputEnd, state.output.length);
  assert.equal(state.outputEnd, state.outputStart + state.output.length);
  assert.equal(state.acceptInput('req-utf8').accepted, true);
});

test('protocol state terminal transition clears pending input and updates revision', () => {
  const state = new ReplProtocolState();
  state.appendText('(tla+) ');
  assert.equal(state.acceptInput('req-1').accepted, true);
  const rev = state.revision;
  state.markEnded(3);
  assert.equal(state.alive, false);
  assert.equal(state.exitCode, 3);
  assert.ok(state.revision > rev);
  assert.equal(state.pendingInput, null);
  assert.equal(state.acceptInput('req-2').reason, 'ended');
});
