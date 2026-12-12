// A funnel (centred bars, one per stage) and a gauge (a half ring filled up to a value).
import { formatNumber } from './scale.js';
import { textWidth, fitText } from './measure.js';
import { PAD, FONT, r1, paintHeader, layerHits } from './paint-parts.js';

export function paintFunnel(plan, { width = 640, sub = false } = {}) {
  const head = paintHeader(plan, width, { sub });
  const ops = [...head.ops];
  const layer = plan.layers[0];
  const items = layer.items;
  const max = Math.max(...items.map((it) => it.value));
  const num = (v) => formatNumber(v, max >= 1e6 ? max : Math.min(max, 9999)); // counts of people read best in full
  const catW = Math.min(sub ? 80 : 150, Math.max(0, ...items.map((it) => textWidth(it.x, FONT))));
  // On a wide chart the share says what it is a share of; the first row has no stage before it.
  const wide = !sub && width >= 440;
  const steps = items.map((it) => (it.step ? (wide ? `${it.step} of previous` : it.step) : ''));
  const valW = Math.max(...items.map((it) => textWidth(num(it.value), FONT, true)));
  const stepW = Math.max(0, ...steps.map((t) => textWidth(t, FONT)));
  const L = PAD + catW + 10;
  let R = width - PAD - valW - (stepW ? stepW + 8 : 0) - 10;
  if (R - L < 60) R = L + 60;
  const bh = sub ? 22 : 30;
  const gap = sub ? 8 : 12;
  const cx = (L + R) / 2;
  const span = (it) => Math.max(2, (R - L) * (max > 0 ? it.value / max : 0));

  const g = [];
  const words = [];
  const marks = [];
  let y = head.top + 8;
  items.forEach((it, i) => {
    const w = span(it);
    const x = cx - w / 2;
    const next = items[i + 1];
    if (next) {
      const nw = span(next);
      g.push({ op: 'path', d: `M${r1(x)} ${r1(y + bh)}L${r1(x + w)} ${r1(y + bh)}L${r1(cx + nw / 2)} ${r1(y + bh + gap)}L${r1(cx - nw / 2)} ${r1(y + bh + gap)}Z`, fill: 's0', opacity: 0.18 });
    }
    g.push({ op: 'rect', x: r1(x), y: r1(y), w: r1(w), h: bh, rx: Math.min(4, w / 2), fill: 's0', addr: it.addr });
    marks.push({ it, box: [x, y, w, bh], pin: [x + w, y + bh / 2] });
    const base = y + bh / 2 + 4;
    words.push({ op: 'text', x: L - 10, y: r1(base), text: fitText(it.x, FONT, catW), size: FONT, fill: 'ink', anchor: 'end' });
    words.push({ op: 'text', x: r1(R + 10), y: r1(base), text: num(it.value), size: FONT, fill: 'ink', bold: true });
    if (steps[i]) words.push({ op: 'text', x: r1(R + 10 + valW + 8), y: r1(base), text: steps[i], size: FONT, fill: 'muted' });
    y += bh + gap;
  });
  ops.push({ op: 'group', cls: 'mp-funnel', ops: g, addr: layer.addr });
  ops.push({ op: 'group', cls: 'mp-text', ops: words });
  return { ops, width, height: Math.round(y - gap + 14), hits: layerHits(layer, marks) };
}

export function paintGauge(plan, { width = 640, sub = false } = {}) {
  const head = paintHeader(plan, width, { sub });
  const ops = [...head.ops];
  const layer = plan.layers[0];
  const items = layer.items;
  const n = items.length;
  const gap = 16;
  const cellW = (width - 2 * PAD - (n - 1) * gap) / n;
  const [lo, hi] = plan.y.domain;
  const maxAbs = Math.max(Math.abs(lo), Math.abs(hi));
  const num = (v) => formatNumber(v, Math.max(maxAbs, Math.abs(v)));
  const refs = plan.refs.filter((r) => r.value >= lo && r.value <= hi);
  const refText = (r) => (r.label ? `${r.label} ${num(r.value)}` : num(r.value));
  const R = Math.max(28, Math.min(sub ? 64 : n > 1 ? 84 : 110, cellW / 2 - 18));
  const th = Math.max(8, Math.round(R * 0.18));
  const frac = (v) => (hi > lo ? Math.min(1, Math.max(0, (v - lo) / (hi - lo))) : 0);
  const named = items.some((it) => it.x);

  const g = [];
  const words = [];
  // Reference lines are ticks across the ring; a key above the dials says what each one is.
  let top = head.top;
  if (refs.length) {
    let kx = PAD;
    for (const ref of refs) {
      const text = fitText(refText(ref), FONT, 160);
      words.push({ op: 'line', x1: kx + 4, y1: top + 1, x2: kx + 4, y2: top + 13, stroke: 'ink', width: 2 });
      words.push({ op: 'text', x: kx + 12, y: top + 11, text, size: FONT, fill: 'muted' });
      kx += 12 + textWidth(text, FONT) + 16;
    }
    top += 20;
  }
  const cy = top + 10 + R + th / 2;
  const marks = [];
  const hits = [];
  items.forEach((it, i) => {
    const cx = PAD + cellW * (i + 0.5) + gap * i;
    // t runs from 0 at the left end of the half ring to 1 at the right end, over the top
    const at = (t, r) => { const a = Math.PI * (1 - t); return [cx + r * Math.cos(a), cy - r * Math.sin(a)]; };
    // A filled band with square ends: a rounded end would reach past the value it stops at.
    const band = (t) => {
      const o = R + th / 2; const q = R - th / 2;
      const [ax, ay] = at(0, o); const [bx, by] = at(t, o); const [cx2, cy2] = at(t, q); const [dx, dy] = at(0, q);
      return `M${r1(ax)} ${r1(ay)}A${r1(o)} ${r1(o)} 0 0 1 ${r1(bx)} ${r1(by)}L${r1(cx2)} ${r1(cy2)}A${r1(q)} ${r1(q)} 0 0 0 ${r1(dx)} ${r1(dy)}Z`;
    };
    const t = frac(it.value);
    g.push({ op: 'path', d: band(1), fill: 'grid' });
    if (t > 0.004) g.push({ op: 'path', d: band(t), fill: 's0', addr: it.addr });
    marks.push({ it, box: [cx - R - th / 2, cy - R - th / 2, 2 * R + th, R + th / 2], pin: at(t, R) });
    const big = R >= 70 ? 26 : R >= 44 ? 18 : 14;
    words.push({ op: 'text', x: r1(cx), y: r1(cy - 2), text: fitText(num(it.value), big, 2 * (R - th) - 8, true), size: big, fill: 'ink', bold: true, anchor: 'middle' });
    words.push({ op: 'text', x: r1(cx - R), y: r1(cy + th / 2 + 14), text: num(lo), size: 11, fill: 'muted', anchor: 'middle' });
    words.push({ op: 'text', x: r1(cx + R), y: r1(cy + th / 2 + 14), text: num(hi), size: 11, fill: 'muted', anchor: 'middle' });
    if (it.x) words.push({ op: 'text', x: r1(cx), y: r1(cy + th / 2 + 30), text: fitText(it.x, FONT, cellW), size: FONT, fill: 'ink', anchor: 'middle' });
    for (const ref of refs) {
      const rt = frac(ref.value);
      const [ax, ay] = at(rt, R - th / 2 - 2); const [bx, by] = at(rt, R + th / 2 + 4);
      g.push({ op: 'line', x1: r1(ax), y1: r1(ay), x2: r1(bx), y2: r1(by), stroke: 'ink', width: 2, addr: i ? undefined : ref.addr });
      if (!i) hits.push({ address: ref.addr, kind: 'ref', parent: plan.id, box: [Math.min(ax, bx) - 4, Math.min(ay, by) - 4, Math.abs(bx - ax) + 8, Math.abs(by - ay) + 8].map(r1), pin: [r1(bx), r1(by)], label: refText(ref), value: ref.value, text: num(ref.value), line: ref.line });
    }
  });
  ops.push({ op: 'group', cls: 'mp-gauge', ops: g, addr: layer.addr });
  ops.push({ op: 'group', cls: 'mp-text', ops: words });
  return { ops, width, height: Math.round(cy + th / 2 + (named ? 42 : 26)), hits: [...layerHits(layer, marks), ...hits] };
}
