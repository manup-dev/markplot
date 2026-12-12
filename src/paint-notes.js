// Trend lines and callouts, drawn over the marks of a chart with axes.
// `c` is the painter's own geometry: pt, cat, val, clampV, the plot box and the flip flag.
import { textWidth, fitText } from './measure.js';
import { FONT, r1, tok } from './paint-parts.js';

export function paintNotes(plan, c) {
  const { pt, cat, val, clampV, L, R, T, B, flip, width, clear = 0 } = c;
  const ops = [];
  const hits = [];
  const inPlot = (x, y) => x >= L - 1 && x <= R + 1 && y >= T - 1 && y <= B + 1;
  const hit = (n, box, pin) => hits.push({ address: n.addr, kind: 'note', parent: plan.id, box: box.map(r1), pin: pin.map(r1), label: n.label ? `${n.label}: ${n.text}` : n.text, value: n.value, text: n.text, line: n.line });

  for (const n of plan.notes) {
    if (n.kind !== 'trend') continue;
    const [xa, ya] = pt(cat(n.ax), val(clampV(n.ay)));
    const [xb, yb] = pt(cat(n.bx), val(clampV(n.by)));
    ops.push({ op: 'line', x1: r1(xa), y1: r1(ya), x2: r1(xb), y2: r1(yb), stroke: n.series >= 0 ? tok(n.series) : 'ink', width: 1.5, dash: '6 4', addr: n.addr });
    hit(n, [Math.min(xa, xb) - 3, Math.min(ya, yb) - 3, Math.abs(xb - xa) + 6, Math.abs(yb - ya) + 6], [xb, yb]);
  }

  // Callouts: a ring on the point and its words above it. Words that would touch step up a line.
  const placed = [];
  const callouts = plan.notes.filter((n) => n.kind === 'callout').map((n) => ({ n, at: pt(cat(n.x), val(clampV(n.y))) }))
    .filter((q) => inPlot(q.at[0], q.at[1])).sort((a, b) => a.at[0] - b.at[0] || a.at[1] - b.at[1]);
  for (const { n, at: [px, py] } of callouts) {
    const words = fitText(n.label || n.text, FONT, flip ? 140 : 180);
    const tw = textWidth(words, FONT, true);
    let box = null;
    let anchor = 'middle'; let tx = px;
    if (flip) {
      anchor = px + 12 + clear + tw > width - 4 ? 'end' : undefined;
      tx = anchor ? px - 12 : px + 12 + clear;
      box = [anchor ? tx - tw : tx, py - 8, tw, 14];
    } else {
      tx = Math.min(Math.max(px, 10 + tw / 2), width - 10 - tw / 2);
      // In a dip the line climbs away on both sides, so the clear space is underneath.
      if (n.dip && py + 30 <= B) box = [tx - tw / 2, py + 12, tw, 14];
      for (let level = 0; level < 4 && !box; level++) {
        const top = py - 26 - level * 15;
        const b = [tx - tw / 2, top, tw, 14];
        if (top >= T - 18 && !placed.some((q) => b[0] < q[0] + q[2] + 6 && q[0] < b[0] + b[2] + 6 && b[1] < q[1] + q[3] && q[1] < b[1] + b[3])) box = b;
      }
      if (!box) box = [tx - tw / 2, py + 12, tw, 14]; // no room above: write it under the point
    }
    placed.push(box);
    const g = [];
    if (!flip) {
      const above = box[1] < py;
      g.push({ op: 'line', x1: r1(px), y1: r1(above ? py - 7 : py + 7), x2: r1(px), y2: r1(above ? box[1] + 15 : box[1] - 1), stroke: 'muted' });
    }
    g.push({ op: 'circle', cx: r1(px), cy: r1(py), r: 6, fill: 'none', stroke: 'ink', width: 1.5, addr: n.addr });
    g.push({ op: 'text', x: r1(tx), y: r1(box[1] + 11), text: words, size: FONT, fill: 'ink', bold: true, anchor });
    ops.push(...g);
    const x0 = Math.min(box[0], px - 6); const y0 = Math.min(box[1], py - 6);
    hit(n, [x0, y0, Math.max(box[0] + box[2], px + 6) - x0, Math.max(box[1] + box[3], py + 6) - y0], [px, py]);
  }
  return { ops, hits };
}
