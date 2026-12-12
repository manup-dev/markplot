// What a reader's pointer means on a drawn chart: which marks it is over, which stretch of x a drag covers,
// and what the next zoom or pan is. Pure: it reads the anchor map render() returns (entries, frames, legend)
// and never touches a page. runtime.js is the part that listens to the pointer and redraws.
import { formatNumber, withUnit } from './scale.js';
import { isoKey } from './fields.js';
import { parseDate } from './data.js';

const inside = (box, x, y, t = 0) => x >= box[0] - t && x <= box[0] + box[2] + t && y >= box[1] - t && y <= box[1] + box[3] + t;
const chartOf = (address) => { const s = String(address); const i = s.search(/[/?]/); return i < 0 ? s : s.slice(0, i); };
const mid = (e, flip) => (flip ? e.box[1] + e.box[3] / 2 : e.box[0] + e.box[2] / 2);
const marksIn = (map, frame) => (map.entries || []).filter((e) => e.kind === 'datum' && !e.hidden && e.box && chartOf(e.address) === frame.chart && inside(frame.box, e.pin[0], e.pin[1], 12));

/** The frame (a plot with axes) under a point, or null. */
export const frameAt = (map, x, y) => ((map && map.frames) || []).find((f) => inside(f.box, x, y, 4)) || null;

/** The legend entry under a point, or null. */
export const legendAt = (map, x, y) => ((map && map.legend) || []).find((l) => inside(l.box, x, y)) || null;

/** A value on a frame's x axis as a reader would say it. */
export function xText(frame, v) {
  if (!frame || frame.x.kind === 'band') return String(v);
  return frame.x.kind === 'time' ? isoKey(v, frame.x.grain || 'day') : formatNumber(v);
}

// What to call a mark inside a group that shares an x: its series, else its layer.
function rowOf(e, by) {
  const parent = by.get(e.parent);
  return { address: e.address, paint: parent && parent.kind === 'series' ? [e.address, parent.address] : [e.address, e.parent], name: parent ? parent.label.replace(/ \((bar|line|area|point|rule|box|cell)\)(?=,|$)/, '') : '', text: e.text || '', value: e.value, pin: e.pin, box: e.box };
}

/**
 * What is under a point, in the picture's own units.
 * Returns null, or { title, rows: [{ name, text, pin, box, address }], frame, guide, slot } where guide is a line
 * across the plot at that x (for lines and areas) and slot is the box of that x (for bars).
 */
export function hoverAt(map, x, y) {
  if (!map || !Array.isArray(map.entries)) return null;
  const by = new Map(map.entries.map((e) => [e.address, e]));
  const frame = frameAt(map, x, y);
  if (frame) {
    const marks = marksIn(map, frame);
    if (marks.length && frame.hover === 'x') {
      const p = frame.flip ? y : x;
      let best = marks[0];
      for (const e of marks) if (Math.abs(mid(e, frame.flip) - p) < Math.abs(mid(best, frame.flip) - p)) best = e;
      const group = marks.filter((e) => e.x === best.x);
      return { title: best.x === undefined ? '' : xText(frame, best.x), rows: group.slice(0, 12).map((e) => rowOf(e, by)), more: Math.max(0, group.length - 12), frame, ...across(frame, group) };
    }
    if (marks.length) {
      let best = null; let bd = 28 * 28;
      for (const e of marks) { const d = (e.pin[0] - x) ** 2 + (e.pin[1] - y) ** 2; if (d < bd) { bd = d; best = e; } }
      // A point says its y in its label; its x is the other half of where it is.
      if (best) return { title: best.label, rows: [{ ...rowOf(best, by), name: frame.x.field || '', text: best.x === undefined ? '' : xText(frame, best.x), paint: [best.address] }], more: 0, frame, guide: null, slot: null };
    }
  }
  // No axes (a pie, a treemap, a tile) or nothing near: the smallest mark, reference line or note under the point.
  let hit = null;
  for (const e of map.entries) {
    if (e.hidden || !e.box || (e.kind !== 'datum' && e.kind !== 'ref' && e.kind !== 'note') || !inside(e.box, x, y, 3)) continue;
    if (!hit || e.box[2] * e.box[3] < hit.box[2] * hit.box[3]) hit = e;
  }
  // Small marks with no plot box around them (a radar's corners, a sparkline): the nearest one within reach.
  if (!hit) {
    let bd = 16 * 16;
    for (const e of map.entries) {
      if (e.hidden || !e.pin || e.kind !== 'datum') continue;
      const d = (e.pin[0] - x) ** 2 + (e.pin[1] - y) ** 2;
      if (d < bd) { bd = d; hit = e; }
    }
  }
  return hit ? { title: hit.label, rows: [{ ...rowOf(hit, by), name: '', text: '' }], more: 0, frame: null, guide: null, slot: null } : null;
}

// The line or box that shows which x a group of marks belongs to.
function across(frame, group) {
  const [L, T, W, H] = frame.box;
  const lo = Math.min(...group.map((e) => (frame.flip ? e.box[1] : e.box[0])));
  const hi = Math.max(...group.map((e) => (frame.flip ? e.box[1] + e.box[3] : e.box[0] + e.box[2])));
  if (frame.x.kind === 'band') {
    const n = Math.max(1, frame.x.keys.length);
    const step = (frame.x.to - frame.x.from) / n;
    const i = Math.max(0, Math.min(n - 1, Math.floor(((lo + hi) / 2 - frame.x.from) / step)));
    const a = frame.x.from + i * step;
    return { guide: null, slot: frame.flip ? [L, a, W, step] : [a, T, step, H] };
  }
  const c = (lo + hi) / 2;
  return { guide: frame.flip ? [L, c, L + W, c] : [c, T, c, T + H], slot: null };
}

/** The stretch of x a drag from a to b (positions along the category axis) covers, as a view's x, or null when it is too small. */
export function brushRange(frame, a, b) {
  if (!frame || frame.x.kind === 'bins') return null;
  const lo = Math.max(Math.min(a, b), Math.min(frame.x.from, frame.x.to));
  const hi = Math.min(Math.max(a, b), Math.max(frame.x.from, frame.x.to));
  if (hi - lo < 6) return null;
  if (frame.x.kind === 'band') {
    const keys = frame.x.keys;
    const step = (frame.x.to - frame.x.from) / Math.max(1, keys.length);
    // A slot counts when the drag covers its middle.
    const i0 = Math.max(0, Math.ceil((lo - frame.x.from) / step - 0.5));
    const i1 = Math.min(keys.length - 1, Math.floor((hi - frame.x.from) / step - 0.5));
    if (i1 < i0 || (i0 === 0 && i1 === keys.length - 1)) return null;
    return [keys[i0], keys[i1]];
  }
  const [d0, d1] = frame.x.domain;
  const at = (p) => d0 + ((p - frame.x.from) / (frame.x.to - frame.x.from)) * (d1 - d0);
  return [at(lo), at(hi)];
}

/** The marks a drag covers and what they add up to. */
export function brushSummary(map, frame, a, b) {
  const lo = Math.min(a, b); const hi = Math.max(a, b);
  const marks = marksIn(map, frame).filter((e) => { const c = mid(e, frame.flip); return c >= lo && c <= hi && typeof e.value === 'number'; });
  if (!marks.length) return null;
  const values = marks.map((e) => e.value);
  const sum = values.reduce((p, v) => p + v, 0);
  const xs = marks.map((e) => e.x).filter((v) => v !== undefined);
  const ordered = frame.x.kind === 'band' ? xs : [...xs].sort((p, q) => p - q);
  // The unit the marks are written in ("$120", "45%"), when they all share one.
  const units = new Set(marks.map((e) => { const t = String(e.text || '').replace(/^[-+]/, ''); return /^[$€£₹¥]/.test(t) ? t[0] : t.endsWith('%') ? '%' : ''; }));
  const u = units.size === 1 ? [...units][0] : '';
  return {
    say: (v) => withUnit(formatNumber(v), u === '%' ? '' : u, u === '%' ? '%' : ''),
    count: marks.length, sum, mean: sum / marks.length, min: Math.min(...values), max: Math.max(...values),
    from: ordered.length ? xText(frame, ordered[0]) : '', to: ordered.length ? xText(frame, ordered[ordered.length - 1]) : '',
  };
}

/**
 * The next stretch of x for a zoom or pan button. `full` is the frame as drawn with no view; `range` is the
 * view's x now (null when nothing is zoomed). Returns the new x, or null for "show everything".
 */
export function nextRange(full, range, action) {
  if (!full || full.x.kind === 'bins') return null;
  if (full.x.kind === 'band') {
    const keys = full.x.keys; const n = keys.length;
    let i0 = range ? keys.indexOf(String(range[0])) : 0; let i1 = range ? keys.indexOf(String(range[1])) : n - 1;
    if (i0 < 0 || i1 < 0) { i0 = 0; i1 = n - 1; }
    const len = i1 - i0 + 1;
    if (action === 'in') { const cut = Math.max(1, Math.round(len / 4)); if (len - 2 * cut >= 1) { i0 += cut; i1 -= cut; } else if (len > 1) i1 -= 1; }
    else if (action === 'out') { const add = Math.max(1, Math.round(len / 2)); i0 -= add; i1 += add; }
    else { const by = Math.max(1, Math.round(len / 3)) * (action === 'left' ? -1 : 1); const d = Math.max(-i0, Math.min(n - 1 - i1, by)); i0 += d; i1 += d; }
    i0 = Math.max(0, i0); i1 = Math.min(n - 1, i1);
    return i0 === 0 && i1 === n - 1 ? null : [keys[i0], keys[i1]];
  }
  const [f0, f1] = full.x.domain;
  let a = range ? Number(range[0]) : f0; let b = range ? Number(range[1]) : f1;
  const span = b - a;
  if (action === 'in') { a += span / 4; b -= span / 4; }
  else if (action === 'out') { a -= span / 2; b += span / 2; }
  else { const d = Math.max(f0 - a, Math.min(f1 - b, (span / 3) * (action === 'left' ? -1 : 1))); a += d; b += d; }
  a = Math.max(f0, a); b = Math.min(f1, b);
  return a <= f0 && b >= f1 ? null : [a, b];
}

/** Charts whose x axis runs along the same column, so one zoom can move them together. */
export function linkedCharts(map, chart) {
  const frames = (map && map.frames) || [];
  const mine = frames.find((f) => f.chart === chart);
  if (!mine) return [chart];
  return [...new Set(frames.filter((f) => f.x.field === mine.x.field && f.x.kind !== 'bins').map((f) => f.chart))];
}

/**
 * A stretch of x made on one frame, said in the terms of another frame on the same column: a line chart
 * measures dates as time and a bar chart names them as categories. Null when it does not carry over.
 */
export function rangeFor(target, source, range) {
  if (!range || !target || !source) return range || null;
  if (target.x.kind === source.x.kind) return range;
  if (source.x.kind === 'time' && target.x.kind === 'band') {
    const keys = target.x.keys.filter((k) => { const t = parseDate(k); return t !== null && t >= range[0] && t <= range[1]; });
    return keys.length && keys.length < target.x.keys.length ? [keys[0], keys[keys.length - 1]] : null;
  }
  if (source.x.kind === 'band' && target.x.kind === 'time') {
    const a = parseDate(String(range[0])); const b = parseDate(String(range[1]));
    return a === null || b === null ? null : [Math.min(a, b), Math.max(a, b)];
  }
  return null;
}

/** A view with one stretch of x set (or cleared with null) on the given charts. Never changes the view passed in. */
export function withRange(view, charts, range) {
  const out = { ...view };
  for (const id of charts) {
    const cur = { ...(out[id] || {}) };
    if (range) cur.x = range; else delete cur.x;
    if (cur.x || (cur.hide && cur.hide.length)) out[id] = cur; else delete out[id];
  }
  return out;
}

/** A view with one series switched off or back on, on every chart whose legend names it. */
export function withToggle(view, map, name) {
  const out = { ...view };
  const charts = new Map();
  for (const l of (map && map.legend) || []) { if (!charts.has(l.chart)) charts.set(l.chart, []); charts.get(l.chart).push(l.name); }
  const anyOn = [...charts].some(([id, names]) => names.includes(name) && !((out[id] && out[id].hide) || []).includes(name));
  for (const [id, names] of charts) {
    if (!names.includes(name)) continue;
    const cur = { ...(out[id] || {}) };
    const hide = new Set(cur.hide || []);
    if (anyOn) hide.add(name); else hide.delete(name);
    if (hide.size >= names.length) continue; // the last series stays on
    cur.hide = [...hide];
    if (cur.x || cur.hide.length) out[id] = cur; else delete out[id];
  }
  return out;
}
