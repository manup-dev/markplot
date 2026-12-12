// Scales, ticks and number/date text. Pure arithmetic: no locale, no clock.

const EPS = 1e-9;

function niceStep(raw) {
  if (!(raw > 0) || !Number.isFinite(raw)) return 1;
  const pow = Math.pow(10, Math.floor(Math.log10(raw) + EPS));
  const f = raw / pow;
  const m = f <= 1 + EPS ? 1 : f <= 2 + EPS ? 2 : f <= 5 + EPS ? 5 : 10;
  return m * pow;
}

function decimalsOf(step) {
  if (!(step > 0) || step >= 1) return 0;
  return Math.min(10, Math.ceil(-Math.log10(step) - EPS));
}

// Round numbers that cover [min, max]. Always at least two values.
export function niceTicks(min, max, count = 5) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
  if (min > max) [min, max] = [max, min];
  if (min === max) {
    if (min === 0) return [0, 1];
    if (min > 0) min = 0; else max = 0;
  }
  const step = niceStep((max - min) / Math.max(1, count));
  const dec = decimalsOf(step);
  const lo = Math.floor(min / step + EPS) * step;
  const out = [];
  for (let i = 0; i < 200; i++) {
    const v = Number((lo + i * step).toFixed(dec));
    out.push(v);
    if (v >= max - step * EPS) break;
  }
  return out.length >= 2 ? out : [out[0], out[0] + step];
}

export function linearScale(domain, range) {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  const span = d1 - d0;
  if (!(span !== 0) || !Number.isFinite(span)) return () => (r0 + r1) / 2;
  return (v) => r0 + ((v - d0) / span) * (r1 - r0);
}

// Equal slots for categories. pos(key) is the slot's start; step is the slot size.
export function bandScale(keys, range, pad = 0.2) {
  const [r0, r1] = range;
  const n = Math.max(1, keys.length);
  const step = (r1 - r0) / n;
  const width = step * (1 - pad);
  const index = new Map(keys.map((k, i) => [k, i]));
  return {
    step, width,
    pos: (key) => r0 + (index.has(key) ? index.get(key) : 0) * step + (step - width) / 2,
    center: (key) => r0 + (index.has(key) ? index.get(key) : 0) * step + step / 2,
  };
}

const DAY = 86400000;
const STEPS = [
  ['day', 1], ['day', 2], ['day', 7], ['day', 14],
  ['month', 1], ['month', 3], ['month', 6],
  ['year', 1], ['year', 2], ['year', 5], ['year', 10], ['year', 25], ['year', 50], ['year', 100],
];

function ticksFor(unit, step, min, max) {
  const out = [];
  const d = new Date(min);
  if (unit === 'day') {
    let t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    if (t < min) t += DAY;
    for (; t <= max && out.length < 400; t += step * DAY) out.push(t);
  } else if (unit === 'month') {
    let y = d.getUTCFullYear();
    let m = Math.ceil(d.getUTCMonth() / step) * step;
    for (let i = 0; i < 400; i++) {
      const t = Date.UTC(y, m, 1);
      if (t > max) break;
      if (t >= min) out.push(t);
      m += step;
      if (m >= 12) { y += Math.floor(m / 12); m %= 12; }
    }
  } else {
    let y = Math.ceil(d.getUTCFullYear() / step) * step;
    for (let i = 0; i < 400; i++, y += step) {
      const t = Date.UTC(y, 0, 1);
      if (t > max) break;
      if (t >= min) out.push(t);
    }
  }
  return out;
}

// Calendar boundaries in UTC, coarsest step that still gives no more than `count` + 2 ticks.
export function timeTicks(min, max, count = 6, grain = 'day') {
  if (!Number.isFinite(min) || !Number.isFinite(max) || max < min) return { values: [], unit: 'day' };
  const floor = grain === 'year' ? 7 : grain === 'month' ? 4 : 0;
  for (let i = floor; i < STEPS.length; i++) {
    const [unit, step] = STEPS[i];
    const approx = (max - min) / ((unit === 'day' ? 1 : unit === 'month' ? 30.4 : 365.25) * DAY * step);
    if (approx > count + 2) continue;
    const values = ticksFor(unit, step, min, max);
    if (values.length <= count + 2) return { values, unit };
  }
  return { values: [min, max], unit: 'year' };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatDate(ms, unit, withYear = false) {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  if (unit === 'year') return String(y);
  const m = MONTHS[d.getUTCMonth()];
  if (unit === 'month') return withYear ? `${m} ${y}` : m;
  return withYear ? `${m} ${d.getUTCDate()}, ${y}` : `${m} ${d.getUTCDate()}`;
}

function trimZeros(s) {
  if (!s.includes('.')) return s;
  let e = s.length;
  while (s[e - 1] === '0') e--;
  if (s[e - 1] === '.') e--;
  return s.slice(0, e);
}

function withCommas(intText) {
  let out = '';
  for (let i = 0; i < intText.length; i++) {
    if (i && (intText.length - i) % 3 === 0) out += ',';
    out += intText[i];
  }
  return out;
}

// A number's text with its unit: "$1,200", "45%", and the minus sign before the currency: "-$30".
export function withUnit(text, pre = '', suf = '') {
  if (!pre && !suf) return text;
  return (text.startsWith('-') ? `-${pre}${text.slice(1)}` : text.startsWith('+') ? `+${pre}${text.slice(1)}` : `${pre}${text}`) + suf;
}

// One style per axis: in full under 10,000, compact (K, M, B) on an axis that reaches it.
export function formatNumber(v, maxAbs = Math.abs(v), step = 0) {
  if (!Number.isFinite(v)) return '';
  const sign = v < 0 ? '-' : '';
  const a = Math.abs(v);
  if (maxAbs >= 10000) {
    const [div, suf] = maxAbs >= 1e9 ? [1e9, 'B'] : maxAbs >= 1e6 ? [1e6, 'M'] : [1e3, 'K'];
    if (a === 0) return '0';
    return sign + trimZeros((a / div).toFixed(2)) + suf;
  }
  const dec = step ? decimalsOf(step) : a >= 100 || Number.isInteger(a) ? 0 : a >= 1 ? 1 : 2;
  const fixed = step ? a.toFixed(dec) : trimZeros(a.toFixed(dec));
  const dot = fixed.indexOf('.');
  const int = dot < 0 ? fixed : fixed.slice(0, dot);
  return sign + withCommas(int) + (dot < 0 ? '' : fixed.slice(dot));
}
