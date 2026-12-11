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

export function parseJsonTrace(text) {
  if (!text) return null;
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  const counterexample = data?.counterexample;
  if (!counterexample || !Array.isArray(counterexample.state)) return null;

  const states = counterexample.state.map((entry) => {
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

  const transitions = Array.isArray(counterexample.action)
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

  return { states, transitions, vars: data.vars ?? [] };
}
