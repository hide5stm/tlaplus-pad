// Parsers for the textual output of pcal.trans, SANY and TLC.
// The formats are stable across tla2tools releases; regexes are intentionally
// tolerant so minor version differences do not break diagnostics.

export function parsePcalDiagnostics(output) {
  const diagnostics = [];
  const lines = output.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!/^ -- /.test(line)) continue;
    // The location is on one of the next two lines: "    line 8, column 11."
    let loc = null;
    for (let j = i + 1; j < Math.min(i + 4, lines.length); j++) {
      const m = lines[j].match(/line\s+(\d+),\s*column\s+(\d+)/i);
      if (m) { loc = { line: Number(m[1]), col: Number(m[2]) }; break; }
    }
    diagnostics.push({
      source: 'pcal',
      severity: 'error',
      line: loc?.line ?? 1,
      col: loc?.col ?? 1,
      message: line.replace(/^ -- /, '').trim(),
    });
  }
  // "Unrecoverable error:" without a "-- ..." detail line
  if (diagnostics.length === 0 && /Unrecoverable error/i.test(output)) {
    const m = output.match(/Unrecoverable error:?\s*\n?\s*(.*)/i);
    const loc = output.match(/line\s+(\d+),\s*column\s+(\d+)/i);
    diagnostics.push({
      source: 'pcal',
      severity: 'error',
      line: loc ? Number(loc[1]) : 1,
      col: loc ? Number(loc[2]) : 1,
      message: (m?.[1] || 'PlusCal translation failed').trim(),
    });
  }
  return diagnostics;
}

export function parseSanyDiagnostics(output) {
  const diagnostics = [];

  // Parse errors:  Encountered "====" at line 4, column 1 and token "+"
  const encountered = /Encountered\s+"([^"]*)"\s+at\s+line\s+(\d+),\s*column\s+(\d+)\s+and\s+token\s+"([^"]*)"/g;
  let m;
  while ((m = encountered.exec(output)) !== null) {
    diagnostics.push({
      source: 'sany',
      severity: 'error',
      line: Number(m[2]),
      col: Number(m[3]),
      message: `Syntax error: unexpected "${m[1]}"${m[4] ? ` (token "${m[4]}")` : ''}`,
    });
  }

  // Semantic errors:
  //   line 3, col 8 to line 3, col 10 of module Bad2
  //
  //   Unknown operator: `bar'.
  const semantic = /^line\s+(\d+),\s*col\s+(\d+)(?:\s+to\s+line\s+(\d+),\s*col\s+(\d+))?\s+of module\s+(\w+)\s*$/gm;
  const matches = [...output.matchAll(semantic)];
  for (let i = 0; i < matches.length; i++) {
    const sm = matches[i];
    const start = sm.index + sm[0].length;
    const end = i + 1 < matches.length ? matches[i + 1].index : output.length;
    const body = output.slice(start, end);
    const msgLines = [];
    for (const raw of body.split(/\r?\n/)) {
      const t = raw.trim();
      if (!t) {
        if (msgLines.length) break;
        continue;
      }
      if (/^(Starting\.\.\.|Error:|Finished in|\*\*\* Errors|Parsing file|Semantic processing|Linting of module|TLC2 Version|Progress\()/.test(t)) break;
      msgLines.push(t);
    }
    const message = msgLines.join(' ').trim();
    diagnostics.push({
      source: 'sany',
      severity: /warning/i.test(message) ? 'warning' : 'error',
      line: Number(sm[1]),
      col: Number(sm[2]),
      endLine: sm[3] ? Number(sm[3]) : undefined,
      endCol: sm[4] ? Number(sm[4]) : undefined,
      module: sm[5],
      message: message || 'Semantic error',
    });
  }

  if (diagnostics.length === 0) {
    const fatal = output.match(/Fatal errors while parsing[^\n]*/i);
    if (fatal) {
      diagnostics.push({ source: 'sany', severity: 'error', line: 1, col: 1, message: fatal[0] });
    } else if (/\*\*\* Errors:\s*[1-9]/.test(output)) {
      diagnostics.push({ source: 'sany', severity: 'error', line: 1, col: 1, message: 'SANY reported errors (see output)' });
    }
  }
  return diagnostics;
}

const OUTCOME_LABELS = {
  success: '全状態探索完了',
  'success-simulation': 'Simulation（サンプリング）',
  'success-bounded': 'DFS（深さ制限）',
  'apalache-bounded': 'Apalache（有界・長さ上限）',
  'invariant-violation': '不変条件違反',
  'property-violation': '時相プロパティ違反',
  deadlock: 'デッドロック',
  'assertion-failure': 'アサーション失敗',
  'analysis-failed': '解析失敗',
  'config-error': '設定エラー',
  error: '実行エラー',
  timeout: 'タイムアウト',
  aborted: '中断',
  'resource-limit': 'リソース上限',
  unknown: '未完了',
};

export function outcome(kind, { mode = 'bfs', detail = null } = {}) {
  return {
    kind,
    label: OUTCOME_LABELS[kind] || kind,
    mode,
    detail,
    exhaustive: kind === 'success',
    conclusive: ['invariant-violation', 'property-violation', 'deadlock', 'assertion-failure'].includes(kind),
  };
}

function classifyOutcome(output, errors, mode) {
  const joined = output;
  let m = /Invariant (.+?) is violated/.exec(joined);
  if (m) return outcome('invariant-violation', { mode, detail: m[1] });
  m = /Temporal property (.+?) is violated/.exec(joined);
  if (m) return outcome('property-violation', { mode, detail: m[1] });
  if (/Deadlock reached/i.test(joined)) return outcome('deadlock', { mode });
  if (/first argument of Assert evaluated to FALSE/i.test(joined)) return outcome('assertion-failure', { mode });
  if (/Parsing or semantic analysis failed/i.test(joined)) return outcome('analysis-failed', { mode });
  if (/configuration file/i.test(joined)) return outcome('config-error', { mode });
  if (errors.length > 0) return outcome('error', { mode, detail: errors[0] });
  if (mode === 'simulate') return outcome('success-simulation', { mode });
  if (mode === 'dfs') return outcome('success-bounded', { mode });
  if (/Model checking completed\.\s*No error has been found\./i.test(joined)) return outcome('success', { mode });
  if (/Finished in\s+\d+s\s+at/.test(joined)) return outcome('success-bounded', { mode });
  return outcome('unknown', { mode });
}

export function parseTlcResult(output, { mode = 'bfs', maxTraceStates = 0 } = {}) {
  const stats = {};
  const gen = output.match(/(\d+)\s+states generated,\s*(\d+)\s+distinct states found(?:,\s*(\d+)\s+states left on queue)?/);
  if (gen) {
    stats.generated = Number(gen[1]);
    stats.distinct = Number(gen[2]);
    if (gen[3] != null) stats.queue = Number(gen[3]);
  } else {
    const simGen = output.match(/The number of states generated:\s*(\d+)/);
    if (simGen) stats.generated = Number(simGen[1]);
  }
  const traces = output.match(/(\d+)\s+traces generated/);
  if (traces) stats.traces = Number(traces[1]);
  const depth = output.match(/The depth of the complete state graph search is\s+(\d+)/);
  if (depth) stats.depth = Number(depth[1]);
  const time = output.match(/Finished in\s+(\d+)s\s+at/);
  if (time) stats.seconds = Number(time[1]);

  const errors = [];
  for (const line of output.split(/\r?\n/)) {
    if (/^Error: /.test(line)) {
      const msg = line.replace(/^Error:\s*/, '').trim();
      if (!/^The behavior up to this point is:/.test(msg)) errors.push(msg);
    } else if (/^Fatal error/.test(line)) errors.push(line.trim());
  }

  const ok = errors.length === 0
    && (/Model checking completed\.\s*No error has been found\./i.test(output)
      || /Finished in\s+\d+s\s+at/.test(output));
  const trace = parseTrace(output, { maxStates: maxTraceStates });
  const outcomeInfo = classifyOutcome(output, errors, mode);

  return {
    ok: ok && errors.length === 0,
    error: errors[0] || (ok ? null : 'TLC did not complete successfully'),
    errors,
    stats,
    trace: trace.states,
    traceSummary: {
      summarized: trace.summarized,
      totalStates: trace.totalStates,
      omittedStates: trace.omittedStates,
    },
    outcome: outcomeInfo,
    exhaustive: outcomeInfo.exhaustive,
    conclusive: outcomeInfo.conclusive,
  };
}

function parseTrace(output, { maxStates = 0 } = {}) {
  const lines = output.split(/\r?\n/);
  const start = lines.findIndex((l) => l.includes('The behavior up to this point is:'));
  if (start < 0) return { states: [], summarized: false, totalStates: 0, omittedStates: 0 };
  const trace = [];
  let current = null;
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    if (/^\d+\s+states generated/.test(line.trim())) break;
    const sm = line.match(/^State\s+(\d+):\s*(.*)$/);
    if (sm) {
      current = { index: Number(sm[1]), predicate: sm[2].trim(), lines: [line] };
      trace.push(current);
    } else if (current) {
      current.lines.push(line);
    }
  }
  const states = trace.map((s) => ({
    ...s,
    variables: parseVariables(s.lines),
    action: parseTraceAction(s.predicate),
  }));
  if (maxStates > 0 && states.length > maxStates) {
    const head = Math.max(1, Math.floor(maxStates / 2));
    const tail = Math.max(1, maxStates - head);
    const kept = [...states.slice(0, head), ...states.slice(-tail)];
    return {
      states: kept,
      summarized: true,
      totalStates: states.length,
      omittedStates: states.length - kept.length,
    };
  }
  return { states, summarized: false, totalStates: states.length, omittedStates: 0 };
}

function parseVariables(lines) {
  const variables = [];
  let current = null;
  for (const line of lines) {
    if (/^State\s+\d+:/.test(line)) continue;
    const m = line.match(/^\/\\\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (m) {
      current = { name: m[1], value: m[2].trim() };
      variables.push(current);
    } else if (current && line.trim() !== '') {
      current.value += `\n${line.replace(/\s+$/, '')}`;
    }
  }
  return variables;
}

function parseTraceAction(predicate) {
  const wrapped = /<([^>]*)>/.exec(predicate);
  if (!wrapped) return null;
  const inner = wrapped[1];
  const loc = /line\s+(\d+),\s*col\s+(\d+)(?:\s+to\s+line\s+(\d+),\s*col\s+(\d+))?\s+of module\s+([A-Za-z][A-Za-z0-9_]*)/.exec(inner);
  const name = /^([A-Za-z_][A-Za-z0-9_]*)/.exec(inner);
  const proc = /^[A-Za-z_][A-Za-z0-9_]*\(([^)]*)\)/.exec(inner);
  return {
    raw: inner,
    name: name?.[1] ?? null,
    process: proc?.[1] ?? null,
    line: loc ? Number(loc[1]) : null,
    col: loc ? Number(loc[2]) : null,
    module: loc?.[5] ?? null,
  };
}

function trimTrailingBlank(lines) {
  const copy = [...lines];
  while (copy.length && copy[copy.length - 1].trim() === '') copy.pop();
  return copy;
}
