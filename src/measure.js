// Text width without fonts, so layout is the same in Node and in a browser.
// Widths are in em, by character class, tuned for a system sans face.
const NARROW = "iIl.,:;|!'`jt()[]{} ";
const WIDE = 'mwMW@%';

function em(ch) {
  const code = ch.codePointAt(0);
  if (code >= 0x2e80) return 1;                       // CJK and other wide scripts
  if (ch >= '0' && ch <= '9') return 0.56;
  if (NARROW.includes(ch)) return 0.3;
  if (WIDE.includes(ch)) return 0.88;
  if (ch >= 'A' && ch <= 'Z') return 0.66;
  return 0.54;
}

export function textWidth(str, px = 12, bold = false) {
  let w = 0;
  for (const ch of String(str)) w += em(ch);
  return w * px * (bold ? 1.06 : 1);
}

// Shorten with an ellipsis so the text is no wider than maxWidth.
export function fitText(str, px, maxWidth, bold = false) {
  const s = String(str);
  if (textWidth(s, px, bold) <= maxWidth) return s;
  const chars = [...s];
  while (chars.length > 1 && textWidth(chars.join('') + '…', px, bold) > maxWidth) chars.pop();
  return chars.join('').trimEnd() + '…';
}
