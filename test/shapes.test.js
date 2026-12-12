import test from 'node:test';
import assert from 'node:assert/strict';
import { render, parse, planChart, resolve, makeAnchor } from '../src/index.js';
import { squarify } from '../src/paint-treemap.js';
import { fitLine } from '../src/annotate.js';
import { audit } from './helpers.js';

const plan = (src) => { const { doc } = parse(src); return planChart(doc.charts[0], doc.datasets); };
const codes = (r) => r.diagnostics.map((d) => `${d.severity}:${d.code}`);
const D = (rows) => `  data\n${rows.map((r) => `    ${r}`).join('\n')}\n`;
const WEEKS = D(['w, g, v', '2026-01-05, a, 100', '2026-01-12, a, 120', '2026-01-19, a, 90', '2026-01-26, a, 135', '2026-01-05, b, 50', '2026-01-12, b, 50', '2026-01-19, b, 0', '2026-01-26, b, 20']);
const entry = (r, address) => r.anchors.entries.find((e) => e.address === address);

test('change() and growth() compare each value with the one before it, per series', () => {
  let p = plan(`chart "T"\n${WEEKS}  bar x=w y=change(v) color=g dodge\n`).plan;
  assert.deepEqual(p.layers[0].items.map((i) => [i.x, i.series, i.value]), [['2026-01-12', 0, 20], ['2026-01-12', 1, 0], ['2026-01-19', 0, -30], ['2026-01-19', 1, -50], ['2026-01-26', 0, 45], ['2026-01-26', 1, 20]]);
  assert.deepEqual([p.x.keys.length, p.y.label, p.y.unit], [3, 'Change in v', '']); // the first week has nothing before it
  p = plan(`chart "T"\n${WEEKS}  line x=w y=growth(v) color=g\n`).plan;
  // b goes 50, 50, 0, 20: growth from zero is not a number, so that point is left out
  assert.deepEqual(p.layers[0].items.map((i) => [i.series, i.value]), [[0, 20], [1, 0], [0, -25], [1, -100], [0, 50]]);
  assert.deepEqual([p.y.label, p.y.unit], ['Change in v (%)', '%']);
  p = plan(`chart "T"\n${WEEKS}  bar x=w y=pct_change(v,2) color=g\n`).plan;
  assert.deepEqual(p.layers[0].items.filter((i) => i.series === 0).map((i) => [i.x, i.value]), [['2026-01-19', -10], ['2026-01-26', 12.5]]);
  const r = render(`chart "T"\n${D(['w, v', 'a, 100', 'b, 150'])}  bar x=w y=growth(v)\n`);
  assert.deepEqual(r.charts[0].table, { columns: ['w', 'change in v (%)'], rows: [['b', '+50%']], more: 0 });
  assert.equal(entry(r, 't/bar?w=b').label, 'b: +50%');
  assert.ok(r.svg.includes('>+50%<'));
  assert.deepEqual(codes(plan(`chart "T"\n${WEEKS}  box x=g y=change(v)\n`)), ['error:illegal_stat']);
  assert.deepEqual(codes(plan(`chart "T"\n${D(['w, v', 'a, 1'])}  bar x=w y=change(v)\n`)), ['warn:missing_data', 'error:missing_data']);
  assert.deepEqual(parse(`chart "T"\n${WEEKS}  bar x=w y=nope(v)\n`).diagnostics.map((d) => d.code), ['bad_value']);
});

test('funnel keeps the order written and says what share made each step', () => {
  const src = `chart "F"\n${D(['s, n', 'Visit, 1000', 'Sign up, 400', 'Pay, 100', 'Pay, 100'])}  funnel x=s y=n\n`;
  const r = plan(src);
  assert.deepEqual(codes(r), ['noted:implicit_sum']);
  assert.deepEqual([r.plan.form, r.plan.shape], ['funnel', 'funnel']);
  assert.deepEqual(r.plan.layers[0].items.map((i) => [i.x, i.value, i.step]), [['Visit', 1000, undefined], ['Sign up', 400, '40%'], ['Pay', 200, '50%']]);
  const out = render(src, { width: 560 });
  assert.deepEqual(audit(out.svg), []);
  assert.equal(entry(out, 'f/funnel?s=Pay').label, 'Pay: 200 (50% of Sign up)');
  const boxes = ['Visit', 'Sign%20up', 'Pay'].map((k) => entry(out, `f/funnel?s=${k}`).box);
  assert.ok(boxes[0][2] > boxes[1][2] && boxes[1][2] > boxes[2][2]);
  assert.ok(Math.abs(boxes[1][2] / boxes[0][2] - 0.4) < 0.01);
  assert.ok(boxes.every((b) => Math.abs(b[0] + b[2] / 2 - (boxes[0][0] + boxes[0][2] / 2)) < 0.2)); // centred
  assert.match(out.svg, /<desc>Funnel chart of n by s\.<\/desc>/);
  assert.deepEqual(codes(plan(`chart "F"\n${D(['s, n', 'a, 5', 'b, -1'])}  funnel x=s y=n\n`)), ['error:bad_value']);
  assert.deepEqual(codes(plan(`chart "F"\n${D(['s, n', 'a, 5'])}  funnel y=n\n`)), ['error:missing_channel']);
  assert.deepEqual(codes(plan(`chart "F"\n${D(['s, n', 'a, 5'])}  funnel x=s y=n\n  bar x=s y=n\n  trend\n`)), ['warn:bad_value', 'error:bad_value']);
});

test('gauge: one dial per name, a range, and targets', () => {
  let r = plan(`chart "G"\n${D(['m, v', 'A, 87', 'B, 40'])}  gauge x=m y=v\n  rule y=90 "Target"\n`);
  assert.deepEqual([r.plan.y.domain, r.plan.refs.map((q) => q.addr), r.plan.layers[0].items.map((i) => i.value)], [[0, 100], ['g/@target'], [87, 40]]);
  assert.deepEqual(plan(`chart "G"\n${D(['v', '1250'])}  gauge y=v\n`).plan.y.domain, [0, 1500]);
  assert.deepEqual(plan(`chart "G"\n${D(['v', '95'])}  gauge y=v\n  scale y domain=80..100\n`).plan.y.domain, [80, 100]);
  assert.deepEqual(codes(plan(`chart "G"\n${D(['m, v', ...'abcdefg'.split('').map((k) => `${k}, 1`)])}  gauge x=m y=v\n`)), ['error:bad_value']);
  const out = render(`chart "G"\n${D(['m, v', 'A, 87', 'B, 400', 'C, -5'])}  gauge x=m y=v\n  scale y domain=0..100\n  rule y=90 "Target"\n`, { width: 480 });
  assert.deepEqual([out.diagnostics, audit(out.svg)], [[], []]);
  assert.ok(!out.svg.includes('NaN'));
  assert.deepEqual(['g/gauge?m=A', 'g/gauge?m=B', 'g/@target'].map((a) => entry(out, a).kind), ['datum', 'datum', 'ref']);
});

test('treemap: areas follow values and groups stay together', () => {
  const tiles = squarify([{ value: 6 }, { value: 3 }, { value: 2 }, { value: 1 }], 0, 0, 120, 100);
  assert.deepEqual(tiles.map((t) => Math.round(t.w * t.h)), [6000, 3000, 2000, 1000]);
  for (const t of tiles) assert.ok(t.x >= -1e-9 && t.y >= -1e-9 && t.x + t.w <= 120 + 1e-9 && t.y + t.h <= 100 + 1e-9);
  assert.deepEqual(squarify([{ value: 0 }], 0, 0, 10, 10), []);
  const src = `chart "M"\n${D(['t, k, v', 'x, a, 40', 'x, b, 10', 'y, c, 30', 'y, d, 0'])}  treemap x=k y=v color=t\n`;
  const out = render(src, { width: 560 });
  assert.deepEqual([out.diagnostics, audit(out.svg)], [[], []]);
  const box = (k, t) => entry(out, `m/treemap?k=${k}&t=${t}`).box;
  const area = (b) => b[2] * b[3];
  assert.ok(Math.abs(area(box('a', 'x')) / area(box('b', 'x')) - 4) < 0.25);
  assert.equal(entry(out, 'm/treemap?k=d&t=y').hidden, true); // zero is in the data but has no tile
  assert.equal(entry(out, 'm/treemap?t=x').kind, 'series');
  assert.equal(entry(out, 'm/treemap?k=a&t=x').label, 'x, a: 40 (50% of the total)');
  assert.deepEqual(codes(plan(`chart "M"\n${D(['k, v', 'a, -1'])}  treemap x=k y=v\n`)), ['error:bad_value']);
  assert.deepEqual(codes(plan(`chart "M"\n${D(['k, v', 'a, 0'])}  treemap x=k y=v\n`)), ['error:missing_data']);
});

test('sankey: columns by longest path, ribbons as thick as their value', () => {
  const src = (rows, mark = 'sankey from=a to=b y=n') => `chart "S"\n${D(['a, b, n', ...rows])}  ${mark}\n`;
  const r = plan(src(['A, M, 30', 'B, M, 10', 'M, X, 25', 'M, Y, 15', 'A, Y, 5']));
  assert.deepEqual(codes(r), []);
  assert.deepEqual(r.plan.nodes.map((n) => [n.name, n.depth, n.value]), [['A', 0, 35], ['M', 1, 40], ['B', 0, 10], ['X', 2, 25], ['Y', 2, 20]]);
  const out = render(src(['A, M, 30', 'B, M, 10', 'M, X, 25', 'M, Y, 15']), { width: 560 });
  assert.deepEqual([out.diagnostics, audit(out.svg)], [[], []]);
  assert.match(out.svg, /<desc>Sankey diagram of n from a to b\.<\/desc>/);
  assert.equal(entry(out, 's/sankey?a=A&b=M').label, 'A, M: 30');
  assert.deepEqual(codes(plan(src(['A, B, 1', 'B, A, 1']))), ['error:bad_value']);            // a loop
  assert.deepEqual(codes(plan(src(['A, A, 1']))), ['error:missing_data']);                      // only a self link
  assert.deepEqual(codes(plan(src(['A, B, 1'], 'sankey from=a y=n'))), ['error:missing_channel']);
  assert.deepEqual(codes(plan(src(['A, B, 1'], 'sankey from=a to=a y=n'))), ['error:bad_value']);
  assert.equal(plan(src(['A, B, 1', 'A, B, 1'], 'sankey from=a to=b')).plan.layers[0].items[0].value, 2); // no y: rows are counted
  assert.deepEqual(parse('chart "T"\n  bar from=a y=n\n').diagnostics.map((d) => d.code), ['unknown_channel']);
});

test('trend: a least-squares line with an address', () => {
  assert.equal(fitLine([[0, 1], [1, 3], [2, 5]]).at(3), 7);
  assert.equal(fitLine([[1, 1], [1, 3]]), null);
  const src = `chart "T"\n${D(['w, g, v', 'a, p, 10', 'b, p, 20', 'c, p, 30', 'a, q, 5', 'b, q, 5', 'c, q, 2'])}`;
  let r = plan(`${src}  line x=w y=v color=g\n  trend\n`);
  assert.deepEqual(r.plan.notes.map((n) => [n.kind, n.addr, n.label, n.ay, n.by, n.series]), [['trend', 't/@trend-p', 'Trend, p', 10, 30, 0], ['trend', 't/@trend-q', 'Trend, q', 5.5, 2.5, 1]]);
  r = plan(`${src}  bar x=w y=v color=g stack\n  trend "Overall" #all\n`);
  assert.deepEqual(r.plan.notes.map((n) => [n.addr, n.ay, n.by, n.text]), [['t/@all', 15.5, 32.5, '15.5 to 32.5']]);
  assert.deepEqual(codes(plan(`${src}  bar x=w y=v color=g stack=percent\n  trend\n`)), ['warn:annotation_target_missing']);
  assert.deepEqual(codes(plan(`${src}  line x=w y=v color=g\n  trend y=nope\n`)), ['warn:annotation_target_missing']);
  assert.deepEqual(codes(plan(`${src}  pie x=w y=v\n  trend\n`)), ['noted:implicit_sum', 'warn:bad_value']);
  const out = render(`${src}  line x=w y=v color=g\n  trend\n`);
  assert.deepEqual(audit(out.svg), []);
  const e = entry(out, 't/@trend-p');
  assert.deepEqual([e.kind, e.label, e.value], ['note', 'Trend, p: 10 to 30', 20]);
  assert.ok(out.svg.includes('stroke-dasharray="6 4"') && out.svg.includes('data-mp="t/@trend-p"'));
  assert.match(out.svg, /with Trend, p from 10 to 30; Trend, q from 5\.5 to 2\.5/);
  // a comment pinned to the trend follows it when the data changes
  const pin = makeAnchor(out.anchors, 't/@trend-p');
  const later = render(`${src.replace('c, p, 30', 'c, p, 50')}  line x=w y=v color=g\n  trend\n`);
  assert.equal(resolve(pin, later.anchors).state, 'changed');
});

test('callout: finds the mark at x, or takes y, and says when it cannot', () => {
  const src = `chart "T"\n${D(['w, g, v', '2026-01, p, 10', '2026-02, p, 4', '2026-03, p, 30', '2026-01, q, 5', '2026-02, q, 50', '2026-03, q, 2'])}`;
  let r = plan(`${src}  line x=w y=v color=g\n  callout x=2026-02 "Peak"\n  callout x=2026-02 color=p "Dip" #low\n  callout x=2026-03 y=40 "Note"\n`);
  assert.deepEqual(codes(r), []);
  assert.deepEqual(r.plan.notes.map((n) => [n.addr, n.y, n.dip]), [['t/@peak', 50, false], ['t/@low', 4, true], ['t/@note', 40, false]]);
  assert.deepEqual(r.plan.y.domain[1] >= 50, true);
  r = plan(`${src}  line x=w y=v color=g\n  callout x=2027-01 "Gone"\n  callout "Nowhere"\n  callout x=2026-02 color=z "Who"\n  callout x=2026-02 y=high "Bad"\n`);
  assert.deepEqual(codes(r), ['warn:annotation_target_missing', 'error:missing_channel', 'warn:annotation_target_missing', 'error:bad_value']);
  assert.deepEqual(r.plan.notes, []);
  for (const flags of ['', ' flip']) {
    const out = render(`chart "T"${flags}\n${D(['k, v', 'a, 3', 'b, 9', 'c, 5'])}  bar x=k y=v\n  callout x=b "Launch <b>"\n  callout x=c "Second"\n`, { width: 400 });
    assert.deepEqual([out.diagnostics, audit(out.svg)], [[], []]);
    const e = entry(out, 't/@launch-b');
    assert.deepEqual([e.kind, e.label, e.value], ['note', 'Launch <b>: 9', 9]);
    assert.ok(out.svg.includes('Launch &lt;b&gt;') && e.box[0] >= 0 && e.box[0] + e.box[2] <= 400);
  }
  assert.deepEqual(parse('trend\n').diagnostics.map((d) => d.message), ['Unknown block "trend". Put "trend" inside a chart block.']);
});
