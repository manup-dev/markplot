// A plan to drawing ops. No markup here: ops are plain objects, colours are tokens.
import { linearScale, bandScale, formatNumber, formatDate, withUnit } from './scale.js';
import { textWidth, fitText } from './measure.js';
import { PAD, FONT, r1, tok, paintHeader, bandLabel, layerHits } from './paint-parts.js';
import { paintNotes } from './paint-notes.js';

export function paintError(message, { width = 640 } = {}) {
  const ops = [{ op: 'rect', x: 8.5, y: 8.5, w: width - 17, h: 79, rx: 6, fill: 'none', stroke: 'axis', dash: '4 4' }];
  const words = String(message || 'This chart could not be drawn.').split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    if (cur && textWidth(`${cur} ${w}`, FONT) > width - 56) { lines.push(cur); cur = w; } else cur = cur ? `${cur} ${w}` : w;
  }
  if (cur) lines.push(cur);
  lines.slice(0, 3).forEach((l, i) => ops.push({ op: 'text', x: 24, y: 36 + i * 17, text: fitText(l, FONT, width - 48), size: FONT, fill: 'muted' }));
  return { ops, width, height: 96 };
}

// Path commands from the current point through pts[1..]. pts are [along, value] pairs in screen units.
function segments(pts, curve, P) {
  let d = '';
  if (curve === 'step') {
    for (let i = 1; i < pts.length; i++) {
      const mid = (pts[i - 1][0] + pts[i][0]) / 2;
      d += `L${P(mid, pts[i - 1][1])}L${P(mid, pts[i][1])}L${P(pts[i][0], pts[i][1])}`;
    }
    return d;
  }
  const n = pts.length;
  if (curve === 'smooth' && n > 2 && pts.every((p, i) => i === 0 || p[0] !== pts[i - 1][0])) {
    // Monotone cubic: the curve never overshoots the values it passes through.
    const s = [];
    for (let i = 0; i < n - 1; i++) s.push((pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]));
    const m = [s[0]];
    for (let i = 1; i < n - 1; i++) {
      if (s[i - 1] * s[i] <= 0) m.push(0);
      else {
        const avg = (s[i - 1] + s[i]) / 2;
        const cap = 3 * Math.min(Math.abs(s[i - 1]), Math.abs(s[i]));
        m.push(Math.sign(avg) * Math.min(Math.abs(avg), cap));
      }
    }
    m.push(s[n - 2]);
    for (let i = 0; i < n - 1; i++) {
      const h = (pts[i + 1][0] - pts[i][0]) / 3;
      d += `C${P(pts[i][0] + h, pts[i][1] + m[i] * h)} ${P(pts[i + 1][0] - h, pts[i + 1][1] - m[i + 1] * h)} ${P(pts[i + 1][0], pts[i + 1][1])}`;
    }
    return d;
  }
  for (let i = 1; i < n; i++) d += `L${P(pts[i][0], pts[i][1])}`;
  return d;
}

export function paintChart(plan, { width = 640, height, sub = false } = {}) {
  const ops = [];
  const { x, y, flip } = plan;
  const bare = !!plan.bare;
  const nSeries = plan.series.length;
  const band = x.kind === 'band';
  const keys = band ? x.keys : [];

  // ---- header: title and legend
  let top = PAD;
  let legend = [];
  if (!bare) {
    const head = paintHeader(plan, width, { sub, legend: !sub });
    ops.push(...head.ops);
    top = head.top;
    legend = head.legend;
  }

  // ---- value axis text
  const maxAbs = Math.max(Math.abs(y.domain[0]), Math.abs(y.domain[1]));
  const step = y.ticks.length > 1 ? Math.abs(y.ticks[1] - y.ticks[0]) : 0;
  const valText = (v) => withUnit(y.log ? (maxAbs >= 1e6 ? formatNumber(v) : formatNumber(v, 0)) : formatNumber(v, maxAbs, step), y.pre, y.percent ? '%' : y.suf);
  const tickTexts = y.ticks.map(valText);
  const tickW = Math.max(0, ...tickTexts.map((t) => textWidth(t, FONT)));
  const yLabel = sub ? '' : y.label;

  // ---- category axis labels
  let catTicks; // [{ at: key or number, text }]
  if (band) catTicks = keys.map((k, i) => ({ at: k, text: bandLabel(k, i, x.type, x.grain) }));
  else if (x.kind === 'time') catTicks = x.ticks.map((t, i) => ({ at: t, text: formatDate(t, x.unit, i === 0 || (x.unit === 'month' && new Date(t).getUTCMonth() === 0)) }));
  else {
    const xm = Math.max(Math.abs(x.domain[0]), Math.abs(x.domain[1]));
    const xs = x.ticks.length > 1 ? Math.abs(x.ticks[1] - x.ticks[0]) : 0;
    catTicks = x.ticks.map((t) => ({ at: t, text: formatNumber(t, xm, xs) }));
  }

  // ---- which extras are on
  const barLayers = plan.layers.filter((l) => l.mark === 'bar');
  const lineLayers = plan.layers.filter((l) => l.mark === 'line' || l.mark === 'area');
  const waterfall = barLayers.find((l) => l.waterfall);
  const slots = band ? keys.length : barLayers.length ? barLayers[0].items.length : 0;
  const tipLabels = !bare && !sub && slots <= (waterfall ? 14 : 12) && barLayers.length === 1 && plan.layers.length === 1
    && (waterfall || (nSeries <= 1 && barLayers[0].position === 'none' && !barLayers[0].range));
  const endLabels = !bare && !sub && !flip && nSeries >= 2 && nSeries <= 4 && lineLayers.length > 0;
  const endW = endLabels ? Math.min(110, Math.max(...plan.series.map((s) => textWidth(s.name, FONT)))) + 12 : 0;
  const refs = bare ? [] : plan.refs.filter((r) => r.value >= y.domain[0] && r.value <= y.domain[1]);
  const refText = (r) => fitText(r.label ? `${r.label} ${valText(r.value)}` : valText(r.value), FONT, 130);
  const refW = refs.length && !flip ? Math.max(...refs.map((r) => textWidth(refText(r), FONT))) + 8 : 0;
  const signed = waterfall || (barLayers[0] && barLayers[0].delta);
  const tipText = (it) => { const t = valText(it.value); return signed && !it.total && it.value >= 0 ? withUnit(`+${formatNumber(it.value, maxAbs, step)}`, y.pre, y.suf) : t; };
  const notes = bare ? [] : plan.notes || [];
  const noteRoom = !flip && notes.some((n) => n.kind === 'callout') ? 18 : 0;

  // ---- plot box
  const dodgeN = plan.layers.some((l) => l.position === 'dodge') ? Math.max(1, nSeries) : 1;
  let L; let R; let T; let B; let H; let noteClear = 0;
  if (bare) {
    H = height || 56; L = 6; R = width - 8; T = 8; B = H - 8;
  } else if (!flip) {
    L = PAD + tickW + 8;
    R = width - PAD - Math.max(endW, refW);
    T = top + (tipLabels ? 20 : 10) + (yLabel ? 14 : 0) + noteRoom;
    H = height || 320;
    B = H - 30;
    if (B - T < 60) { H = T + 60 + 30; B = H - 30; }
  } else {
    const catW = Math.min(180, Math.max(0, ...catTicks.map((t) => textWidth(t.text, FONT))));
    const tipW = tipLabels ? Math.max(...barLayers[0].items.map((it) => textWidth(tipText(it), FONT))) + 8 : 0;
    L = PAD + catW + 8;
    const calloutW = Math.max(0, ...notes.filter((q) => q.kind === 'callout').map((q) => Math.min(140, textWidth(q.label || q.text, FONT, true)) + 14));
    noteClear = calloutW ? tipW : 0;
    R = width - PAD - Math.max(tipW, textWidth(tickTexts[tickTexts.length - 1] || '', FONT) / 2) - calloutW;
    T = top + 8 + (refs.length ? 14 : 0);
    const slot = Math.max(34, dodgeN * 16 + 14);
    const foot = yLabel ? 46 : 30;
    H = height || (band ? T + keys.length * slot + foot : 320);
    B = H - foot;
  }
  if (R - L < 40) R = L + 40;

  const cRange = flip ? [T, B] : [L, R];
  const vRange = flip ? [L, R] : [B, T];
  const clampV = (v) => Math.min(Math.max(v, y.domain[0]), y.domain[1]);
  const lin = linearScale(y.log ? [Math.log10(y.domain[0]), Math.log10(y.domain[1])] : y.domain, vRange);
  const val = (v) => (y.log ? lin(Math.log10(clampV(v))) : lin(v));
  const bs = band ? bandScale(keys, cRange, 0.2) : null;
  const inset = x.kind === 'time' ? 6 : 0;
  const xs = band ? null : linearScale(x.domain, [cRange[0] + inset, cRange[1] - inset]);
  const cat = (k) => (band ? bs.center(k) : xs(k));
  const pt = (c, v) => (flip ? [v, c] : [c, v]);
  const P = (c, v) => { const [px, py] = pt(c, v); return `${r1(px)} ${r1(py)}`; };

  // ---- grid, baseline and value ticks
  if (!bare) {
    const grid = [];
    y.ticks.forEach((t, i) => {
      const v = r1(val(t));
      if (flip) {
        grid.push({ op: 'line', x1: v, y1: T, x2: v, y2: B, stroke: 'grid' });
        grid.push({ op: 'text', x: v, y: B + 16, text: tickTexts[i], size: FONT, fill: 'muted', anchor: 'middle' });
      } else {
        grid.push({ op: 'line', x1: L, y1: v, x2: R, y2: v, stroke: 'grid' });
        grid.push({ op: 'text', x: L - 8, y: v + 4, text: tickTexts[i], size: FONT, fill: 'muted', anchor: 'end' });
      }
    });
    const baseAt = y.domain[0] <= 0 && y.domain[1] >= 0 ? 0 : y.domain[0];
    const bv = r1(val(baseAt));
    grid.push(flip ? { op: 'line', x1: bv, y1: T, x2: bv, y2: B, stroke: 'axis' } : { op: 'line', x1: L, y1: bv, x2: R, y2: bv, stroke: 'axis' });
    if (yLabel) {
      if (flip) grid.push({ op: 'text', x: (L + R) / 2, y: B + 34, text: fitText(yLabel, FONT, R - L), size: FONT, fill: 'muted', anchor: 'middle' });
      else grid.push({ op: 'text', x: PAD, y: T - noteRoom - (tipLabels ? 16 : 10), text: fitText(yLabel, FONT, width - 2 * PAD), size: FONT, fill: 'muted' });
    }

    // ---- category ticks
    if (flip) {
      const maxW = L - PAD - 8;
      const stepPx = band ? bs.step : 20;
      const every = Math.max(1, Math.ceil(16 / Math.max(1, stepPx)));
      catTicks.forEach((t, i) => {
        if (i % every) return;
        grid.push({ op: 'text', x: L - 8, y: r1(cat(t.at)) + 4, text: fitText(t.text, FONT, maxW), size: FONT, fill: 'muted', anchor: 'end' });
      });
    } else {
      const widest = Math.max(0, ...catTicks.map((t) => textWidth(t.text, FONT)));
      const stepPx = catTicks.length > 1 ? Math.abs(cat(catTicks[1].at) - cat(catTicks[0].at)) : R - L;
      const capped = Math.min(widest, 120);
      let every = Math.max(1, Math.ceil((capped + 10) / Math.max(1, stepPx)));
      let maxW = 120;
      // Named categories are shortened before any is dropped: a missing name is worse than a clipped one.
      if (band && x.type === 'category' && every > 1 && stepPx >= 44) { every = 1; maxW = stepPx - 6; }
      catTicks.forEach((t, i) => {
        if (i % every) return;
        const cx = r1(cat(t.at));
        const text = fitText(t.text, FONT, maxW);
        const w = textWidth(text, FONT);
        const anchor = cx - w / 2 < 2 ? 'start' : cx + w / 2 > width - 2 ? 'end' : 'middle';
        grid.push({ op: 'text', x: anchor === 'start' ? Math.max(2, cx - w / 2) : anchor === 'end' ? width - 2 : cx, y: B + 18, text, size: FONT, fill: 'muted', anchor });
      });
    }
    ops.push({ op: 'group', cls: 'mp-axes', ops: grid });
  }
  const underAt = ops.length; // shaded ranges go here: over the grid, behind the marks

  // ---- marks
  const roundedBar = (c0, c1, vb, vt, round) => {
    const len = Math.abs(vt - vb);
    const th = Math.abs(c1 - c0);
    const r = round ? Math.min(4, th / 2, len) : 0;
    if (r < 0.5) {
      const [xa, ya] = pt(c0, vb); const [xb, yb] = pt(c1, vt);
      return { op: 'rect', x: r1(Math.min(xa, xb)), y: r1(Math.min(ya, yb)), w: r1(Math.abs(xb - xa)), h: r1(Math.abs(yb - ya)) };
    }
    const s = vt > vb ? 1 : -1;
    const d = `M${P(c0, vb)}L${P(c0, vt - s * r)}Q${P(c0, vt)} ${P(c0 + r, vt)}L${P(c1 - r, vt)}Q${P(c1, vt)} ${P(c1, vt - s * r)}L${P(c1, vb)}Z`;
    return { op: 'path', d };
  };
  // where a mark sits inside its slot when series stand side by side
  const slotOf = (it, n, th) => cat(it.x) + (n > 1 ? (it.series - (n - 1) / 2) * (th + 2) : 0);

  const sizeOf = (it) => r1(3 + 15 * Math.sqrt(Math.max(0, it.size) / plan.size.max));
  const radius = new Map(); // data row → drawn radius, so a text mark can step clear of its bubble
  if (plan.size && plan.size.max > 0) for (const l of plan.layers) if (l.sized) for (const it of l.items) radius.set(it.row, sizeOf(it));

  const hits = [];
  const boxOf = (c0, v0, c1, v1) => { const [xa, ya] = pt(c0, v0); const [xb, yb] = pt(c1, v1); return [Math.min(xa, xb), Math.min(ya, yb), Math.abs(xb - xa), Math.abs(yb - ya)]; };
  const seriesAddr = (layer, s) => (layer.seriesAddr && layer.seriesAddr.has(s) ? layer.seriesAddr.get(s).address : layer.addr);

  for (const layer of plan.layers) {
    const g = [];
    const marks = [];
    if (layer.mark === 'bar') {
      const stacked = layer.position === 'stack' || layer.position === 'percent';
      const n = layer.position === 'dodge' ? Math.max(1, nSeries) : 1;
      const th = band ? (n > 1 ? Math.max(2, Math.min(24, bs.width / n - 2)) : Math.min(24, bs.width)) : 0;
      // outermost segment of each stack gets the rounded end
      const tip = new Map();
      if (stacked) for (const it of layer.items) {
        const k = `${it.x}\u0000${it.y1 >= it.y0 ? '+' : '-'}`;
        if (!tip.has(k) || Math.abs(it.y1) > Math.abs(tip.get(k).y1)) tip.set(k, it);
      }
      let prev = null;
      for (const it of layer.items) {
        let c0; let c1;
        if (band) { const mid = slotOf(it, n, th); c0 = mid - th / 2; c1 = mid + th / 2; } else {
          c0 = xs(it.x0); c1 = xs(it.x1);
          if (Math.abs(c1 - c0) > 4) { c0 += c1 > c0 ? 1 : -1; c1 -= c1 > c0 ? 1 : -1; }
        }
        const mid = (c0 + c1) / 2;
        if (layer.waterfall && prev) {
          const v = r1(val(clampV(prev.y1)));
          const [xa, ya] = pt(prev.c1, v); const [xb, yb] = pt(c0, v);
          g.push({ op: 'line', x1: r1(xa), y1: r1(ya), x2: r1(xb), y2: r1(yb), stroke: 'axis' });
        }
        prev = { y1: it.y1, c1 };
        if (it.y1 === it.y0) continue;
        let vb = val(clampV(it.y0)); const vt = val(clampV(it.y1));
        if (stacked && it.y0 !== 0 && Math.abs(vt - vb) > 3) vb += vt > vb ? 2 : -2; // surface gap between segments
        if (Math.abs(vt - vb) < 0.3) continue;
        const round = !stacked || tip.get(`${it.x}\u0000${it.y1 >= it.y0 ? '+' : '-'}`) === it;
        g.push({ ...roundedBar(c0, c1, vb, vt, round), fill: tok(it.series), addr: it.addr });
        marks.push({ it, box: boxOf(c0, vb, c1, vt), pin: pt(mid, vt) });
        if (tipLabels) {
          const text = tipText(it);
          const up = it.y1 >= it.y0;
          if (flip) g.push({ op: 'text', x: r1(vt) + (up ? 6 : -6), y: r1(mid) + 4, text, size: FONT, fill: 'ink', anchor: up ? 'start' : 'end' });
          else g.push({ op: 'text', x: r1(mid), y: r1(vt) + (up ? -6 : 14), text, size: FONT, fill: 'ink', anchor: 'middle' });
        }
      }
    } else if (layer.mark === 'point') {
      const sized = layer.sized && plan.size && plan.size.max > 0;
      const items = sized ? [...layer.items].sort((a, b) => b.size - a.size) : layer.items; // small on top of large
      for (const it of items) {
        const [px, py] = pt(cat(it.x), val(clampV(it.y1)));
        const o = { op: 'circle', cx: r1(px), cy: r1(py), r: 4, fill: tok(it.series), stroke: 'plate', width: 1.5, addr: it.addr };
        if (sized) { o.r = sizeOf(it); o.opacity = 0.7; }
        marks.push({ it, box: [px - o.r, py - o.r, 2 * o.r, 2 * o.r], pin: [px, py] });
        g.push(o);
      }
    } else if (layer.mark === 'rule') {
      for (const it of layer.items) {
        const c = cat(it.x);
        const [xa, ya] = pt(c, val(clampV(it.y0))); const [xb, yb] = pt(c, val(clampV(it.y1)));
        g.push({ op: 'line', x1: r1(xa), y1: r1(ya), x2: r1(xb), y2: r1(yb), stroke: layer.neutral ? 'axis' : tok(it.series), width: 2, addr: it.addr });
        marks.push({ it, box: boxOf(c - 3, val(clampV(it.y0)), c + 3, val(clampV(it.y1))), pin: [xb, yb] });
      }
    } else if (layer.mark === 'text') {
      for (const it of layer.items) {
        const [px, py] = pt(cat(it.x), val(clampV(it.y1)));
        const off = (radius.get(it.row) || 4) + 4; // clear of the point it names
        const words = fitText(it.label, FONT, 140);
        const tw = textWidth(words, FONT);
        marks.push({ it, box: flip ? [px + off, py - 8, tw, 14] : [px - tw / 2, py - off - 11, tw, 14], pin: [px, py] });
        g.push(flip ? { op: 'text', x: r1(px) + off, y: r1(py) + 4, text: fitText(it.label, FONT, 140), size: FONT, fill: 'ink' }
          : { op: 'text', x: r1(px), y: r1(py) - off, text: fitText(it.label, FONT, 140), size: FONT, fill: 'ink', anchor: 'middle' });
      }
    } else if (layer.mark === 'box') {
      const n = layer.position === 'dodge' ? Math.max(1, nSeries) : 1;
      const th = n > 1 ? Math.max(4, Math.min(24, bs.width / n - 2)) : Math.min(28, bs.width);
      const seg = (c0, v0, c1, v1, extra) => {
        const [xa, ya] = pt(c0, v0); const [xb, yb] = pt(c1, v1);
        return { op: 'line', x1: r1(xa), y1: r1(ya), x2: r1(xb), y2: r1(yb), ...extra };
      };
      for (const it of layer.items) {
        const b = it.box;
        const mid = slotOf(it, n, th);
        const c = tok(it.series);
        const q1 = val(clampV(b.q1)); const q3 = val(clampV(b.q3));
        g.push(seg(mid, val(clampV(b.lo)), mid, q1, { stroke: c, width: 1.5 }));
        g.push(seg(mid, q3, mid, val(clampV(b.hi)), { stroke: c, width: 1.5 }));
        const [xa, ya] = pt(mid - th / 2, q1); const [xb, yb] = pt(mid + th / 2, q3);
        const box = { op: 'rect', x: r1(Math.min(xa, xb)), y: r1(Math.min(ya, yb)), w: r1(Math.abs(xb - xa)), h: r1(Math.abs(yb - ya)), rx: 2 };
        g.push({ ...box, fill: c, opacity: 0.25, addr: it.addr });
        marks.push({ it, box: boxOf(mid - th / 2, val(clampV(b.lo)), mid + th / 2, val(clampV(b.hi))), pin: pt(mid, val(clampV(b.med))) });
        g.push({ ...box, fill: 'none', stroke: c });
        const med = val(clampV(b.med));
        g.push(seg(mid - th / 2, med, mid + th / 2, med, { stroke: c, width: 2.5 }));
        for (const o of b.outliers) {
          const [px, py] = pt(mid, val(clampV(o)));
          g.push({ op: 'circle', cx: r1(px), cy: r1(py), r: 2.5, fill: 'none', stroke: c, width: 1.5 });
        }
      }
    } else {
      const bySeries = new Map();
      for (const it of layer.items) { if (!bySeries.has(it.series)) bySeries.set(it.series, []); bySeries.get(it.series).push(it); }
      const ends = [];
      const stacked = layer.position !== 'none' || layer.range;
      const floor = Math.max(y.domain[0], Math.min(0, y.domain[1]));
      for (const [s, items] of bySeries) {
        const upper = items.map((it) => [cat(it.x), val(clampV(it.y1))]);
        for (const it of items) {
          const c = cat(it.x); const v1 = val(clampV(it.y1));
          marks.push({ it, box: layer.range ? boxOf(c - 4, val(clampV(it.y0)), c + 4, v1) : boxOf(c - 6, v1 - 6, c + 6, v1 + 6), pin: pt(c, v1) });
        }
        const topLine = `M${P(upper[0][0], upper[0][1])}${segments(upper, layer.curve, P)}`;
        if (layer.mark === 'area' && items.length > 1) {
          const lower = items.map((it) => [cat(it.x), val(clampV(stacked ? it.y0 : floor))]).reverse();
          const d = `${topLine}L${P(lower[0][0], lower[0][1])}${segments(lower, stacked ? layer.curve : null, P)}`;
          g.push({ op: 'path', d: `${d}Z`, fill: tok(s), opacity: layer.range ? 0.2 : stacked ? 0.3 : 0.12, addr: layer.mark === 'area' ? seriesAddr(layer, s) : undefined });
        }
        if (layer.range) continue; // a band between two columns has no single line to draw
        if (items.length > 1) g.push({ op: 'path', d: topLine, fill: 'none', stroke: tok(s), width: bare ? 1.5 : 2, addr: layer.mark === 'line' ? seriesAddr(layer, s) : undefined });
        const last = items[items.length - 1];
        const [ex, ey] = pt(cat(last.x), val(clampV(last.y1)));
        if (items.length === 1 || layer.mark === 'line') g.push({ op: 'circle', cx: r1(ex), cy: r1(ey), r: bare ? 3 : 4, fill: tok(s), stroke: 'plate', width: bare ? 1.5 : 2 });
        ends.push({ s, x: ex, y: ey });
      }
      if (endLabels && layer === lineLayers[lineLayers.length - 1]) {
        ends.sort((a, b) => a.y - b.y);
        const clear = ends.every((e, i) => i === 0 || e.y - ends[i - 1].y >= 14);
        if (clear) for (const e of ends) g.push({ op: 'text', x: r1(e.x) + 10, y: r1(e.y) + 4, text: fitText(plan.series[e.s].name, FONT, endW - 11), size: FONT, fill: 'ink' });
      }
    }
    ops.push({ op: 'group', cls: `mp-${layer.mark}`, ops: g, addr: layer.addr });
    hits.push(...layerHits(layer, marks));
  }

  // ---- reference lines: dashed, across the plot, named in the margin
  if (refs.length) {
    const g = [];
    for (const ref of refs) {
      const v = r1(val(ref.value));
      hits.push({ address: ref.addr, kind: 'ref', parent: plan.id, box: flip ? [v - 4, T, 8, B - T] : [L, v - 4, R - L, 8], pin: flip ? [v, T] : [R, v], label: refText(ref), value: ref.value, text: valText(ref.value), line: ref.line });
      if (flip) {
        g.push({ op: 'line', x1: v, y1: T, x2: v, y2: B, stroke: 'muted', width: 1.5, dash: '5 4', addr: ref.addr });
        g.push({ op: 'text', x: v, y: T - 6, text: refText(ref), size: FONT, fill: 'muted', anchor: 'middle' });
      } else {
        g.push({ op: 'line', x1: L, y1: v, x2: R, y2: v, stroke: 'muted', width: 1.5, dash: '5 4', addr: ref.addr });
        g.push({ op: 'text', x: R + 6, y: v + 4, text: refText(ref), size: FONT, fill: 'muted' });
      }
    }
    ops.push({ op: 'group', cls: 'mp-rule', ops: g });
  }
  if (notes.length) {
    const drawn = paintNotes({ ...plan, notes }, { pt, cat, val, clampV, L, R, T, B, flip, width, clear: noteClear, half: band ? bs.step / 2 : 0 });
    if (drawn.ops.length) ops.push({ op: 'group', cls: 'mp-note', ops: drawn.ops });
    if (drawn.under.length) ops.splice(underAt, 0, { op: 'group', cls: 'mp-band', ops: drawn.under });
    hits.push(...drawn.hits);
  }
  // Where the plot is and how x runs across it, so a page can turn a pointer position back into data.
  const frames = bare ? [] : [{
    chart: plan.id, box: [L, T, R - L, B - T].map(r1), flip: !!flip, zoomed: !!plan.zoomed,
    hover: plan.layers.every((l) => l.mark === 'point' || l.mark === 'text') ? 'point' : 'x',
    x: band ? { field: x.field, kind: 'band', keys, from: cRange[0], to: cRange[1] }
      : { field: x.field, kind: x.binned ? 'bins' : x.kind, grain: x.grain, domain: x.domain, from: cRange[0] + inset, to: cRange[1] - inset },
  }];
  return { ops, width, height: Math.round(H), hits, frames, legend };
}
