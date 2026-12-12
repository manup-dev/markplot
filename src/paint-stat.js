// Stat tiles: one number per tile, named, with how far it moved from an earlier value when there is one.
// The direction is drawn as a triangle and a sign, never as colour alone.
import { formatNumber, withUnit } from './scale.js';
import { fitText, textWidth } from './measure.js';
import { PAD, FONT, r1, paintHeader, layerHits } from './paint-parts.js';

export function paintStat(plan, { width = 640, sub = false } = {}) {
  const head = paintHeader(plan, width, { sub });
  const ops = [...head.ops];
  const layer = plan.layers[0];
  const items = layer.items;
  const unit = (it, v) => withUnit(formatNumber(v), it.pre === undefined ? layer.pre : it.pre, it.suf === undefined ? layer.suf : it.suf);
  const gap = 10;
  const room = width - 2 * PAD;
  const cols = Math.max(1, Math.min(items.length, sub ? 2 : 4, Math.floor((room + gap) / (140 + gap)) || 1));
  const w = (room - (cols - 1) * gap) / cols;
  const moved = items.some((it) => it.move !== undefined);
  const h = moved ? 92 : 70;
  const big = w >= 170 ? 26 : 22;
  const g = [];
  const marks = [];
  let y = head.top + 4;
  items.forEach((it, i) => {
    const k = i % cols;
    if (i && !k) y += h + gap;
    const x = PAD + k * (w + gap);
    g.push({ op: 'rect', x: r1(x) + 0.5, y: r1(y) + 0.5, w: r1(w) - 1, h: h - 1, rx: 8, fill: 'none', stroke: 'axis', addr: it.addr });
    g.push({ op: 'text', x: r1(x) + 14, y: y + 24, text: fitText(it.x === '' ? plan.y.label || '' : it.x, FONT, w - 28), size: FONT, fill: 'muted' });
    g.push({ op: 'text', x: r1(x) + 14, y: y + 54, text: fitText(unit(it, it.value), big, w - 28, true), size: big, fill: 'ink', bold: true });
    if (it.move !== undefined) {
      const tx = r1(x) + 14; const ty = y + 76;
      const up = it.move > 0; const flat = it.move === 0;
      if (flat) g.push({ op: 'line', x1: tx, y1: ty - 4, x2: tx + 10, y2: ty - 4, stroke: 'ink', width: 2 });
      else g.push({ op: 'path', d: up ? `M${tx} ${ty}L${tx + 5} ${ty - 8}L${tx + 10} ${ty}Z` : `M${tx} ${ty - 8}L${tx + 5} ${ty}L${tx + 10} ${ty - 8}Z`, fill: 'ink' });
      const pct = `${up ? '+' : ''}${formatNumber(it.move)}%`;
      g.push({ op: 'text', x: tx + 15, y: ty, text: pct, size: FONT, fill: 'ink', bold: true });
      // "from $41K" when there is room for it, the earlier value alone in a narrow tile.
      const room = Math.max(0, w - 49 - textWidth(pct, FONT, true));
      const was = unit(it, it.prev);
      g.push({ op: 'text', x: tx + 15 + textWidth(pct, FONT, true) + 6, y: ty, text: textWidth(`from ${was}`, FONT) <= room ? `from ${was}` : fitText(was, FONT, room), size: FONT, fill: 'muted' });
    }
    marks.push({ it, box: [x, y, w, h], pin: [x + w - 14, y + 14] });
  });
  ops.push({ op: 'group', cls: 'mp-stat', ops: g, addr: layer.addr });
  return { ops, width, height: Math.round(y + h + 14), hits: layerHits(layer, marks) };
}
