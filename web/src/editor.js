import { EditorView, keymap, lineNumbers, highlightActiveLineGutter, highlightSpecialChars,
  drawSelection, dropCursor, rectangularSelection, crosshairCursor, highlightActiveLine,
  hoverTooltip } from '@codemirror/view';
import { EditorState } from '@codemirror/state';
import { defaultKeymap, history, historyKeymap, indentMore, indentLess, indentWithTab, toggleLineComment } from '@codemirror/commands';
import { searchKeymap, highlightSelectionMatches, openSearchPanel } from '@codemirror/search';
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap } from '@codemirror/autocomplete';
import { bracketMatching, foldGutter, foldKeymap, indentOnInput, syntaxHighlighting, HighlightStyle } from '@codemirror/language';
import { lintGutter, lintKeymap, linter } from '@codemirror/lint';
import { tags } from '@lezer/highlight';
import { hoverForWord } from './language/tla.js';
import { formatTlaText } from './format.js';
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
  '.cm-tooltip-hover': { padding: '6px 10px', fontSize: '12.5px', maxWidth: '420px' },
}, { dark: true });

function wordHover(view, pos) {
  const line = view.state.doc.lineAt(pos);
  const text = line.text;
  let start = pos - line.from;
  let end = start;
  const isWordChar = (c) => /[A-Za-z0-9_\\]/.test(c || '');
  if (!isWordChar(text[start]) && !isWordChar(text[start - 1])) return null;
  while (start > 0 && isWordChar(text[start - 1])) start--;
  while (end < text.length && isWordChar(text[end])) end++;
  const word = text.slice(start, end);
  const doc = hoverForWord(word);
  if (!doc) return null;
  return {
    pos: line.from + start,
    end: line.from + end,
    above: true,
    create() {
      const dom = document.createElement('div');
      dom.textContent = doc;
      return { dom };
    },
  };
}

export function createEditor({
  parent, doc = '', language, readOnly = false, completion,
  linterSource, onChange, onCursor, onDefinition, onReferences, onRename, emacsEnabled,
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
    hoverTooltip(wordHover, { hoverTime: 350 }),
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

  if (readOnly) {
    extensions.push(EditorState.readOnly.of(true), EditorView.editable.of(false));
  }

  return new EditorView({
    state: EditorState.create({ doc, extensions }),
    parent,
  });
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
