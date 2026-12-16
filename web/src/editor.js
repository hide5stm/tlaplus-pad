import { EditorView, keymap, lineNumbers, highlightActiveLineGutter, highlightSpecialChars,
  drawSelection, dropCursor, rectangularSelection, crosshairCursor, highlightActiveLine,
  hoverTooltip, Decoration, WidgetType } from '@codemirror/view';
import { EditorState, StateField, StateEffect } from '@codemirror/state';
import { defaultKeymap, history, historyKeymap, indentMore, indentLess, indentWithTab, toggleLineComment, isolateHistory } from '@codemirror/commands';
import { searchKeymap, highlightSelectionMatches, openSearchPanel } from '@codemirror/search';
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap } from '@codemirror/autocomplete';
import { bracketMatching, foldGutter, foldKeymap, indentOnInput, syntaxHighlighting, HighlightStyle } from '@codemirror/language';
import { lintGutter, lintKeymap, linter } from '@codemirror/lint';
import { tags } from '@lezer/highlight';
import { insideCommentOrString } from './language/tla.js';
import { formatTlaText } from './format.js';
import { tokenAt, symbolById } from './learning/symbols.js';
import {
  findOperatorChanges, asciiOperatorEndingAt,
} from '../../shared/tla-unicode.js';
import { emacs } from '@tlaplus-pad/emacs-codemirror';
import { autocompleteAdapter } from '@tlaplus-pad/emacs-codemirror/autocomplete';

const highlightStyle = HighlightStyle.define([
  { tag: tags.keyword, color: '#c792ea', fontWeight: '600' },
  { tag: tags.operator, color: '#89ddff' },
  { tag: tags.comment, color: '#5f7285', fontStyle: 'italic' },
  { tag: tags.string, color: '#ecc48d' },
  { tag: tags.number, color: '#f78c6c' },
  { tag: tags.variableName, color: '#d6deeb' },
  { tag: tags.typeName, color: '#ffcb6b' },
  { tag: tags.atom, color: '#ff9cac' },
  { tag: tags.bracket, color: '#9aa5b1' },
  { tag: tags.punctuation, color: '#7f8ea3' },
  { tag: tags.meta, color: '#82aaff' },
  { tag: tags.labelName, color: '#7fdbca' },
]);

const theme = EditorView.theme({
  '&': {
    color: '#d6deeb',
    backgroundColor: '#0e1219',
    height: '100%',
    fontSize: 'var(--fs-editor, 15px)',
  },
  '.cm-scroller': {
    fontFamily: "'JetBrains Mono', 'Fira Code', 'SFMono-Regular', Consolas, monospace",
    lineHeight: '1.7',
    overflow: 'auto',
  },
  '.cm-content': { padding: '12px 0', caretColor: '#7fdbca' },
  '.cm-gutters': {
    backgroundColor: '#0b0f16', color: '#46566a', border: 'none', paddingRight: '4px',
  },
  '.cm-activeLineGutter': { backgroundColor: '#141b26', color: '#8fa1b3' },
  '.cm-activeLine': { backgroundColor: '#111823' },
  '.cm-selectionBackground, ::selection': { backgroundColor: '#223247' },
  '&.cm-focused .cm-selectionBackground': { backgroundColor: '#2a3d55' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: '#7fdbca', borderLeftWidth: '2px' },
  '.cm-tooltip': {
    backgroundColor: '#1a222e', border: '1px solid #2d3a4d', color: '#d6deeb',
    borderRadius: '8px', boxShadow: '0 10px 30px rgba(0,0,0,.45)',
  },
  '.cm-tooltip-autocomplete > ul': { maxHeight: '260px', fontFamily: 'inherit' },
  '.cm-tooltip-autocomplete > ul > li': { padding: '3px 8px' },
  '.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: '#2b3d58', color: '#fff' },
  '.cm-completionDetail': { color: '#7f8ea3', fontStyle: 'normal', marginLeft: '12px', fontSize: '11.5px' },
  '.cm-completionIcon': { display: 'none' },
  '.cm-panels': { backgroundColor: '#111823', color: '#d6deeb' },
  '.cm-searchMatch': { backgroundColor: '#34502f', outline: '1px solid #4f7a44' },
  '.cm-lintRange-error': { backgroundImage: 'none', borderBottom: '2px wavy #ef5350' },
  '.cm-lintRange-warning': { backgroundImage: 'none', borderBottom: '2px wavy #ffb74d' },
  '.cm-tooltip-hover': { padding: '0', fontSize: '12.5px', maxWidth: '460px', border: 'none', background: 'transparent', boxShadow: 'none' },
  '.cm-unicode-symbol': { color: '#89ddff' },
}, { dark: true });

// ---------------------------------------------------------------------------
// Unicode display (visual only; document text stays untouched)
// ---------------------------------------------------------------------------

class UnicodeSymbolWidget extends WidgetType {
  constructor(text) {
    super();
    this.text = text;
  }
  eq(other) { return other.text === this.text; }
  toDOM() {
    const span = document.createElement('span');
    span.className = 'cm-unicode-symbol';
    span.textContent = this.text;
    return span;
  }
  ignoreEvent() { return false; }
}

// Avoid rescanning very large specifications on every edit in display mode.
// Typical learning specs are far below this limit; larger files keep ASCII
// display while still allowing explicit conversion commands.
const UNICODE_DISPLAY_SCAN_LIMIT = 300_000;

function buildUnicodeDecorations(doc) {
  const text = doc.toString();
  if (text.length > UNICODE_DISPLAY_SCAN_LIMIT) return Decoration.none;
  const changes = findOperatorChanges(text, 'ascii-to-unicode', { skipCommentsAndStrings: true });
  if (changes.length === 0) return Decoration.none;
  const ranges = [];
  for (const change of changes) {
    ranges.push(Decoration.replace({ widget: new UnicodeSymbolWidget(change.insert) }).range(change.from, change.to));
  }
  return Decoration.set(ranges, true);
}

const setUnicodeDisplayEffect = StateEffect.define();

const unicodeDisplayField = StateField.define({
  create() { return { enabled: false, deco: Decoration.none }; },
  update(value, tr) {
    let enabled = value.enabled;
    let changed = false;
    for (const effect of tr.effects) {
      if (effect.is(setUnicodeDisplayEffect)) {
        enabled = Boolean(effect.value);
        changed = true;
      }
    }
    if (!enabled) {
      if (!value.enabled && value.deco === Decoration.none) return value;
      return { enabled: false, deco: Decoration.none };
    }
    if (changed || tr.docChanged || value.deco === Decoration.none) {
      return { enabled: true, deco: buildUnicodeDecorations(tr.state.doc) };
    }
    return value;
  },
  provide: (field) => EditorView.decorations.from(field, (value) => value.deco),
});

export function setUnicodeDisplay(view, enabled) {
  if (!view || view.destroyed) return;
  const current = view.state.field(unicodeDisplayField, false);
  if (!current || current.enabled === Boolean(enabled)) return;
  view.dispatch({ effects: setUnicodeDisplayEffect.of(Boolean(enabled)) });
}

// ---------------------------------------------------------------------------
// Rich symbol hover
// ---------------------------------------------------------------------------

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function buildSymbolHover(entry, { onTryRepl = null } = {}) {
  const dom = el('div', 'cm-hover-card');
  const head = el('div', 'cm-hover-head');
  const glyph = el('span', 'cm-hover-glyph', entry.unicode || entry.ascii);
  head.appendChild(glyph);
  const titleWrap = el('div', 'cm-hover-title-wrap');
  const title = el('div', 'cm-hover-title', `${entry.name}${entry.nameEn ? ` (${entry.nameEn})` : ''}`);
  titleWrap.appendChild(title);
  const forms = [entry.ascii, entry.unicode].filter((x) => x && x.length > 0 && x !== entry.name);
  const formText = [...new Set([entry.ascii, entry.unicode].filter(Boolean))].join('  /  ');
  if (formText) titleWrap.appendChild(el('div', 'cm-hover-forms', formText));
  head.appendChild(titleWrap);
  dom.appendChild(head);

  if (entry.summary) dom.appendChild(el('div', 'cm-hover-summary', entry.summary));
  if (entry.detail && entry.detail !== entry.summary) dom.appendChild(el('div', 'cm-hover-detail', entry.detail));

  const analogies = [];
  if (entry.c) analogies.push(['C', entry.c]);
  if (entry.python) analogies.push(['Python', entry.python]);
  if (analogies.length > 0) {
    const wrap = el('div', 'cm-hover-analogies');
    for (const [lang, text] of analogies) {
      const row = el('div', 'cm-hover-analogy');
      row.appendChild(el('span', 'cm-hover-lang', lang));
      row.appendChild(el('span', 'cm-hover-analogy-text', text));
      wrap.appendChild(row);
    }
    wrap.appendChild(el('div', 'cm-hover-note', 'C / Python の対応は理解のための近似です。'));
    dom.appendChild(wrap);
  }

  if (entry.example) {
    const example = el('div', 'cm-hover-example');
    example.appendChild(el('span', 'cm-hover-label', '使用例'));
    example.appendChild(el('code', '', entry.example));
    dom.appendChild(example);
  }

  if (Array.isArray(entry.truthTable) && entry.truthTable.length > 0) {
    const table = document.createElement('table');
    table.className = 'cm-hover-truth';
    const [headRow, ...rows] = entry.truthTable;
    const thead = document.createElement('thead');
    const trh = document.createElement('tr');
    for (const cell of headRow) trh.appendChild(el('th', '', cell));
    thead.appendChild(trh);
    table.appendChild(thead);
    const tbody = document.createElement('tbody');
    for (const row of rows) {
      const tr = document.createElement('tr');
      for (const cell of row) tr.appendChild(el('td', '', cell));
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    dom.appendChild(table);
  }

  if (Array.isArray(entry.related) && entry.related.length > 0) {
    const related = el('div', 'cm-hover-related');
    related.appendChild(el('span', 'cm-hover-label', '関連'));
    for (const id of entry.related) {
      const rel = symbolById(id);
      if (!rel) continue;
      const chip = el('button', 'cm-hover-related-chip', `${rel.unicode || rel.ascii} ${rel.name}`);
      chip.type = 'button';
      chip.title = `${rel.ascii}${rel.unicode ? ` / ${rel.unicode}` : ''}`;
      related.appendChild(chip);
    }
    dom.appendChild(related);
  }

  if (entry.replExample && typeof onTryRepl === 'function') {
    const actions = el('div', 'cm-hover-actions');
    const button = el('button', 'cm-hover-repl-btn', 'REPLで試す');
    button.type = 'button';
    button.title = `${entry.replExample} を REPL に入力して開きます`;
    button.addEventListener('mousedown', (event) => event.preventDefault());
    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      onTryRepl(entry.replExample);
    });
    actions.appendChild(button);
    dom.appendChild(actions);
  }
  return dom;
}

function wordHover(view, pos) {
  // Keep operator/identifier explanations out of comments and strings. The
  // same lexical guard is used by Unicode auto-input.
  if (insideCommentOrString(view.state.doc.toString(), pos)) return null;
  const line = view.state.doc.lineAt(pos);
  const match = tokenAt(line.text, pos - line.from);
  if (!match) return null;
  const entry = match.entry;
  const onTryRepl = view.__tlaOnTryRepl || null;
  return {
    pos: line.from + match.start,
    end: line.from + match.end,
    above: true,
    create() {
      return { dom: buildSymbolHover(entry, { onTryRepl }) };
    },
  };
}

// ---------------------------------------------------------------------------
// ASCII <-> Unicode helpers for editor commands / typed auto-conversion
// ---------------------------------------------------------------------------

export function convertViewNotation(view, direction, { selectionOnly = false } = {}) {
  if (!view || view.state.readOnly) return { changed: false, count: 0, readOnly: true };
  const { from, to } = view.state.selection.main;
  const hasSelection = to > from;
  const rangeFrom = selectionOnly && hasSelection ? from : 0;
  const rangeTo = selectionOnly && hasSelection ? to : view.state.doc.length;
  const source = view.state.doc.toString();
  const changes = findOperatorChanges(source, direction, {
    from: rangeFrom, to: rangeTo, skipCommentsAndStrings: true,
  });
  if (changes.length === 0) return { changed: false, count: 0 };
  view.dispatch({
    changes: changes.map((c) => ({ from: c.from, to: c.to, insert: c.insert })),
    scrollIntoView: true,
    userEvent: 'input',
    annotations: isolateHistory.of('full'),
  });
  view.focus();
  return { changed: true, count: changes.length };
}

function makeAutoUnicodeInputHandler(getEnabled) {
  return EditorView.inputHandler.of((view, from, to, text) => {
    const enabled = typeof getEnabled === 'function' ? getEnabled() : getEnabled;
    if (!enabled || view.state.readOnly || view.compositionStarted) return false;
    if (from !== to || typeof text !== 'string' || text.length !== 1) return false;
    // Convert when an operator is followed by a delimiter / whitespace.
    if (!/^[\s,;:()[\]{}]$/.test(text)) return false;
    const doc = view.state.doc;
    if (insideCommentOrString(doc.toString(), from)) return false;
    const before = doc.sliceString(Math.max(0, from - 64), from);
    const match = asciiOperatorEndingAt(before, before.length);
    if (!match) return false;
    const start = from - match.ascii.length;
    if (start < 0) return false;
    view.dispatch({
      changes: { from: start, to, insert: match.unicode + text },
      userEvent: 'input.type',
      scrollIntoView: true,
      annotations: isolateHistory.of('full'),
    });
    return true;
  });
}

export function createEditor({
  parent, doc = '', language, readOnly = false, completion,
  linterSource, onChange, onCursor, onDefinition, onReferences, onRename, emacsEnabled,
  unicodeDisplay = false, unicodeAutoInput = false, onTryRepl = null,
}) {
  const extensions = [
    lineNumbers(),
    highlightActiveLineGutter(),
    highlightSpecialChars(),
    history(),
    drawSelection(),
    dropCursor(),
    rectangularSelection(),
    crosshairCursor(),
    EditorState.allowMultipleSelections.of(true),
    indentOnInput(),
    bracketMatching(),
    closeBrackets(),
    foldGutter(),
    highlightActiveLine(),
    highlightSelectionMatches(),
    syntaxHighlighting(highlightStyle),
    theme,
    unicodeDisplayField,
    EditorView.lineWrapping,
    emacs({ enabled: emacsEnabled ?? true, completion: autocompleteAdapter }),
    keymap.of([
      { key: 'Mod-/', run: toggleLineComment, preventDefault: true },
      ...foldKeymap,
      ...closeBracketsKeymap,
      ...completionKeymap,
      ...defaultKeymap,
      ...historyKeymap,
      ...searchKeymap,
      ...lintKeymap,
      indentWithTab,
    ]),
    hoverTooltip(wordHover, { hoverTime: 300 }),
    EditorView.updateListener.of((update) => {
      if (update.docChanged && onChange) onChange(update.state.doc.toString());
      if ((update.selectionSet || update.docChanged) && onCursor) {
        const head = update.state.selection.main.head;
        const line = update.state.doc.lineAt(head);
        onCursor({ line: line.number, col: head - line.from + 1 });
      }
    }),
  ];

  if (language) extensions.push(language);

  if (onDefinition) {
    extensions.push(EditorView.domEventHandlers({
      mousedown(event, view) {
        if (!(event.ctrlKey || event.metaKey) || event.button !== 0) return false;
        const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
        if (pos == null) return false;
        event.preventDefault();
        onDefinition(view, pos);
        return true;
      },
    }));
  }

  if (completion) {
    extensions.push(autocompletion({
      override: [completion],
      activateOnTyping: true,
      maxRenderedOptions: 80,
      icons: false,
      optionClass: () => 'cm-completion-row',
    }));
  }

  if (linterSource && !readOnly) {
    extensions.push(
      lintGutter(),
      linter(async (view) => linterSource(view), { delay: 650 }),
    );
  }

  if (!readOnly) extensions.push(makeAutoUnicodeInputHandler(unicodeAutoInput));

  if (readOnly) {
    extensions.push(EditorState.readOnly.of(true), EditorView.editable.of(false));
  }

  const view = new EditorView({
    state: EditorState.create({ doc, extensions }),
    parent,
  });
  view.__tlaOnTryRepl = onTryRepl;
  if (unicodeDisplay && !readOnly) setUnicodeDisplay(view, true);
  return view;
}

export function setDoc(view, text) {
  if (!view) return;
  if (view.state.doc.toString() === text) return;
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
}

export function goToOffset(view, offset) {
  if (!view) return;
  const pos = Math.max(0, Math.min(offset, view.state.doc.length));
  view.dispatch({ selection: { anchor: pos }, scrollIntoView: true });
  view.focus();
}

export function formatView(view, { selectionOnly = false } = {}) {
  if (!view) return false;
  const { from, to } = view.state.selection.main;
  const selected = selectionOnly && to > from;
  const source = selected ? view.state.sliceDoc(from, to) : view.state.doc.toString();
  const formatted = formatTlaText(source, { ensureFinalNewline: !selected });
  if (formatted === source) return true;
  view.dispatch({
    changes: selected ? { from, to, insert: formatted } : { from: 0, to: view.state.doc.length, insert: formatted },
    scrollIntoView: true,
  });
  view.focus();
  return true;
}

export function indentMoreView(view) {
  if (!view) return false;
  indentMore(view);
  view.focus();
  return true;
}

export function indentLessView(view) {
  if (!view) return false;
  indentLess(view);
  view.focus();
  return true;
}

export function toggleCommentView(view) {
  if (!view) return false;
  toggleLineComment(view);
  view.focus();
  return true;
}

export function openSearchView(view) {
  if (!view) return false;
  openSearchPanel(view);
  return true;
}
