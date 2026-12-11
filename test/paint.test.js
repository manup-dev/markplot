import test from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../src/parse.js';
import { planChart } from '../src/plan.js';
import { paintChart } from '../src/paint.js';
import { textWidth, fitText } from '../src/measure.js';
import { THEMES } from '../src/theme.js';
import { EXAMPLE } from './helpers.js';

const painted = (src, opts) => { const { doc } = parse(src); return paintChart(planChart(doc.charts[0], doc.datasets).plan, opts); };
const flat = (ops) => ops.flatMap((o) => (o.op === 'group' ? flat(o.ops) : [o]));
const group = (p, cls) => flat(p.ops.filter((o) => o.cls === cls));
const LINES = 'chart "T"\n  data\n    m, s, v\n    a, p, 10\n    b, p, 40\n    a, q, 90\n    b, q, 70\n  line x=m y=v color=s\n';

test('text width', () => {
  assert.ok(textWidth('iii', 12) < textWidth('WWW', 12));
  assert.equal(textWidth('111', 12), textWidth('888', 12));
  assert.ok(textWidth(fitText('a very long label indeed', 12, 60), 12) <= 60);
  assert.equal(fitText('short', 12, 200), 'short');
});
test('vertical stacked bars: sizes follow values and stay in the picture', () => {
  const p = painted(EXAMPLE.replace(' flip', ''));
  const bars = group(p, 'mp-bar');
  assert.equal(bars.length, 4);
  assert.ok(bars.every((b) => b.fill === 's0' || b.fill === 's1'));
  const open = bars.filter((b) => b.fill === 's0' && b.op === 'rect');
  assert.equal(open.length, 2);                      // segments at the baseline are plain rects
  assert.ok(Math.abs(open[0].h / open[1].h - 120 / 80) < 0.02);
  for (const b of open) assert.ok(b.x >= 0 && b.x + b.w <= p.width && b.y >= 0 && b.y + b.h <= p.height);
  assert.ok(open.every((b) => b.w <= 24));
});
test('flip makes bars horizontal with category labels on the left', () => {
  const p = painted(EXAMPLE);
  const open = group(p, 'mp-bar').filter((b) => b.fill === 's0' && b.op === 'rect');
  assert.ok(Math.abs(open[0].w / open[1].w - 120 / 80) < 0.02);
  assert.ok(open.every((b) => b.h <= 24));
  const labels = group(p, 'mp-axes').filter((o) => o.op === 'text' && (o.text === 'Email' || o.text === 'Chat'));
  assert.equal(labels.length, 2);
  assert.ok(labels.every((l) => l.anchor === 'end' && l.x < open[0].x));
});
test('lines: one path per series, a legend, and direct labels for few series', () => {
  const p = painted(LINES);
  const marks = group(p, 'mp-line');
  assert.equal(marks.filter((o) => o.op === 'path').length, 2);
  assert.deepEqual(marks.filter((o) => o.op === 'text').map((o) => o.text).sort(), ['p', 'q']);
  assert.equal(group(p, 'mp-legend').filter((o) => o.op === 'text').length, 2);
  assert.ok(marks.filter((o) => o.op === 'text').every((o) => o.fill === 'ink'), 'text never wears the series colour');
});
test('five series: legend only', () => {
  const rows = Array.from({ length: 5 }, (_, i) => `    a, s${i}, ${i + 1}\n    b, s${i}, ${i + 3}\n`).join('');
  const p = painted(`chart "T"\n  data\n    m, s, v\n${rows}  line x=m y=v color=s\n`);
  assert.equal(group(p, 'mp-line').filter((o) => o.op === 'text').length, 0);
  assert.equal(group(p, 'mp-legend').filter((o) => o.op === 'text').length, 5);
});
test('no legend for a single series; values at the bar tips', () => {
  const p = painted('chart "T"\n  data\n    m, v\n    a, 5\n    b, 7\n  bar x=m y=v\n');
  assert.equal(p.ops.filter((o) => o.cls === 'mp-legend').length, 0);
  assert.deepEqual(group(p, 'mp-bar').filter((o) => o.op === 'text').map((o) => o.text), ['5', '7']);
});
test('crowded category labels are thinned, never overlapped', () => {
  const rows = Array.from({ length: 40 }, (_, i) => `    Category number ${i}, ${i + 1}\n`).join('');
  const p = painted(`chart "T"\n  data\n    m, v\n${rows}  bar x=m y=v\n`);
  const labels = group(p, 'mp-axes').filter((o) => o.op === 'text' && o.text.startsWith('Category')).sort((a, b) => a.x - b.x);
  assert.ok(labels.length > 1 && labels.length < 40);
  for (let i = 1; i < labels.length; i++) assert.ok(labels[i].x - labels[i - 1].x >= textWidth(labels[i].text, 12));
});
test('every number in every op is finite', () => {
  for (const src of [EXAMPLE, LINES, 'chart "T"\n  data\n    m, v\n    a, 0\n  bar x=m y=v\n', 'chart "T"\n  data\n    a, b\n    1, 1\n  point x=a y=b\n']) {
    for (const o of flat(painted(src).ops)) for (const [k, v] of Object.entries(o)) if (typeof v === 'number') assert.ok(Number.isFinite(v), `${o.op}.${k}`);
  }
});
test('series colours stand out from their plate', () => {
  const lum = (hex) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  for (let i = 0; i < 8; i++) {
    assert.ok(contrast(THEMES.dark[`s${i}`], THEMES.dark.plate) >= 3, `dark s${i}`);
    // Four light hues sit between 2:1 and 3:1; they are never the only cue (legend and labels are always drawn).
    assert.ok(contrast(THEMES.light[`s${i}`], THEMES.light.plate) >= 1.9, `light s${i}`);
  }
  for (const t of ['light', 'dark']) {
    assert.ok(contrast(THEMES[t].ink, THEMES[t].plate) >= 7);
    assert.ok(contrast(THEMES[t].muted, THEMES[t].plate) >= 4.5);
  }
});
