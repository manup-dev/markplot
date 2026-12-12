// A treemap: every item is a tile whose area is its value. Groups (color=) sit together.
import { formatNumber } from './scale.js';
import { textWidth, fitText } from './measure.js';
import { PAD, FONT, r1, tok, paintHeader, layerHits } from './paint-parts.js';

// Squarified layout: fills the box row by row along its short side, keeping tiles close to square.
// `list` is [{ value }] largest first. Returns [{ item, x, y, w, h }].
export function squarify(list, x, y, w, h) {
  const total = list.reduce((a, q) => a + q.value, 0);
  const out = [];
  if (!(total > 0) || !(w > 0) || !(h > 0)) return out;
  const scale = (w * h) / total;
  let rest = list.map((item) => ({ item, area: item.value * scale }));
  while (rest.length) {
    const short = Math.min(w, h);
    const worst = (count, sum, big, small) => Math.max((short * short * big) / (sum * sum), (sum * sum) / (short * short * small));
    let count = 1; let sum = rest[0].area; const big = rest[0].area;
    while (count < rest.length && worst(count + 1, sum + rest[count].area, big, rest[count].area) <= worst(count, sum, big, rest[count - 1].area)) { sum += rest[count].area; count++; }
    const thick = Math.min(sum / short, Math.max(w, h));
    let off = 0;
    for (const q of rest.slice(0, count)) {
      const len = q.area / thick;
      out.push(w >= h ? { item: q.item, x, y: y + off, w: thick, h: len } : { item: q.item, x: x + off, y, w: len, h: thick });
      off += len;
    }
    if (w >= h) { x += thick; w -= thick; } else { y += thick; h -= thick; }
    rest = rest.slice(count);
  }
  return out;
}

export function paintTreemap(plan, { width = 640, sub = false } = {}) {
  const head = paintHeader(plan, width, { sub, legend: !sub });
  const ops = [...head.ops];
  const layer = plan.layers[0];
  const items = layer.items.filter((it) => it.value > 0).sort((a, b) => b.value - a.value || a.row - b.row);
  const max = Math.max(...items.map((it) => it.value));
  const num = (v) => formatNumber(v, max);
  const W = Math.max(80, width - 2 * PAD);
  const H = sub ? 170 : Math.round(Math.max(200, Math.min(360, W * 0.6)));
  const top = head.top + 6;

  let tiles = [];
  if (plan.series.length) {
    const groups = new Map();
    for (const it of items) { if (!groups.has(it.series)) groups.set(it.series, { value: 0, items: [] }); const q = groups.get(it.series); q.value += it.value; q.items.push(it); }
    const order = [...groups.values()].sort((a, b) => b.value - a.value);
    for (const box of squarify(order, PAD, top, W, H)) tiles.push(...squarify(box.item.items, box.x, box.y, box.w, box.h));
  } else tiles = squarify(items, PAD, top, W, H);

  const g = [];
  const words = [];
  const marks = [];
  for (const t of tiles) {
    const it = t.item;
    const inset = t.w > 4 && t.h > 4 ? 1 : 0; // the gap between tiles is the plate showing through
    const x = t.x + inset; const y = t.y + inset; const w = t.w - 2 * inset; const h = t.h - 2 * inset;
    g.push({ op: 'rect', x: r1(x), y: r1(y), w: r1(w), h: r1(h), rx: Math.min(3, w / 2, h / 2), fill: tok(it.series), opacity: 0.32, addr: it.addr });
    marks.push({ it, box: [x, y, w, h], pin: [x + w - 6, y + 6] });
    if (w >= 34 && h >= 20) {
      words.push({ op: 'text', x: r1(x + 6), y: r1(y + 15), text: fitText(it.x, FONT, w - 10, true), size: FONT, fill: 'ink', bold: true });
      if (h >= 36 && textWidth(num(it.value), FONT) <= w - 10) words.push({ op: 'text', x: r1(x + 6), y: r1(y + 30), text: num(it.value), size: FONT, fill: 'ink' });
    }
  }
  ops.push({ op: 'group', cls: 'mp-treemap', ops: g, addr: layer.addr });
  ops.push({ op: 'group', cls: 'mp-text', ops: words });
  return { ops, width, height: Math.round(top + H + 14), hits: layerHits(layer, marks) };
}
