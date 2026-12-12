// A heatmap: one rounded square per pair of categories, deeper colour for a larger number.
import { bandScale, formatNumber } from './scale.js';
import { textWidth, fitText } from './measure.js';
import { PAD, FONT, r1, paintHeader, bandLabel, layerHits } from './paint-parts.js';

const depth = (t) => 0.1 + 0.9 * t; // one hue, light to dark: the lowest value still shows as a tint

export function paintCells(plan, { width = 640, sub = false } = {}) {
  const head = paintHeader(plan, width, { sub });
  const ops = [...head.ops];
  let top = head.top;
  const { x, yc, color } = plan;
  const [lo, hi] = color.domain;
  const span = hi - lo;
  const div = !!color.diverging; // two hues that meet at zero
  const tOf = (v) => (div ? Math.abs(v) / hi : span > 0 ? (v - lo) / span : 1);
  const hue = (v) => (!div ? 's0' : v === 0 ? 'grid' : v > 0 ? 's0' : 's1');
  const shade = (v) => (div && v === 0 ? 1 : r1(depth(tOf(v)) * 10) / 10);
  const maxAbs = Math.max(Math.abs(lo), Math.abs(hi));
  const num = (v) => formatNumber(v, maxAbs);

  // ---- colour key: five steps from low to high
  const key = [];
  const loText = num(lo); const hiText = num(hi);
  let kx = PAD;
  if (color.label) { const t = fitText(color.label, FONT, 200); key.push({ op: 'text', x: kx, y: top + 10, text: t, size: FONT, fill: 'muted' }); kx += textWidth(t, FONT) + 12; }
  key.push({ op: 'text', x: kx, y: top + 10, text: loText, size: FONT, fill: 'muted' });
  kx += textWidth(loText, FONT) + 6;
  for (let i = 0; i < 5; i++) { const v = lo + (span * i) / 4; key.push({ op: 'rect', x: kx + i * 18, y: top, w: 16, h: 12, rx: 2, fill: hue(v), opacity: div ? shade(v) : depth(i / 4) }); }
  key.push({ op: 'text', x: kx + 5 * 18 + 4, y: top + 10, text: hiText, size: FONT, fill: 'muted' });
  ops.push({ op: 'group', cls: 'mp-legend', ops: key });
  top += 24;

  // ---- plot box
  const xText = x.keys.map((k, i) => bandLabel(k, i, x.type, x.grain));
  const yText = yc.keys.map((k, i) => bandLabel(k, i, yc.type, yc.grain));
  const catW = Math.min(160, Math.max(0, ...yText.map((t) => textWidth(t, FONT))));
  const L = PAD + catW + 8;
  const R = Math.max(L + 40, width - PAD);
  const T = top + 4;
  const cw = (R - L) / x.keys.length;
  const chh = Math.max(14, Math.min(34, cw, 420 / yc.keys.length));
  const B = T + chh * yc.keys.length;
  const xb = bandScale(x.keys, [L, R], 0);
  const yb = bandScale(yc.keys, [T, B], 0);
  const gap = cw > 6 && chh > 6 ? 2 : 0;

  const axes = [];
  const everyY = Math.max(1, Math.ceil(14 / chh));
  yText.forEach((t, i) => { if (i % everyY === 0) axes.push({ op: 'text', x: L - 8, y: r1(yb.center(yc.keys[i])) + 4, text: fitText(t, FONT, catW), size: FONT, fill: 'muted', anchor: 'end' }); });
  const widest = Math.min(120, Math.max(0, ...xText.map((t) => textWidth(t, FONT))));
  const everyX = Math.max(1, Math.ceil((widest + 8) / cw));
  xText.forEach((t, i) => { if (i % everyX === 0) axes.push({ op: 'text', x: r1(xb.center(x.keys[i])), y: B + 16, text: fitText(t, FONT, 120), size: FONT, fill: 'muted', anchor: 'middle' }); });
  ops.push({ op: 'group', cls: 'mp-axes', ops: axes });

  const items = plan.layers[0].items;
  const texts = items.map((it) => num(it.value));
  const showText = items.length <= 200 && chh >= 18 && texts.every((t) => textWidth(t, 11) <= cw - gap - 6);
  const g = [];
  const marks = [];
  items.forEach((it, i) => {
    const t = tOf(it.value);
    g.push({ op: 'rect', x: r1(xb.pos(it.x) + gap / 2), y: r1(yb.pos(it.y) + gap / 2), w: r1(cw - gap), h: r1(chh - gap), rx: 2, fill: hue(it.value), opacity: shade(it.value), addr: it.addr });
    marks.push({ it, box: [xb.pos(it.x) + gap / 2, yb.pos(it.y) + gap / 2, cw - gap, chh - gap], pin: [xb.center(it.x), yb.center(it.y)] });
    if (showText) g.push({ op: 'text', x: r1(xb.center(it.x)), y: r1(yb.center(it.y)) + 4, text: texts[i], size: 11, fill: depth(t) > 0.55 ? 'plate' : 'ink', anchor: 'middle' });
  });
  ops.push({ op: 'group', cls: 'mp-cell', ops: g, addr: plan.layers[0].addr });
  return { ops, width, height: Math.round(B + 30), hits: layerHits(plan.layers[0], marks) };
}
