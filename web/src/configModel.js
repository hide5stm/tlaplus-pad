const KEYWORDS = [
  'SPECIFICATION', 'SPEC', 'INIT', 'NEXT', 'INVARIANT', 'PROPERTY', 'CONSTANT', 'CONSTANTS',
  'SYMMETRY', 'VIEW', 'CONSTRAINT', 'ACTION_CONSTRAINT', 'ASSUME', 'CHECK_DEADLOCK',
  'POSTCONDITION', 'ALIAS',
];

const KEY_RE = new RegExp(`^(${KEYWORDS.join('|')})\\b\\s*(.*)$`);

export function parseConfig(text = '') {
  const model = {
    specification: '',
    init: '',
    next: '',
    constants: [],
    invariants: [],
    properties: [],
    symmetry: '',
    view: '',
    constraint: '',
    actionConstraint: '',
    assumes: [],
    checkDeadlock: null,
    postcondition: '',
    alias: '',
    unparsed: [],
  };

  let section = null;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('\\*') || line.startsWith('(*') || line.startsWith('*)')) continue;

    const m = KEY_RE.exec(line);
    if (m) {
      const key = m[1];
      const rest = (m[2] || '').trim();
      if (key === 'CONSTANT' || key === 'CONSTANTS') {
        section = 'constants';
        continue;
      }
      section = null;
      switch (key) {
        case 'SPECIFICATION':
        case 'SPEC': model.specification = rest; break;
        case 'INIT': model.init = rest; break;
        case 'NEXT': model.next = rest; break;
        case 'INVARIANT': if (rest) model.invariants.push(rest); break;
        case 'PROPERTY': if (rest) model.properties.push(rest); break;
        case 'SYMMETRY': model.symmetry = rest; break;
        case 'VIEW': model.view = rest; break;
        case 'CONSTRAINT': model.constraint = rest; break;
        case 'ACTION_CONSTRAINT': model.actionConstraint = rest; break;
        case 'ASSUME': if (rest) model.assumes.push(rest); break;
        case 'CHECK_DEADLOCK':
          if (/^false$/i.test(rest)) model.checkDeadlock = false;
          else if (/^true$/i.test(rest)) model.checkDeadlock = true;
          else model.unparsed.push(rawLine);
          break;
        case 'POSTCONDITION': model.postcondition = rest; break;
        case 'ALIAS': model.alias = rest; break;
        default: model.unparsed.push(rawLine);
      }
      continue;
    }

    if (section === 'constants') {
      const eq = line.indexOf('=');
      if (eq > 0) {
        model.constants.push({ name: line.slice(0, eq).trim(), value: line.slice(eq + 1).trim() });
      } else {
        model.unparsed.push(rawLine);
      }
      continue;
    }
    model.unparsed.push(rawLine);
  }
  return model;
}

export function serializeConfig(model) {
  const lines = [];
  if (model.specification?.trim()) {
    lines.push(`SPECIFICATION ${model.specification.trim()}`);
  } else {
    if (model.init?.trim()) lines.push(`INIT ${model.init.trim()}`);
    if (model.next?.trim()) lines.push(`NEXT ${model.next.trim()}`);
  }

  const constants = (model.constants || []).filter((c) => c.name?.trim());
  if (constants.length > 0) {
    lines.push('');
    lines.push('CONSTANT');
    for (const c of constants) lines.push(`    ${c.name.trim()} = ${c.value ?? ''}`.trimEnd());
  }

  if (model.invariants?.length) {
    lines.push('');
    for (const inv of model.invariants) if (inv.trim()) lines.push(`INVARIANT ${inv.trim()}`);
  }
  if (model.properties?.length) {
    lines.push('');
    for (const p of model.properties) if (p.trim()) lines.push(`PROPERTY ${p.trim()}`);
  }
  if (model.assumes?.length) {
    lines.push('');
    for (const a of model.assumes) if (a.trim()) lines.push(`ASSUME ${a.trim()}`);
  }
  if (model.symmetry?.trim()) { lines.push(''); lines.push(`SYMMETRY ${model.symmetry.trim()}`); }
  if (model.view?.trim()) lines.push(`VIEW ${model.view.trim()}`);
  if (model.constraint?.trim()) lines.push(`CONSTRAINT ${model.constraint.trim()}`);
  if (model.actionConstraint?.trim()) lines.push(`ACTION_CONSTRAINT ${model.actionConstraint.trim()}`);
  if (model.checkDeadlock === false) lines.push('CHECK_DEADLOCK FALSE');
  if (model.postcondition?.trim()) lines.push(`POSTCONDITION ${model.postcondition.trim()}`);
  if (model.alias?.trim()) lines.push(`ALIAS ${model.alias.trim()}`);

  return `${lines.join('\n').trim()}\n`;
}

export function validateConfig(model) {
  const warnings = [];
  if (!model.specification?.trim() && !model.init?.trim()) {
    warnings.push('SPECIFICATION または INIT を指定してください');
  }
  if (!model.specification?.trim() && !model.next?.trim()) {
    warnings.push('NEXT を指定してください');
  }
  const seen = new Set();
  for (const c of model.constants) {
    if (!c.name?.trim()) continue;
    if (seen.has(c.name)) warnings.push(`定数 ${c.name} が重複しています`);
    seen.add(c.name);
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(c.name)) warnings.push(`定数名が不正です: ${c.name}`);
  }
  if (model.unparsed.length > 0) {
    warnings.push(`解釈できない行が ${model.unparsed.length} 行あります（テキスト編集を使用してください）`);
  }
  return warnings;
}
