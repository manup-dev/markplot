// One line of text to tokens. A character walk: no regex runs over author text.
// Tokens: word, label ("…"), kv (key=value), id (#x), at (@x). Columns are 1-based.

function readQuoted(s, i) {
  // s[i] is the opening quote. Returns [value, indexAfterClosingQuote] or null.
  let out = '';
  i++;
  while (i < s.length) {
    const c = s[i];
    if (c === '\\' && (s[i + 1] === '"' || s[i + 1] === '\\')) { out += s[i + 1]; i += 2; continue; }
    if (c === '"') return [out, i + 1];
    out += c; i++;
  }
  return null;
}

const isSpace = (c) => c === ' ' || c === '\t';

export function lexLine(text) {
  let i = 0;
  while (i < text.length && text[i] === ' ') i++;
  const indent = i;
  if (text[i] === '\t') return { indent, tokens: [], error: 'tab' };
  const tokens = [];
  while (i < text.length) {
    if (isSpace(text[i])) { i++; continue; }
    if (text[i] === '/' && text[i + 1] === '/') break;
    const col = i + 1;
    const c = text[i];
    if (c === '"') {
      const r = readQuoted(text, i);
      if (!r) return { indent, tokens, error: 'quote', col };
      tokens.push({ t: 'label', v: r[0], col }); i = r[1];
      continue;
    }
    if (c === '#' || c === '@') {
      let j = i + 1;
      while (j < text.length && !isSpace(text[j])) j++;
      tokens.push({ t: c === '#' ? 'id' : 'at', v: text.slice(i + 1, j), col }); i = j;
      continue;
    }
    let j = i;
    while (j < text.length && !isSpace(text[j]) && text[j] !== '=') j++;
    if (text[j] === '=' && j > i) {
      const k = text.slice(i, j);
      if (text[j + 1] === '"') {
        const r = readQuoted(text, j + 1);
        if (!r) return { indent, tokens, error: 'quote', col };
        tokens.push({ t: 'kv', k, v: r[0], quoted: true, col }); i = r[1];
      } else {
        // A function call may hold spaces: growth(sales, 7) is one value, up to its closing bracket.
        let e = j + 1;
        let open = 0;
        while (e < text.length && (open > 0 || !isSpace(text[e]))) {
          if (text[e] === '(') open++; else if (text[e] === ')') open--;
          e++;
        }
        if (open > 0) { e = j + 1; while (e < text.length && !isSpace(text[e])) e++; }
        tokens.push({ t: 'kv', k, v: text.slice(j + 1, e), quoted: false, col }); i = e;
      }
      continue;
    }
    while (j < text.length && !isSpace(text[j])) j++;
    tokens.push({ t: 'word', v: text.slice(i, j), col }); i = j;
  }
  return { indent, tokens };
}
