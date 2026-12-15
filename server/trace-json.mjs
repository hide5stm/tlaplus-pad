// Convert TLC's -dumpTrace json output into the shape used by the trace explorer.

function formatValue(value) {
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number' || typeof value === 'boolean' || value === null) return String(value);
  if (Array.isArray(value)) return `<<${value.map(formatValue).join(', ')}>>`;
  if (typeof value === 'object') {
    const entries = Object.entries(value);
    if (entries.length === 0) return '<<>>';
    return `[${entries.map(([k, v]) => `${k} |-> ${formatValue(v)}`).join(', ')}]`;
  }
  return String(value);
}

export function parseJsonTrace(text, { maxStates = 0 } = {}) {
  if (!text) return null;
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  const counterexample = data?.counterexample;
  if (!counterexample || !Array.isArray(counterexample.state)) return null;

  const allStates = counterexample.state.map((entry) => {
    const [index, vars] = entry;
    return {
      index,
      variables: Object.entries(vars || {}).map(([name, value]) => ({
        name,
        value: formatValue(value),
        raw: value,
      })),
    };
  });

  const allTransitions = Array.isArray(counterexample.action)
    ? counterexample.action.map((entry) => {
      const [fromState, action, toState] = entry;
      return {
        from: Array.isArray(fromState) ? fromState[0] : fromState,
        to: Array.isArray(toState) ? toState[0] : toState,
        name: action?.name ?? null,
        module: action?.location?.module ?? null,
        line: action?.location?.beginLine ?? null,
        col: action?.location?.beginColumn ?? null,
        parameters: action?.parameters ?? [],
        context: action?.context ?? {},
      };
    })
    : [];

  let states = allStates;
  let transitions = allTransitions;
  let summarized = false;
  let omittedStates = 0;
  if (maxStates > 0 && allStates.length > maxStates) {
    summarized = true;
    const head = Math.max(1, Math.floor(maxStates / 2));
    const tail = Math.max(1, maxStates - head);
    const keep = new Set([
      ...allStates.slice(0, head).map((s) => s.index),
      ...allStates.slice(-tail).map((s) => s.index),
    ]);
    states = allStates.filter((s) => keep.has(s.index));
    transitions = allTransitions.filter((t) => keep.has(t.from) && keep.has(t.to));
    omittedStates = allStates.length - states.length;
  }

  return {
    states,
    transitions,
    vars: data.vars ?? [],
    summarized,
    totalStates: allStates.length,
    omittedStates,
  };
}

function formatItfValue(value) {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return `<<${value.map(formatItfValue).join(', ')}>>`;
  if (typeof value === 'object') {
    if ('#bigint' in value) return String(value['#bigint']);
    if ('#set' in value && Array.isArray(value['#set'])) return `{${value['#set'].map(formatItfValue).join(', ')}}`;
    if ('#seq' in value && Array.isArray(value['#seq'])) return `<<${value['#seq'].map(formatItfValue).join(', ')}>>`;
    if ('#tup' in value && Array.isArray(value['#tup'])) return `<<${value['#tup'].map(formatItfValue).join(', ')}>>`;
    if ('#map' in value && Array.isArray(value['#map'])) {
      return `[${value['#map'].map(([k, v]) => `${formatItfValue(k)} |-> ${formatItfValue(v)}`).join(', ')}]`;
    }
    const entries = Object.entries(value).filter(([k]) => !k.startsWith('#'));
    if (entries.length === 0) return '<<>>';
    return `[${entries.map(([k, v]) => `${k} |-> ${formatItfValue(v)}`).join(', ')}]`;
  }
  return String(value);
}

/**
 * Convert an Apalache ITF JSON trace into the same shape as parseJsonTrace.
 */
export function parseItfTrace(text, { maxStates = 0 } = {}) {
  if (!text) return null;
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!data || !Array.isArray(data.states)) return null;
  const vars = Array.isArray(data.vars) ? data.vars.map(String) : [];
  const allStates = data.states.map((state, i) => {
    const index = Number.isInteger(state?.['#meta']?.index) ? state['#meta'].index + 1 : i + 1;
    return {
      index,
      variables: vars.map((name) => ({
        name,
        value: formatItfValue(state[name]),
        raw: state[name],
      })),
    };
  });

  let states = allStates;
  let summarized = false;
  let omittedStates = 0;
  if (maxStates > 0 && allStates.length > maxStates) {
    summarized = true;
    const head = Math.max(1, Math.floor(maxStates / 2));
    const tail = Math.max(1, maxStates - head);
    states = [...allStates.slice(0, head), ...allStates.slice(-tail)];
    omittedStates = allStates.length - states.length;
  }
  const transitions = [];
  for (let i = 1; i < states.length; i++) {
    if (summarized && states[i].index !== states[i - 1].index + 1) continue;
    transitions.push({
      from: states[i - 1].index,
      to: states[i].index,
      name: 'Next',
      module: null,
      line: null,
      col: null,
      parameters: [],
      context: {},
    });
  }
  return {
    states,
    transitions,
    vars,
    summarized,
    totalStates: allStates.length,
    omittedStates,
  };
}
