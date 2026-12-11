// Shared by the planners: find a chart's data, name its columns, turn cells into keys.
import { typeData } from './data.js';
import { formatNumber } from './scale.js';

const typedCache = new WeakMap();
export function typed(raw) {
  let t = typedCache.get(raw);
  if (!t) { t = typeData(raw); typedCache.set(raw, t); }
  return t;
}

function distance(a, b) {
  if (a.length > 40 || b.length > 40) return 99;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

export function nearest(name, names) {
  let best = null;
  let bd = 99;
  for (const n of names) {
    const d = distance(String(name).toLowerCase(), n.toLowerCase());
    if (d < bd) { bd = d; best = n; }
  }
  return best !== null && bd <= Math.max(2, Math.floor(String(name).length / 2)) ? best : null;
}

export function isoKey(ms, grain) {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  return grain === 'year' ? `${y}` : grain === 'month' ? `${y}-${m}` : `${y}-${m}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

// A cell as the text that names a category, a series or a facet.
export function keyOf(column, v) {
  if (v === null || v === undefined) return null;
  return column && column.type === 'date' ? isoKey(v, column.grain) : String(v);
}

// A cell as text a reader sees in a label.
export function cellText(column, v) {
  if (column.type === 'date') return isoKey(v, column.grain);
  return column.type === 'number' ? formatNumber(v) : String(v);
}

// The dataset a chart draws from: its own rows, the one it names, or the only one in the fence.
export function resolveData(chart, datasets) {
  const sets = datasets || {};
  const names = Object.keys(sets);
  let raw = chart.inline;
  if (!raw && chart.data) {
    raw = Object.hasOwn(sets, chart.data) ? sets[chart.data] : null;
    if (!raw) {
      const near = nearest(chart.data, names);
      return { error: `No dataset named "${chart.data}".${near ? ` Did you mean "${near}"?` : ''}`, line: chart.line };
    }
  }
  if (!raw && names.length === 1) raw = sets[names[0]];
  if (!raw || !raw.header) return { error: 'This chart has no data. Add a data block with a header row and rows under it.', line: chart.line };
  const { columns, rows } = typed(raw);
  return { raw, columns, rows };
}
