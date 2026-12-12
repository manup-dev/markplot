// Pieces every painter shares: sizes, the title and legend, category labels.
import { formatDate } from './scale.js';
import { parseDate } from './data.js';
import { textWidth, fitText } from './measure.js';

export const PAD = 16;
export const FONT = 12;
export const TITLE = 15;
export const r1 = (v) => Math.round(v * 10) / 10;
export const tok = (s) => `s${Math.max(0, s) % 8}`;

// Title, then one legend entry per series when there are two or more. Returns where the plot may start.
export function paintHeader(plan, width, { sub = false, legend = true } = {}) {
  const ops = [];
  let top = PAD;
  if (plan.title) {
    const size = sub ? 13 : TITLE;
    ops.push({ op: 'text', x: PAD, y: top + 12, text: fitText(plan.title, size, width - 2 * PAD, true), size, fill: 'ink', bold: true });
    top += sub ? 22 : 26;
  }
  const n = plan.series ? plan.series.length : 0;
  const entries = []; // where each legend entry is, for a page that lets a reader switch a series off
  if (legend && n >= 2) {
    const items = [];
    let lx = PAD; let ly = top + 6;
    for (let s = 0; s < n; s++) {
      const name = fitText(plan.series[s].name, FONT, 160);
      const w = 14 + textWidth(name, FONT) + 16;
      if (lx + w > width - PAD && lx > PAD) { lx = PAD; ly += 18; }
      const off = !!plan.series[s].hidden; // switched off in this view: an empty ring
      items.push(off ? { op: 'circle', cx: lx + 4, cy: ly, r: 3.5, fill: 'none', stroke: tok(s), width: 1.5 } : { op: 'circle', cx: lx + 4, cy: ly, r: 4, fill: tok(s) });
      items.push({ op: 'text', x: lx + 14, y: ly + 4, text: name, size: FONT, fill: 'muted' });
      entries.push({ chart: plan.id || '', name: plan.series[s].name, hidden: off, box: [lx - 4, ly - 9, w - 6, 18] });
      lx += w;
    }
    ops.push({ op: 'group', cls: 'mp-legend', ops: items });
    top = ly + 16;
  }
  return { ops, top, legend: entries };
}

// A frame or legend entry moved by the offset of the panel it sits in.
export function shifted(o, dx, dy) {
  const out = { ...o, box: [o.box[0] + dx, o.box[1] + dy, o.box[2], o.box[3]] };
  if (o.x && o.x.from !== undefined) { const d = o.flip ? dy : dx; out.x = { ...o.x, from: o.x.from + d, to: o.x.to + d }; }
  return out;
}

// The words for one slot of a category axis. Dates say their year once, where it starts.
export function bandLabel(key, i, type, grain) {
  if (type !== 'date') return String(key);
  const ms = parseDate(key);
  return formatDate(ms, grain, i === 0 || (grain === 'month' && new Date(ms).getUTCMonth() === 0));
}

// Anchor-map entries for one layer: the layer, each of its series, each of its marks.
// `marks` is [{ it, box: [x, y, w, h], pin: [x, y] }] for what was actually drawn.
export function layerHits(layer, marks) {
  if (!marks.length) return [];
  const round = (b) => b.map(r1);
  const union = (list) => {
    let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
    for (const m of list) { x0 = Math.min(x0, m.box[0]); y0 = Math.min(y0, m.box[1]); x1 = Math.max(x1, m.box[0] + m.box[2]); y1 = Math.max(y1, m.box[1] + m.box[3]); }
    return [x0, y0, x1 - x0, y1 - y0];
  };
  const chart = layer.addr.slice(0, layer.addr.indexOf('/'));
  const out = [{ address: layer.addr, kind: 'layer', parent: chart, box: round(union(marks)), pin: round(marks[marks.length - 1].pin), label: layer.label, line: layer.line }];
  if (layer.seriesAddr) for (const [s, info] of layer.seriesAddr) {
    const mine = marks.filter((m) => m.it.series === s);
    if (mine.length) out.push({ address: info.address, kind: 'series', parent: layer.addr, box: round(union(mine)), pin: round(mine[mine.length - 1].pin), label: info.label, line: layer.line });
  }
  for (const m of marks) {
    const parent = layer.seriesAddr && layer.seriesAddr.has(m.it.series) ? layer.seriesAddr.get(m.it.series).address : layer.addr;
    const e = { address: m.it.addr, kind: 'datum', parent, box: round(m.box), pin: round(m.pin), label: m.it.say, value: m.it.value, text: m.it.text, line: m.it.row };
    if (m.it.x !== undefined && m.it.x !== '') e.x = m.it.x;
    if (m.it.ordinal) e.ordinal = true;
    out.push(e);
  }
  return out;
}
