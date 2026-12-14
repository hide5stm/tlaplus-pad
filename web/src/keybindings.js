export const DEFAULT_KEYBINDINGS = {
  palette: 'Ctrl-Shift-P',
  format: 'Shift-Alt-F',
  definition: 'F12',
  references: 'Shift-F12',
  rename: 'F2',
  search: 'Ctrl-Shift-F',
};

export const KEYBINDING_COMMANDS = [
  {
    id: 'palette',
    label: 'コマンドパレット',
    options: ['Ctrl-Shift-P', 'F1', 'Alt-x'],
  },
  {
    id: 'format',
    label: 'ドキュメント整形',
    options: ['Shift-Alt-F', 'Alt-Shift-I', 'F4'],
  },
  {
    id: 'definition',
    label: '定義へ移動',
    options: ['F12', 'Ctrl-Alt-D'],
  },
  {
    id: 'references',
    label: '参照検索',
    options: ['Shift-F12', 'Ctrl-Alt-R'],
  },
  {
    id: 'rename',
    label: 'シンボル名変更',
    options: ['F2', 'Ctrl-Alt-N'],
  },
  {
    id: 'search',
    label: 'エディタ内検索',
    options: ['Ctrl-Shift-F', 'Alt-s'],
  },
];

export function normalizeKeybindings(raw = {}) {
  const out = { ...DEFAULT_KEYBINDINGS };
  for (const command of KEYBINDING_COMMANDS) {
    const value = raw?.[command.id];
    if (command.options.includes(value)) out[command.id] = value;
  }
  return out;
}

export function formatKeySpec(spec) {
  return String(spec || '').split('-').join(' + ');
}

function keyName(event) {
  if (event.code === 'Space') return 'Space';
  if (event.code === 'Escape') return 'Esc';
  if (event.key === 'Esc') return 'Esc';
  if (event.key?.length === 1) return event.key.toLowerCase();
  return event.key;
}

export function matchesKey(event, spec) {
  if (!event || !spec) return false;
  const parts = String(spec).split('-');
  const key = parts.pop();
  const needCtrl = parts.includes('Ctrl') || parts.includes('Mod');
  const needAlt = parts.includes('Alt');
  const needShift = parts.includes('Shift');
  const hasMod = Boolean(event.ctrlKey || event.metaKey);
  if (needCtrl !== hasMod) return false;
  if (needAlt !== Boolean(event.altKey)) return false;
  if (needShift !== Boolean(event.shiftKey)) return false;
  const pressed = keyName(event);
  const wanted = key.length === 1 ? key.toLowerCase() : key;
  return pressed === wanted;
}
