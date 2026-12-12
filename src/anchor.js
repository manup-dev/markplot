// What a host does with addresses: turn a click into an anchor, and later find where that anchor is now.
// Both are pure: they read the anchor map that render() returns and nothing else.
import { parseAddress } from './address.js';

const index = (map) => new Map(((map && map.entries) || []).map((e) => [e.address, e]));
const same = (a, b) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)) : a === b);

// The thing to store with a comment: addresses from precise to coarse, plus what the reader saw.
export function makeAnchor(map, address) {
  const by = index(map);
  const first = by.get(address);
  if (!first) return null;
  const addresses = [];
  for (let e = first; e && addresses.length < 6; e = by.get(e.parent)) addresses.push(e.address);
  return { anchors: 1, addresses, snapshot: { label: first.label, value: first.value === undefined ? null : first.value, text: first.text || '', kind: first.kind } };
}

// The mark under a point, else the chart under it. level: 'series' or 'layer' anchors the mark's parent instead.
export function anchorAt(map, x, y, { tolerance = 4, level = 'mark' } = {}) {
  const inside = (e, t) => e.box && x >= e.box[0] - t && x <= e.box[0] + e.box[2] + t && y >= e.box[1] - t && y <= e.box[1] + e.box[3] + t;
  let best = null;
  for (const e of (map && map.entries) || []) {
    if (e.hidden || (e.kind !== 'datum' && e.kind !== 'ref' && e.kind !== 'note') || !inside(e, tolerance)) continue;
    if (!best || e.box[2] * e.box[3] < best.box[2] * best.box[3]) best = e;
  }
  if (!best) best = ((map && map.entries) || []).find((e) => e.kind === 'chart' && inside(e, 0)) || null;
  if (!best) return null;
  if (best.kind === 'datum' && level !== 'mark') {
    const by = index(map);
    let e = by.get(best.parent);
    if (level === 'layer' && e && e.kind === 'series') e = by.get(e.parent);
    if (e) best = e;
  }
  return makeAnchor(map, best.address);
}

const union = (list) => {
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  for (const e of list) { x0 = Math.min(x0, e.box[0]); y0 = Math.min(y0, e.box[1]); x1 = Math.max(x1, e.box[0] + e.box[2]); y1 = Math.max(y1, e.box[1] + e.box[3]); }
  return [x0, y0, x1 - x0, y1 - y0];
};

// A range address: every mark of the layer whose key lies between the two ends.
function inRange(first, map) {
  const want = parseAddress(first);
  const field = Object.keys(want.keys).find((k) => want.keys[k].includes('..'));
  if (!field || want.bad) return null;
  const [a, b] = want.keys[field].split('..');
  const numeric = a !== '' && b !== '' && Number.isFinite(Number(a)) && Number.isFinite(Number(b));
  const within = (v) => (numeric ? Number(v) >= Number(a) && Number(v) <= Number(b) : v >= a && v <= b);
  const found = [];
  for (const e of map.entries) {
    if (e.kind !== 'datum' || e.hidden) continue;
    const have = parseAddress(e.address);
    if (have.chart !== want.chart || have.layer !== want.layer || have.keys[field] === undefined || !within(have.keys[field])) continue;
    if (Object.keys(want.keys).every((k) => k === field || have.keys[k] === want.keys[k])) found.push(e);
  }
  return found.length ? found : null;
}

// Where is this anchor in the chart as drawn now?
//   exact     same mark, same value
//   changed   same mark, new value (was / now)
//   moved     the mark's key now lives in another layer, e.g. bars became a line
//   hidden    the row is in the data but nothing is drawn for it; the thread falls back to its series, layer or chart
//   orphaned  the row is gone; the thread falls back the same way and keeps its snapshot
export function resolve(anchor, map) {
  const none = { state: 'orphaned', address: null, box: null, pin: null, label: '', was: (anchor && anchor.snapshot) || null };
  if (!anchor || !Array.isArray(anchor.addresses) || !anchor.addresses.length || !map || !Array.isArray(map.entries)) return none;
  const by = index(map);
  const snap = anchor.snapshot || {};
  const at = (e, state, extra) => ({ state, address: e.address, box: e.box, pin: e.pin, label: e.label, ...extra });
  const first = by.get(anchor.addresses[0]);
  let state = 'orphaned';
  if (first && !first.hidden) {
    const hasValue = snap.value !== null && snap.value !== undefined && first.value !== undefined;
    if (!hasValue || same(snap.value, first.value)) return at(first, 'exact');
    return at(first, 'changed', { was: { value: snap.value, text: snap.text || '' }, now: { value: first.value, text: first.text || '' } });
  }
  if (first && first.hidden) state = 'hidden';
  else {
    const want = parseAddress(anchor.addresses[0]);
    if (want.query && !want.bad) {
      const twin = map.entries.find((e) => e.kind === 'datum' && !e.hidden && e.address !== anchor.addresses[0] && (() => { const h = parseAddress(e.address); return h.chart === want.chart && h.query === want.query; })());
      if (twin) return at(twin, 'moved', { was: snap });
      const span = inRange(anchor.addresses[0], map);
      if (span) { const box = union(span); return { state: 'exact', address: anchor.addresses[0], box, pin: [box[0] + box[2] / 2, box[1]], label: `${span.length} marks`, marks: span.map((e) => e.address) }; }
    }
  }
  for (const address of anchor.addresses.slice(1)) {
    const e = by.get(address);
    if (e && !e.hidden) return at(e, state, { was: snap });
  }
  return { ...none, state };
}
