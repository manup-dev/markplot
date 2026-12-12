// Raw CSV cells to typed columns and rows. Types are decided per column, never per cell.

const CURRENCY = '$€£₹¥';
const SUFFIX = { k: 1e3, K: 1e3, M: 1e6, B: 1e9 };
const isDigit = (c) => c >= '0' && c <= '9';

export function parseNumber(text) {
  let s = String(text).trim();
  if (!s) return null;
  let sign = 1;
  if (s.startsWith('(') && s.endsWith(')')) { sign = -1; s = s.slice(1, -1).trim(); }
  if (s.startsWith('-')) { sign = -sign; s = s.slice(1); } else if (s.startsWith('+')) s = s.slice(1);
  if (s && CURRENCY.includes(s[0])) s = s.slice(1).trim();
  let mult = 1;
  if (s.endsWith('%')) s = s.slice(0, -1).trim();
  else if (s && SUFFIX[s[s.length - 1]] && s.length > 1) { mult = SUFFIX[s[s.length - 1]]; s = s.slice(0, -1); }
  if (!s || s.length > 30) return null;
  // digits with optional well-formed thousands commas, optional fraction
  let i = 0;
  let intPart = '';
  let groups = 0;
  while (i < s.length && isDigit(s[i])) intPart += s[i++];
  if (!intPart) return null;
  while (s[i] === ',') {
    if (intPart.length > 3 && groups === 0) return null;
    const g = s.slice(i + 1, i + 4);
    if (g.length !== 3 || ![...g].every(isDigit)) return null;
    intPart += g; i += 4; groups++;
  }
  if (groups === 0 && intPart.length > 1 && intPart[0] === '0') return null; // "08904" is a code, not a number
  let frac = '';
  if (s[i] === '.') {
    i++;
    while (i < s.length && isDigit(s[i])) frac += s[i++];
    if (!frac) return null;
  }
  if (i !== s.length) return null;
  const v = Number(frac ? `${intPart}.${frac}` : intPart) * mult * sign;
  return Number.isFinite(v) ? v : null;
}

// "$1,200" → "$", "45%" → "%", "(€30)" → "€", anything else → "".
function unitOf(text) {
  let s = String(text).trim();
  if (s.startsWith('(') && s.endsWith(')')) s = s.slice(1, -1).trim();
  if (s.startsWith('-') || s.startsWith('+')) s = s.slice(1);
  if (s && CURRENCY.includes(s[0])) return s[0];
  return s.endsWith('%') ? '%' : '';
}

const asUnit = (u) => (u === '%' ? { pre: '', suf: '%' } : u ? { pre: u, suf: '' } : null);

// ISO only: yyyy, yyyy-mm, yyyy-mm-dd. Returns UTC milliseconds.
export function parseDate(text) {
  const s = String(text).trim();
  const n = s.length;
  if (n !== 4 && n !== 7 && n !== 10) return null;
  for (let i = 0; i < n; i++) {
    const dash = i === 4 || i === 7;
    if (dash ? s[i] !== '-' : !isDigit(s[i])) return null;
  }
  const y = Number(s.slice(0, 4));
  const m = n >= 7 ? Number(s.slice(5, 7)) : 1;
  const d = n === 10 ? Number(s.slice(8, 10)) : 1;
  if (y < 1000 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const ms = Date.UTC(y, m - 1, d);
  return new Date(ms).getUTCDate() === d ? ms : null;
}

export function dateGrain(text) {
  const n = String(text).trim().length;
  return n === 4 ? 'year' : n === 7 ? 'month' : 'day';
}

export function typeData(raw) {
  const header = raw && raw.header ? raw.header : [];
  const rawRows = raw && raw.rows ? raw.rows : [];
  const columns = header.map((name, c) => {
    let filled = 0;
    let allNum = true;
    let allDate = true;
    let allYear = true;
    let grain = 'year';
    let unit; // the currency sign or % that every filled cell carries, else none
    for (const r of rawRows) {
      const cell = r[c];
      if (cell === '' || cell == null) continue;
      filled++;
      const u = unitOf(cell);
      unit = unit === undefined || unit === u ? u : '';
      if (allNum && parseNumber(cell) === null) allNum = false;
      if (allDate) {
        if (parseDate(cell) === null) allDate = false;
        else {
          const g = dateGrain(cell);
          if (g !== 'year') allYear = false;
          if (g === 'day' || (g === 'month' && grain === 'year')) grain = g;
          const y = Number(String(cell).trim().slice(0, 4));
          if (y < 1900 || y > 2100) allYear = false;
        }
      }
    }
    let type = 'category';
    if (filled && allDate && (!allNum || allYear)) type = 'date';
    else if (filled && allNum) type = 'number';
    const out = { name, type, grain: type === 'date' ? grain : null, yearLike: type === 'date' && allNum };
    if (type === 'number' && unit) out.unit = asUnit(unit);
    // A column of mixed measures (a table of metrics) keeps each cell's own unit, for charts that show one number at a time.
    else if (type === 'number' && unit === '') out.cellUnits = rawRows.map((r) => asUnit(unitOf(r[c] == null ? '' : r[c])));
    return out;
  });
  const rows = rawRows.map((r) => {
    const o = {};
    columns.forEach((col, c) => {
      const cell = r[c];
      if (cell === '' || cell == null) o[col.name] = null;
      else if (col.type === 'number') o[col.name] = parseNumber(cell);
      else if (col.type === 'date') o[col.name] = parseDate(cell);
      else o[col.name] = cell;
    });
    return o;
  });
  return { columns, rows };
}
