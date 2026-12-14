// Conservative TLA+ whitespace formatter. It intentionally does not rewrite
// operators or re-indent entire proofs; those are available as explicit
// indent commands in the command palette.

export function formatTlaText(text, { ensureFinalNewline = false } = {}) {
  if (typeof text !== 'string' || text === '') return text;
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const hadFinalNewline = /\r?\n$/.test(text);
  const cuddled = text.replace(/\r\n/g, '\n').split('\n');
  const lines = [];
  let blankRun = 0;
  for (const raw of cuddled) {
    let line = raw.replace(/[ \t]+$/, '');
    line = line.replace(/^\t+/, (tabs) => '  '.repeat(tabs.length));
    if (line === '') {
      blankRun++;
      if (blankRun > 1) continue;
      lines.push('');
      continue;
    }
    blankRun = 0;
    lines.push(line);
  }
  while (lines.length > 1 && lines[lines.length - 1] === '' && lines[lines.length - 2] === '') {
    lines.pop();
  }
  let result = lines.join(eol);
  if (ensureFinalNewline || hadFinalNewline) {
    result = result.replace(/(\r?\n)+$/, '');
    result += eol;
  }
  return result;
}
