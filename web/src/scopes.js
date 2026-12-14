// Pure lexical-scope helpers. Scope ranges are produced by symbols.js from the
// tree-sitter AST; these functions only query them.

export function scopesContaining(scopes, pos) {
  return (scopes || [])
    .filter((s) => s.from <= pos && pos <= s.to)
    .sort((a, b) => (a.to - a.from) - (b.to - b.from));
}

export function resolveBinding(scopes, pos, name) {
  for (const scope of scopesContaining(scopes, pos)) {
    const binding = (scope.bindings || []).find((b) => b.name === name);
    if (binding) return binding;
  }
  return null;
}

export function visibleBindings(scopes, pos) {
  const map = new Map();
  const containing = scopesContaining(scopes, pos).reverse();
  for (const scope of containing) {
    for (const binding of scope.bindings || []) {
      map.set(binding.name, binding);
    }
  }
  return [...map.values()];
}
