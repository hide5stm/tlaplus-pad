import { StreamLanguage } from '@codemirror/language';

const KEYWORDS = new Set([
  'SPECIFICATION', 'INIT', 'NEXT', 'INVARIANT', 'PROPERTY', 'CONSTANT', 'CONSTANTS',
  'SYMMETRY', 'VIEW', 'CONSTRAINT', 'ACTION_CONSTRAINT', 'ASSUME', 'CHECK_DEADLOCK',
  'POSTCONDITION', 'ALIAS', 'SPEC', 'TRUE', 'FALSE',
]);

export const cfgLanguage = StreamLanguage.define({
  name: 'tlc-config',
  startState: () => ({ commentDepth: 0 }),
  token(stream, state) {
    if (state.commentDepth > 0) {
      while (!stream.eol()) {
        if (stream.match('(*')) state.commentDepth++;
        else if (stream.match('*)')) {
          state.commentDepth--;
          if (state.commentDepth === 0) break;
        } else stream.next();
      }
      return 'comment';
    }
    if (stream.match('(*')) {
      state.commentDepth = 1;
      return 'comment';
    }
    if (stream.match('\\*')) {
      stream.skipToEnd();
      return 'comment';
    }
    if (stream.eatSpace()) return null;
    if (stream.match(/^"(?:[^"\\]|\\.)*"?/)) return 'string';
    if (stream.match(/^-?\d+/)) return 'number';
    if (stream.match(/^[A-Za-z_][A-Za-z0-9_]*/)) {
      return KEYWORDS.has(stream.current()) ? 'keyword' : 'variableName';
    }
    if (stream.match(/^[{}[\],]/)) return 'bracket';
    stream.next();
    return null;
  },
  languageData: {
    commentTokens: { line: '\\*', block: { open: '(*', close: '*)' } },
  },
});
