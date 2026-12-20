import test from 'node:test';
import assert from 'node:assert/strict';
import { ReplSessionClient } from '../src/learning/repl-client.js';

const flush = () => new Promise((resolve) => setImmediate(resolve));

class FakeScheduler {
  constructor() {
    this.now = 0;
    this.nextId = 1;
    this.tasks = new Map();
  }
  setTimer = (fn, ms) => {
    const id = this.nextId++;
    this.tasks.set(id, { fn, at: this.now + Math.max(0, ms) });
    return id;
  };
  clearTimer = (id) => { this.tasks.delete(id); };
  async advance(ms) {
    const target = this.now + ms;
    for (;;) {
      let due = null;
      for (const [id, task] of this.tasks) {
        if (task.at > target) continue;
        if (!due || task.at < due.task.at || (task.at === due.task.at && id < due.id)) {
          due = { id, task };
        }
      }
      if (!due) break;
      this.tasks.delete(due.id);
      this.now = due.task.at;
      due.task.fn();
      await flush();
    }
    this.now = target;
    await flush();
  }
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const response = (data, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => data,
});

class MockServer {
  constructor() {
    this.sessionId = 's1';
    this.output = 'Welcome to the TLA+ REPL\n(tla+) ';
    this.outputStart = 0;
    this.revision = 1;
    this.alive = true;
    this.exitCode = null;
    this.busy = false;
    this.missing = false;
    this.pollHook = null;
    this.inputHook = null;
    this.closes = [];
    this.inputs = [];
  }
  get outputEnd() { return this.outputStart + this.output.length; }
  snapshot() {
    return {
      ok: true, sessionId: this.sessionId, revision: this.revision,
      outputStart: this.outputStart, outputEnd: this.outputEnd, output: this.output,
      alive: this.alive, exitCode: this.exitCode,
    };
  }
  append(text) {
    this.output += text;
    this.revision++;
  }
  appendResult(value) {
    this.append(`${value}\n(tla+) `);
    this.busy = false;
  }
  trimTo(offset) {
    const remove = offset - this.outputStart;
    if (remove <= 0) return;
    this.output = this.output.slice(remove);
    this.outputStart = offset;
    this.revision++;
  }
  acceptAck(body) {
    if (this.busy) return response({ ok: false, error: '前の評価がまだ完了していません' }, 409);
    this.busy = true;
    const ack = {
      ok: true, sessionId: this.sessionId, requestId: body.requestId,
      acceptedAtOutputEnd: this.outputEnd, acceptedRevision: this.revision,
    };
    this.inputs.push(body);
    return response(ack);
  }
}

function createHarness(options = {}) {
  const scheduler = new FakeScheduler();
  const server = new MockServer();
  if (options.output !== undefined) {
    server.output = options.output;
    server.revision++;
  }
  const requests = [];
  const states = [];
  const results = [];
  const attemptErrors = [];
  const fetchImpl = async (url, init = {}) => {
    const path = url.split('?')[0];
    const body = init.body ? JSON.parse(init.body) : null;
    requests.push({ path, method: init.method || 'GET', body });
    if (path.endsWith('/api/repl/start')) {
      return response({ ok: true, sessionId: server.sessionId });
    }
    if (path.endsWith('/api/repl/poll')) {
      if (server.pollHook) return server.pollHook(server);
      if (server.missing) {
        return response({
          ok: true, missing: true, sessionId: server.sessionId, revision: 0,
          outputStart: 0, outputEnd: 0, output: '', alive: false, exitCode: null,
        });
      }
      return response(server.snapshot());
    }
    if (path.endsWith('/api/repl/input')) {
      if (server.inputHook) return server.inputHook(server, body);
      return server.acceptAck(body);
    }
    if (path.endsWith('/api/repl/close')) {
      server.closes.push(body.sessionId);
      return response({ ok: true });
    }
    throw new Error(`unexpected fetch ${url}`);
  };
  let reqCounter = 0;
  const client = new ReplSessionClient({
    fetchImpl,
    setTimer: scheduler.setTimer,
    clearTimer: scheduler.clearTimer,
    pollIntervalMs: options.pollIntervalMs ?? 300,
    timeoutMs: options.timeoutMs ?? 15000,
    makeRequestId: () => `req-${++reqCounter}`,
    onState: (s) => states.push(s),
    onAttemptResult: (r) => results.push(r),
    onAttemptError: (e) => attemptErrors.push(e),
  });
  return {
    client, server, scheduler, requests, states, results, attemptErrors, fetchImpl,
    pollRequests: () => requests.filter((r) => r.path.endsWith('/api/repl/poll')),
    inputRequests: () => requests.filter((r) => r.path.endsWith('/api/repl/input')),
    acceptAck: (body) => server.acceptAck(body),
  };
}

async function startReady(h) {
  const id = await h.client.start({ memoryMb: 512 });
  assert.equal(id, 's1');
  await flush();
  await h.scheduler.advance(0);
  await flush();
  assert.equal(h.client.getState().phase, 'ready');
}

async function runAndResult(h, lessonId, expression, expected, actual = expected) {
  const ack = await h.client.runAttempt({ lessonId, expression, expected });
  assert.equal(ack.ok, true);
  await flush();
  h.server.appendResult(actual);
  await h.scheduler.advance(0);
  await flush();
}

test('T01-01: two consecutive exercises are scored from their own result frames', async () => {
  const h = createHarness();
  await startReady(h);
  await runAndResult(h, '00-01', 'TRUE \\/ FALSE', 'TRUE', 'TRUE');
  assert.equal(h.results.length, 1);
  assert.equal(h.results[0].lessonId, '00-01');
  assert.equal(h.results[0].actual, 'TRUE');
  assert.equal(h.results[0].ok, true);
  assert.equal(h.client.getState().phase, 'ready');
  await runAndResult(h, '00-02', 'TRUE /\\ FALSE', 'FALSE', 'FALSE');
  assert.equal(h.results.length, 2);
  assert.equal(h.results[1].lessonId, '00-02');
  assert.equal(h.results[1].actual, 'FALSE');
  assert.equal(h.results[1].ok, true);
  assert.equal(h.client.getState().phase, 'ready');
});

test('T01-02: an old poll response arriving after submit/ack is discarded and state is unchanged', async () => {
  const h = createHarness();
  await startReady(h);
  const oldPoll = deferred();
  h.server.pollHook = () => oldPoll.promise;
  await h.scheduler.advance(300);
  await flush();
  assert.equal(h.pollRequests().length, 2);

  const pendingAck = deferred();
  h.server.inputHook = (server, body) => {
    const acceptedAtOutputEnd = server.outputEnd;
    const acceptedRevision = server.revision;
    return new Promise((resolve) => {
      pendingAck.promise.then(() => {
        server.busy = true;
        server.inputs.push(body);
        resolve(response({
          ok: true, sessionId: server.sessionId, requestId: body.requestId,
          acceptedAtOutputEnd, acceptedRevision,
        }));
      });
    });
  };
  const attemptPromise = h.client.runAttempt({ lessonId: '00-01', expression: 'TRUE \\/ FALSE', expected: 'TRUE' });
  await flush();
  assert.equal(h.client.getState().phase, 'submitting');
  const statesBeforeOld = h.states.length;
  h.server.appendResult('TRUE');
  oldPoll.resolve(response(h.server.snapshot()));
  await flush();
  assert.equal(h.results.length, 0);
  assert.equal(h.states.length, statesBeforeOld);

  pendingAck.resolve();
  assert.equal((await attemptPromise).ok, true);
  assert.equal(h.client.getState().phase, 'waiting');
  h.server.pollHook = null;
  await h.scheduler.advance(0);
  await flush();
  assert.equal(h.results.length, 1);
  assert.equal(h.results[0].actual, 'TRUE');
});

test('T01-03: only one poll request is in flight even when a poll exceeds the interval', async () => {
  const h = createHarness();
  await startReady(h);
  const slow = deferred();
  h.server.pollHook = () => slow.promise;
  await h.scheduler.advance(300);
  await flush();
  const countWhileSlow = h.pollRequests().length;
  assert.equal(countWhileSlow, 2);
  const statesWhileSlow = h.states.length;
  await h.scheduler.advance(1200);
  await flush();
  assert.equal(h.pollRequests().length, countWhileSlow);
  assert.equal(h.states.length, statesWhileSlow);
  assert.equal(h.client.getState().phase, 'ready');
  slow.resolve(response(h.server.snapshot()));
  await flush();
  await h.scheduler.advance(299);
  assert.equal(h.pollRequests().length, countWhileSlow);
  await h.scheduler.advance(1);
  await flush();
  assert.equal(h.pollRequests().length, countWhileSlow + 1);
});

test('T01-04: a poll response before the input ack cannot score the attempt', async () => {
  const h = createHarness();
  await startReady(h);
  const earlyPoll = deferred();
  h.server.pollHook = () => earlyPoll.promise;
  await h.scheduler.advance(300);
  await flush();
  const pendingAck = deferred();
  h.server.inputHook = (server, body) => {
    const acceptedAtOutputEnd = server.outputEnd;
    const acceptedRevision = server.revision;
    return new Promise((resolve) => {
      pendingAck.promise.then(() => {
        server.busy = true;
        server.inputs.push(body);
        resolve(response({
          ok: true, sessionId: server.sessionId, requestId: body.requestId,
          acceptedAtOutputEnd, acceptedRevision,
        }));
      });
    });
  };
  const attemptPromise = h.client.runAttempt({ lessonId: '00-01', expression: 'TRUE \\/ FALSE', expected: 'TRUE' });
  await flush();
  earlyPoll.resolve(response(h.server.snapshot()));
  await flush();
  assert.equal(h.results.length, 0);
  assert.equal(h.client.getState().phase, 'submitting');
  pendingAck.resolve();
  await attemptPromise;
  h.server.pollHook = null;
  h.server.appendResult('TRUE');
  await h.scheduler.advance(0);
  await flush();
  assert.equal(h.results.length, 1);
  assert.equal(h.results[0].ok, true);
});

test('T01-05: timeout scores nothing and late results cannot revive the session', async () => {
  const h = createHarness({ timeoutMs: 15000 });
  await startReady(h);
  const latePoll = deferred();
  h.server.pollHook = () => latePoll.promise;
  const ack = await h.client.runAttempt({ lessonId: '00-01', expression: 'TRUE \\/ FALSE', expected: 'TRUE' });
  assert.equal(ack.ok, true);
  await flush();
  await h.scheduler.advance(15000);
  await flush();
  assert.equal(h.client.getState().phase, 'failed');
  assert.match(h.client.getState().error, /タイムアウト/);
  assert.deepEqual(h.server.closes, ['s1']);
  assert.equal(h.results.length, 0);
  assert.equal(h.attemptErrors.length, 1);
  h.server.appendResult('TRUE');
  latePoll.resolve(response(h.server.snapshot()));
  await flush();
  await h.scheduler.advance(1000);
  await flush();
  assert.equal(h.results.length, 0);
  assert.equal(h.client.getState().phase, 'failed');
  assert.equal(h.server.closes.length, 1);
});

test('T01-06: lost input response does not auto-resend or score and can be restarted', async () => {
  const h = createHarness();
  await startReady(h);
  h.server.inputHook = async () => { throw new Error('connection reset'); };
  const res = await h.client.runAttempt({ lessonId: '00-01', expression: 'TRUE \\/ FALSE', expected: 'TRUE' });
  assert.equal(res.ok, false);
  assert.equal(h.client.getState().phase, 'failed');
  assert.equal(h.inputRequests().length, 1);
  assert.deepEqual(h.server.closes, ['s1']);
  assert.equal(h.results.length, 0);
  await h.scheduler.advance(5000);
  await flush();
  assert.equal(h.inputRequests().length, 1);
  assert.equal(h.client.getState().phase, 'failed');
  h.server.closes.length = 0;
  h.server.busy = false;
  h.server.inputHook = null;
  // A fresh start is possible on the same client instance.
  const started = await h.client.start();
  assert.equal(started, 's1');
  await flush();
  await h.scheduler.advance(0);
  await flush();
  assert.equal(h.client.getState().phase, 'ready');
});

test('T01-07: output cap trimming across the evaluation boundary fails without scoring', async () => {
  const h = createHarness();
  await startReady(h);
  const ack = await h.client.runAttempt({ lessonId: '00-01', expression: 'TRUE \\/ FALSE', expected: 'TRUE' });
  assert.equal(ack.ok, true);
  const boundary = ack.acceptedAtOutputEnd;
  await flush();
  h.server.append('TRUE\n(tla+) ');
  h.server.trimTo(boundary + 5);
  await h.scheduler.advance(0);
  await flush();
  assert.equal(h.results.length, 0);
  assert.equal(h.client.getState().phase, 'failed');
  assert.match(h.client.getState().error, /上限/);
  assert.deepEqual(h.server.closes, ['s1']);
});

test('T01-08: output cap trimming strictly before the boundary still scores the complete frame', async () => {
  const h = createHarness();
  await startReady(h);
  const ack = await h.client.runAttempt({ lessonId: '00-01', expression: 'TRUE \\/ FALSE', expected: 'TRUE' });
  assert.equal(ack.ok, true);
  const boundary = ack.acceptedAtOutputEnd;
  await flush();
  // Keep 5 characters before the accepted boundary and append the result.
  h.server.outputStart = boundary - 5;
  h.server.output = 'abcdeTRUE\n(tla+) ';
  h.server.revision++;
  h.server.busy = false;
  await h.scheduler.advance(0);
  await flush();
  assert.equal(h.results.length, 1);
  assert.equal(h.results[0].actual, 'TRUE');
  assert.equal(h.results[0].ok, true);
  assert.equal(h.client.getState().phase, 'ready');
});

test('T01-09: dispose during a delayed poll/ack sends close once and ignores late responses', async () => {
  const h = createHarness();
  await startReady(h);
  const latePoll = deferred();
  h.server.pollHook = () => latePoll.promise;
  await h.scheduler.advance(300);
  await flush();
  const stateCount = h.states.length;
  await h.client.dispose();
  assert.deepEqual(h.server.closes, ['s1']);
  h.server.appendResult('TRUE');
  latePoll.resolve(response(h.server.snapshot()));
  await flush();
  await h.scheduler.advance(1000);
  await flush();
  assert.equal(h.results.length, 0);
  assert.equal(h.states.length, stateCount);
  assert.deepEqual(h.server.closes, ['s1']);
  await h.client.dispose();
  assert.deepEqual(h.server.closes, ['s1']);

  // Delayed input ack after dispose is ignored too.
  const h2 = createHarness();
  await startReady(h2);
  const pendingAck = deferred();
  h2.server.inputHook = (server, body) => new Promise((resolve) => {
    pendingAck.promise.then(() => {
      server.busy = true;
      server.inputs.push(body);
      resolve(response({
        ok: true, sessionId: server.sessionId, requestId: body.requestId,
        acceptedAtOutputEnd: server.outputEnd, acceptedRevision: server.revision,
      }));
    });
  });
  const attempt = h2.client.runAttempt({ lessonId: '00-01', expression: 'TRUE \\/ FALSE', expected: 'TRUE' });
  await flush();
  const states2 = h2.states.length;
  await h2.client.dispose();
  assert.deepEqual(h2.server.closes, ['s1']);
  pendingAck.resolve();
  const stale = await attempt;
  assert.equal(stale.ok, false);
  assert.equal(stale.stale, true);
  await flush();
  assert.equal(h2.results.length, 0);
  assert.equal(h2.states.length, states2);
  assert.deepEqual(h2.server.closes, ['s1']);
});

test('T01-10: abnormal exit or missing session fails the attempt and never scores', async () => {
  const h = createHarness();
  await startReady(h);
  const ack = await h.client.runAttempt({ lessonId: '00-01', expression: 'TRUE \\/ FALSE', expected: 'TRUE' });
  assert.equal(ack.ok, true);
  await flush();
  h.server.alive = false;
  h.server.exitCode = 2;
  h.server.revision++;
  await h.scheduler.advance(0);
  await flush();
  assert.equal(h.results.length, 0);
  assert.equal(h.attemptErrors.length, 1);
  assert.equal(h.client.getState().phase, 'failed');
  assert.match(h.client.getState().error, /終了/);
  await h.scheduler.advance(1000);
  await flush();
  assert.equal(h.client.getState().phase, 'failed');

  const h2 = createHarness();
  await startReady(h2);
  h2.server.missing = true;
  await h2.scheduler.advance(300);
  await flush();
  assert.equal(h2.client.getState().phase, 'failed');
  assert.match(h2.client.getState().error, /見つかりません/);
});

test('T01-11: Unicode offsets and frame values stay consistent across the client', async () => {
  const h = createHarness({ output: '起動\n(tla+) ' });
  await startReady(h);
  await runAndResult(h, '00-06', '{1, 2} \\cup {2, 3}', '{1, 2, 3}', '{1, 2, 3}');
  assert.equal(h.results.length, 1);
  assert.equal(h.results[0].actual, '{1, 2, 3}');
  const state = h.client.getState();
  assert.equal(state.output.length, state.outputEnd - state.outputStart);
});

test('restart with an old poll still in flight is not blocked and ignores that poll', async () => {
  const h = createHarness();
  await startReady(h);
  const slow = deferred();
  h.server.pollHook = () => slow.promise;
  await h.scheduler.advance(300);
  await flush();
  assert.equal(h.pollRequests().length, 2);
  // Fail the attempt while the slow poll is still unresolved.
  h.server.inputHook = async () => { throw new Error('reset'); };
  const failed = await h.client.runAttempt({ lessonId: '00-01', expression: 'x', expected: 'y' });
  assert.equal(failed.ok, false);
  assert.equal(h.client.getState().phase, 'failed');
  const beforeRestart = h.pollRequests().length;
  h.server.pollHook = null;
  h.server.inputHook = null;
  h.server.busy = false;
  const id = await h.client.start();
  assert.equal(id, 's1');
  await flush();
  await h.scheduler.advance(0);
  await flush();
  assert.equal(h.client.getState().phase, 'ready');
  assert.ok(h.pollRequests().length > beforeRestart);
  // The old slow poll resolving later must not alter the new ready session.
  const statesBefore = h.states.length;
  slow.resolve(response({ ...h.server.snapshot(), alive: false }));
  await flush();
  await h.scheduler.advance(0);
  await flush();
  assert.equal(h.client.getState().phase, 'ready');
  assert.equal(h.results.length, 0);
  assert.equal(h.states.length, statesBefore);
});

test('T01-12: normal REPL command path still submits and returns to ready without scoring', async () => {
  const h = createHarness();
  await startReady(h);
  const ack = await h.client.submitCommand('1 + 1');
  assert.equal(ack.ok, true);
  await flush();
  h.server.appendResult('2');
  await h.scheduler.advance(0);
  await flush();
  assert.equal(h.results.length, 0);
  assert.equal(h.client.getState().phase, 'ready');
  assert.ok(h.client.getState().output.includes('2\n(tla+) '));
});
