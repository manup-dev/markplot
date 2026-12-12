// A sankey: named nodes in columns, joined by ribbons as thick as the amount that flows between them.
import { formatNumber } from './scale.js';
import { textWidth, fitText } from './measure.js';
import { PAD, FONT, r1, tok, paintHeader, layerHits } from './paint-parts.js';

export function paintSankey(plan, { width = 640, sub = false } = {}) {
  const head = paintHeader(plan, width, { sub, legend: false });
  const ops = [...head.ops];
  const layer = plan.layers[0];
  const links = layer.items.filter((it) => it.from !== it.to && it.value > 0);
  const nodes = plan.nodes.map((n, i) => ({ ...n, i, y: 0, h: 0 }));
  const depth = Math.max(1, ...nodes.map((n) => n.depth));
  const cols = Array.from({ length: depth + 1 }, () => []);
  for (const n of nodes) cols[n.depth].push(n);
  const own = nodes.length <= 8;
  const maxValue = Math.max(...nodes.map((n) => n.value));
  const num = (v) => formatNumber(v, maxValue);

  const nw = 12;
  const pad = sub ? 8 : 12;
  const tall = Math.max(...cols.map((c) => c.length));
  const H = Math.max(sub ? 150 : 220, Math.min(sub ? 260 : 440, tall * (sub ? 30 : 44)));
  const T = head.top + 8;
  // Every name sits to the right of its node, so the last column keeps a margin for its names.
  const labelOf = (n) => `${n.name} ${num(n.value)}`;
  const endRoom = Math.min(sub ? 70 : 130, Math.max(0, ...cols[depth].map((n) => textWidth(labelOf(n), FONT))) + 10, width / 3);
  const L = PAD; const R = Math.max(L + 120, width - PAD - endRoom);
  const ky = Math.min(...cols.filter((c) => c.length).map((c) => (H - (c.length - 1) * pad) / c.reduce((a, n) => a + n.value, 0)));
  for (const n of nodes) { n.h = Math.max(2, n.value * ky); n.x = L + (n.depth * (R - L - nw)) / depth; }
  const place = () => { for (const c of cols) { let y = T + (H - c.reduce((a, n) => a + n.h, 0) - (c.length - 1) * pad) / 2; for (const n of c) { n.y = y; y += n.h + pad; } } };
  place();
  // Untangle: order each column by where its neighbours sit, sweeping right then left a few times.
  const centre = (n) => n.y + n.h / 2;
  const pull = (c, mine, other) => {
    const want = new Map();
    for (const n of c) {
      let sum = 0; let weight = 0;
      for (const l of links) if (l[mine] === n.i) { sum += centre(nodes[l[other]]) * l.value; weight += l.value; }
      want.set(n, weight ? sum / weight : centre(n));
    }
    c.sort((a, b) => want.get(a) - want.get(b) || a.i - b.i);
  };
  for (let pass = 0; pass < 4; pass++) {
    for (let d = 1; d <= depth; d++) pull(cols[d], 'to', 'from');
    place();
    for (let d = depth - 1; d >= 0; d--) pull(cols[d], 'from', 'to');
    place();
  }

  // Ribbons leave and arrive in the order of the far end, so they cross as little as possible.
  const outAt = nodes.map((n) => n.y); const inAt = nodes.map((n) => n.y);
  const startOf = new Map(); const endOf = new Map();
  for (const l of [...links].sort((a, b) => centre(nodes[a.to]) - centre(nodes[b.to]) || a.row - b.row)) { startOf.set(l, outAt[l.from]); outAt[l.from] += l.value * ky; }
  for (const l of [...links].sort((a, b) => centre(nodes[a.from]) - centre(nodes[b.from]) || a.row - b.row)) { endOf.set(l, inAt[l.to]); inAt[l.to] += l.value * ky; }

  const g = [];
  const marks = [];
  for (const l of links) {
    const t = Math.max(1, l.value * ky);
    const x0 = nodes[l.from].x + nw; const x1 = nodes[l.to].x;
    const xm = (x0 + x1) / 2;
    const a = startOf.get(l); const b = endOf.get(l);
    const d = `M${r1(x0)} ${r1(a)}C${r1(xm)} ${r1(a)} ${r1(xm)} ${r1(b)} ${r1(x1)} ${r1(b)}L${r1(x1)} ${r1(b + t)}C${r1(xm)} ${r1(b + t)} ${r1(xm)} ${r1(a + t)} ${r1(x0)} ${r1(a + t)}Z`;
    g.push({ op: 'path', d, fill: tok(own ? l.from : 0), opacity: 0.35, addr: l.addr });
    marks.push({ it: l, box: [x0, Math.min(a, b), x1 - x0, Math.abs(b - a) + t], pin: [xm, (a + b + t) / 2] });
  }
  const words = [];
  for (const c of cols) {
    let last = -Infinity;
    for (const n of c) {
      g.push({ op: 'rect', x: r1(n.x), y: r1(n.y), w: nw, h: r1(n.h), rx: 2, fill: tok(own ? n.i : 0) });
      const y = centre(n) + 4;
      if (y - last < 13) continue; // a name that would touch the one above it is left out
      last = y;
      const room = n.depth < depth ? Math.max(40, (R - L - nw) / depth - nw - 16) : endRoom - 8;
      const value = num(n.value);
      const name = fitText(n.name, FONT, Math.max(24, room - textWidth(value, FONT) - 6));
      const nameW = textWidth(name, FONT);
      words.push({ op: 'text', x: r1(n.x + nw + 6), y: r1(y), text: name, size: FONT, fill: 'ink' });
      words.push({ op: 'text', x: r1(n.x + nw + 6 + nameW + 5), y: r1(y), text: value, size: FONT, fill: 'muted' });
    }
  }
  ops.push({ op: 'group', cls: 'mp-sankey', ops: g, addr: layer.addr });
  ops.push({ op: 'group', cls: 'mp-text', ops: words });
  return { ops, width, height: Math.round(T + H + 14), hits: layerHits(layer, marks) };
}
