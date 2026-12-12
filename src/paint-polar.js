// Round charts. A pie or donut is one stacked bar bent into a ring; a radar is lines bent around a centre.
import { linearScale, formatNumber } from './scale.js';
import { textWidth, fitText } from './measure.js';
import { PAD, FONT, r1, tok, paintHeader, bandLabel, layerHits } from './paint-parts.js';

const TAU = Math.PI * 2;

export function paintPolar(plan, { width = 640, sub = false } = {}) {
  const head = paintHeader(plan, width, { sub, legend: !sub });
  const ops = [...head.ops];
  const drawn = plan.layers[0].mark === 'bar' ? pie(plan, ops, head.top, width) : radar(plan, ops, head.top, width);
  return { ...drawn, legend: head.legend };
}

function pie(plan, ops, top, width) {
  const items = plan.layers[0].items.filter((it) => it.value > 0);
  const total = items.reduce((a, it) => a + it.value, 0);
  const share = (it) => { const p = (it.value / total) * 100; return p < 1 ? '<1%' : `${Math.round(p)}%`; };
  const nameOf = (it) => (plan.series.length ? plan.series[it.series].name : plan.y.label || '');
  const texts = items.map((it) => `${nameOf(it)} ${share(it)}`.trim());
  const room = Math.min(150, Math.max(0, ...texts.map((t) => textWidth(t, FONT)))) + 18;
  const R = Math.max(36, Math.min(110, (width - 2 * PAD - 2 * room) / 2));
  const inner = plan.inner ? R * Math.min(0.85, Math.max(0.2, plan.inner)) : 0;
  const cx = width / 2;
  const cy = top + 14 + R;
  const at = (a, r) => [cx + r * Math.sin(a), cy - r * Math.cos(a)];
  const P = (a, r) => { const [px, py] = at(a, r); return `${r1(px)} ${r1(py)}`; };

  const g = [];
  const marks = [];
  const labels = [];
  let start = 0;
  items.forEach((it, i) => {
    const sweep = (it.value / total) * TAU;
    // a full circle cannot be one arc: split any slice into two halves
    const mid = start + sweep / 2; const end = start + sweep;
    const big = 0;
    let d = `M${P(start, R)}A${r1(R)} ${r1(R)} 0 ${big} 1 ${P(mid, R)}A${r1(R)} ${r1(R)} 0 ${big} 1 ${P(end, R)}`;
    if (inner) d += `L${P(end, inner)}A${r1(inner)} ${r1(inner)} 0 ${big} 0 ${P(mid, inner)}A${r1(inner)} ${r1(inner)} 0 ${big} 0 ${P(start, inner)}Z`;
    else d += `L${r1(cx)} ${r1(cy)}Z`;
    g.push({ op: 'path', d, fill: tok(it.series), stroke: 'plate', width: items.length > 1 ? 2 : 0.01, addr: it.addr }); // the stroke is the gap between slices
    const corners = [at(start, R), at(mid, R), at(end, R), at(start, inner), at(end, inner)];
    for (let q = Math.ceil(start / (TAU / 4)); q * (TAU / 4) < end; q++) corners.push(at(q * (TAU / 4), R));
    const bx = Math.min(...corners.map((c) => c[0])); const by = Math.min(...corners.map((c) => c[1]));
    marks.push({ it, box: [bx, by, Math.max(...corners.map((c) => c[0])) - bx, Math.max(...corners.map((c) => c[1])) - by], pin: at(mid, (R + inner) / 2) });
    if (it.value / total >= 0.03) {
      const [lx, ly] = at(mid, R + 10);
      labels.push({ x: lx, y: ly + 4, right: Math.sin(mid) >= 0, text: texts[i] });
    }
    start = end;
  });
  ops.push({ op: 'group', cls: 'mp-bar', ops: g, addr: plan.layers[0].addr });

  const lg = [];
  const last = { true: null, false: null };
  for (const l of labels) {
    if (last[l.right] !== null && Math.abs(l.y - last[l.right]) < 13) continue; // two labels would touch; the legend still names the slice
    last[l.right] = l.y;
    lg.push({ op: 'text', x: r1(l.x), y: r1(l.y), text: fitText(l.text, FONT, room - 14), size: FONT, fill: 'ink', anchor: l.right ? undefined : 'end' });
  }
  if (inner) {
    lg.push({ op: 'text', x: cx, y: cy + 3, text: fitText(formatNumber(total), 18, inner * 2 - 10, true), size: 18, fill: 'ink', bold: true, anchor: 'middle' });
    if (plan.y.label && inner > 34) lg.push({ op: 'text', x: cx, y: cy + 19, text: fitText(plan.y.label, 11, inner * 2 - 14), size: 11, fill: 'muted', anchor: 'middle' });
  }
  ops.push({ op: 'group', cls: 'mp-text', ops: lg });
  return { ops, width, height: Math.round(cy + R + 22), hits: layerHits(plan.layers[0], marks) };
}

function radar(plan, ops, top, width) {
  const { x, y } = plan;
  const keys = x.keys;
  const n = keys.length;
  const names = keys.map((k, i) => bandLabel(k, i, x.type, x.grain));
  const room = Math.min(110, Math.max(0, ...names.map((t) => textWidth(t, FONT)))) + 12;
  const R = Math.max(40, Math.min(130, (width - 2 * PAD - 2 * room) / 2));
  const cx = width / 2;
  const cy = top + 24 + R;
  const rad = linearScale(y.domain, [0, R]);
  const clamp = (v) => Math.min(Math.max(v, y.domain[0]), y.domain[1]);
  const index = new Map(keys.map((k, i) => [k, i]));
  const at = (i, r) => { const a = (i / n) * TAU; return [cx + r * Math.sin(a), cy - r * Math.cos(a)]; };
  const P = (i, r) => { const [px, py] = at(i, r); return `${r1(px)} ${r1(py)}`; };
  const ring = (r) => `${keys.map((_, i) => `${i ? 'L' : 'M'}${P(i, r)}`).join('')}Z`;

  const grid = [];
  const maxAbs = Math.max(Math.abs(y.domain[0]), Math.abs(y.domain[1]));
  const step = y.ticks.length > 1 ? Math.abs(y.ticks[1] - y.ticks[0]) : 0;
  for (const t of y.ticks) {
    if (t <= y.domain[0]) continue;
    grid.push({ op: 'path', d: ring(rad(t)), fill: 'none', stroke: t === y.domain[1] ? 'axis' : 'grid', width: 1 });
  }
  keys.forEach((_, i) => {
    const [px, py] = at(i, R);
    grid.push({ op: 'line', x1: r1(cx), y1: r1(cy), x2: r1(px), y2: r1(py), stroke: 'grid' });
  });
  for (const t of y.ticks) {
    if (t <= y.domain[0]) continue;
    grid.push({ op: 'text', x: cx + 4, y: r1(cy - rad(t)) + 11, text: formatNumber(t, maxAbs, step), size: 10, fill: 'muted' });
  }
  names.forEach((text, i) => {
    const [px, py] = at(i, R + 10);
    const s = Math.sin((i / n) * TAU);
    const anchor = Math.abs(s) < 0.2 ? 'middle' : s > 0 ? undefined : 'end';
    grid.push({ op: 'text', x: r1(px), y: r1(py) + (py < cy - R / 2 ? 0 : py > cy + R / 2 ? 9 : 4), text: fitText(text, FONT, room), size: FONT, fill: 'muted', anchor });
  });
  ops.push({ op: 'group', cls: 'mp-axes', ops: grid });

  const hits = [];
  for (const layer of plan.layers) {
    const g = [];
    const marks = [];
    for (const it of layer.items) { const [px, py] = at(index.get(it.x), rad(clamp(it.y1))); marks.push({ it, box: [px - 6, py - 6, 12, 12], pin: [px, py] }); }
    const bySeries = new Map();
    for (const it of layer.items) { if (!bySeries.has(it.series)) bySeries.set(it.series, []); bySeries.get(it.series).push(it); }
    for (const [s, items] of bySeries) {
      const pts = items.map((it) => [index.get(it.x), rad(clamp(it.y1))]);
      if (layer.mark !== 'point' && pts.length > 1) {
        const d = `${pts.map(([i, r], k) => `${k ? 'L' : 'M'}${P(i, r)}`).join('')}${pts.length > 2 ? 'Z' : ''}`;
        if (layer.mark === 'area' && pts.length > 2) g.push({ op: 'path', d, fill: tok(s), opacity: 0.15 });
        g.push({ op: 'path', d, fill: 'none', stroke: tok(s), width: 2, addr: layer.seriesAddr && layer.seriesAddr.has(s) ? layer.seriesAddr.get(s).address : layer.addr });
      }
      if (layer.mark !== 'area') for (const [i, r] of pts) {
        const [px, py] = at(i, r);
        g.push({ op: 'circle', cx: r1(px), cy: r1(py), r: 3, fill: tok(s), stroke: 'plate', width: 1.5 });
      }
    }
    ops.push({ op: 'group', cls: `mp-${layer.mark}`, ops: g, addr: layer.addr });
    hits.push(...layerHits(layer, marks));
  }
  return { ops, width, height: Math.round(cy + R + 30), hits };
}
