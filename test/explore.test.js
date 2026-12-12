// What was added for readers who explore a chart: functions along x, units, markers and shaded ranges,
// stat tiles, a heatmap around zero, views (zoom and hidden series) and the pure half of the runtime.
import test from 'node:test';
import assert from 'node:assert/strict';
import { render, parse, planChart, hoverAt, frameAt, legendAt, brushRange, brushSummary, nextRange, linkedCharts, rangeFor, withRange, withToggle } from '../src/index.js';
import { audit } from './helpers.js';

const plan = (src, opts) => { const { doc } = parse(src); return planChart(doc.charts[0], doc.datasets, opts); };
const D = (rows) => `  data\n${rows.map((r) => `    ${r}`).join('\n')}\n`;
const codes = (r) => r.diagnostics.map((d) => `${d.severity}:${d.code}`);
const SALES = `data sales
  month, region, revenue
  2026-01, North, $120
  2026-01, South, $90
  2026-02, North, $135
  2026-02, South, $98
  2026-03, North, $150
  2026-03, South, $91
  2026-04, North, $171
  2026-04, South, $110
`;
const clean = (r) => { assert.deepEqual(audit(r.svg), []); assert.deepEqual(r.diagnostics.filter((d) => d.severity !== 'noted'), []); return r; };

test('running, rolling, share and index read along x within each series', () => {
  const rows = D(['w, v', 'a, 10', 'b, 30', 'c, 20', 'd, 40']);
  const values = (fn) => plan(`chart "T"\n${rows}  line x=w y=${fn}\n`).plan.layers[0].items.map((i) => [i.x, i.value]);
  assert.deepEqual(values('running(v)'), [['a', 10], ['b', 40], ['c', 60], ['d', 100]]);
  assert.deepEqual(values('rolling(v, 2)'), [['b', 20], ['c', 25], ['d', 30]]);
  assert.deepEqual(values('rolling(v)'), [['c', 20], ['d', 30]]);
  assert.deepEqual(values('share(v)'), [['a', 10], ['b', 30], ['c', 20], ['d', 40]]);
  assert.deepEqual(values('index(v)'), [['a', 100], ['b', 300], ['c', 200], ['d', 400]]);
  assert.deepEqual(values('cumsum(v)'), values('running(v)'));
  const p = plan(`chart "T"\n${rows}  line x=w y=share(v)\n`).plan;
  assert.deepEqual([p.y.label, p.y.suf, p.layers[0].items[0].text], ['Share of v (%)', '%', '10%']);
  assert.equal(plan(`chart "T"\n${rows}  line x=w y=rolling(v, 3)\n`).plan.y.label, '3-point average of v');
  assert.deepEqual(codes(render(`chart "T"\n${rows}  line x=w y=rolling(v, 9)\n`)).filter((c) => c.startsWith('warn')), ['warn:missing_data']);
  assert.ok(codes(render(`chart "T"\n${rows}  box x=w y=running(v)\n`)).includes('error:illegal_stat'));
});

test('a currency or percent sign on every cell of a column is kept on the axis and the marks', () => {
  const r = clean(render(`${SALES}chart "T"\n  bar x=month y=revenue color=region stack\n`));
  assert.ok(r.svg.includes('>$200<') && r.svg.includes('>$0<'));
  assert.equal(r.anchors.entries.find((e) => e.address === 't/bar?month=2026-01&region=North').text, '$120');
  // mixed cells: no unit on the axis
  assert.equal(plan(`chart "T"\n${D(['a, v', 'x, $5', 'y, 7'])}  bar x=a y=v\n`).plan.y.pre, '');
  assert.equal(plan(`chart "T"\n${D(['a, v', 'x, 5%', 'y, 7%'])}  bar x=a y=v\n`).plan.y.suf, '%');
  assert.equal(plan(`chart "T"\n${D(['a, v', 'x, $5', 'y, $7'])}  bar x=a y=count()\n`).plan.y.pre, '');
  const neg = render(`chart "T"\n${D(['a, v', 'x, $5', 'y, -$7'])}  bar x=a y=v\n`);
  assert.equal(neg.anchors.entries.find((e) => e.address === 't/bar?a=y').text, '-$7');
});

test('rule x= marks a place and band shades a range; both have addresses', () => {
  const src = `${SALES}chart "T" #t\n  line x=month y=sum(revenue)\n  rule x=2026-02 "Launch" #launch\n  band x=2026-03..2026-04 "Promo"\n  band y=100..200 "Goal"\n`;
  const r = clean(render(src));
  const kinds = r.anchors.entries.filter((e) => e.kind === 'note').map((e) => [e.address, e.label]);
  assert.deepEqual(kinds, [['t/@promo', 'Promo: 2026-03 to 2026-04'], ['t/@goal', 'Goal: 100 to 200'], ['t/@launch', 'Launch: 2026-02']]);
  assert.ok(r.svg.indexOf('class="mp-band"') < r.svg.indexOf('class="mp-line"'), 'shaded ranges sit behind the marks');
  assert.ok(r.charts[0].description.includes('Launch at 2026-02'));
  // on a category axis a band covers whole slots
  const bars = clean(render(`${SALES}chart "T" #t\n  bar x=month y=sum(revenue)\n  band x=2026-02..2026-03 "Promo"\n  rule x=2026-04 "End"\n`));
  const f = bars.anchors.frames[0]; const step = (f.x.to - f.x.from) / 4;
  const band = bars.anchors.entries.find((e) => e.address === 't/@promo');
  assert.ok(Math.abs(band.box[0] - (f.x.from + step)) < 0.2 && Math.abs(band.box[2] - 2 * step) < 0.2);
  assert.deepEqual(codes(render(`${SALES}chart "T"\n  bar x=month y=sum(revenue)\n  rule x=2027-01 "X"\n  band x=2026-02 "Y"\n  band y=a..b\n`)), ['warn:annotation_target_missing', 'error:bad_value', 'error:bad_value']);
});

test('stat tiles: one number per tile, each with its own unit and how far it moved', () => {
  const r = clean(render(`chart "Q" #q\n${D(['metric, value, previous', 'Revenue, $48200, $41000', 'Churn, 2.1%, 2.4%', 'Deals, 30, 30', 'New, 5, 0'])}  stat x=metric y=value y2=previous\n`));
  assert.deepEqual(r.anchors.entries.filter((e) => e.kind === 'datum').map((e) => e.label), ['Revenue: $48.2K (+17.6% from $41K)', 'Churn: 2.1% (-12.5% from 2.4%)', 'Deals: 30 (0% from 30)', 'New: 5']);
  assert.equal(r.charts[0].description, 'Stat tiles of value by metric.');
  assert.ok(r.svg.includes('>$48.2K<') && r.svg.includes('>+17.6%<') && r.svg.includes('>$41K<') && render(`chart "Q"\n${D(['m, v, p', 'Churn, 2.1%, 2.4%'])}  stat x=m y=v y2=p\n`).svg.includes('>from 2.4%<'));
  clean(render(`${SALES}chart "Total"\n  stat y=sum(revenue)\n`));
  assert.ok(codes(render(`chart "Q"\n${D(['m, v', ...Array.from({ length: 13 }, (_, i) => `m${i}, ${i}`)])}  stat x=m y=v\n`)).includes('error:bad_value'));
});

test('a heatmap whose values cross zero uses two colours on an even scale', () => {
  const p = plan(`chart "C"\n${D(['a, b, r', 'x, x, 1', 'x, y, -0.6', 'y, x, -0.6', 'y, y, 0'])}  heatmap x=a y=b color=r\n`).plan;
  assert.deepEqual(p.color, { label: 'r', domain: [-1, 1], diverging: true });
  const r = clean(render(`chart "C"\n${D(['a, b, r', 'x, x, 1', 'x, y, -0.6', 'y, x, -0.6', 'y, y, 0'])}  heatmap x=a y=b color=r\n`));
  assert.ok(/mpf-s1" opacity="0\.64"[^>]*data-mp="c\/cell\?a=x&amp;b=y"/.test(r.svg) && /mpf-grid" opacity="1"[^>]*data-mp="c\/cell\?a=y&amp;b=y"/.test(r.svg));
});

test('a mark with no color on a chart that has one is a series of its own, named by its text', () => {
  const p = plan(`${SALES}chart "T"\n  bar x=month y=revenue color=region stack\n  line x=month y=rolling(revenue, 2) "Average"\n`).plan;
  assert.deepEqual(p.series.map((s) => s.name), ['North', 'South', 'Average']);
  assert.ok(p.layers[1].items.every((i) => i.series === 2));
  assert.deepEqual(plan(`${SALES}chart "T"\n  bar x=month y=sum(revenue) "Sales"\n  line x=month y=mean(revenue)\n`).plan.series.map((s) => s.name), ['Sales', 'Mean of revenue']);
});

test('a view zooms along x and switches series off without touching the text', () => {
  const src = `${SALES}chart "Lines" #a\n  line x=month y=revenue color=region\n  callout x=2026-01 "Start"\nchart "Bars" #b\n  bar x=month y=revenue color=region stack\n`;
  const base = clean(render(src));
  const r = clean(render(src, { view: { a: { x: [Date.UTC(2026, 1, 1), Date.UTC(2026, 2, 1)], hide: ['South'] }, b: { x: ['2026-02', '2026-03'] }, nope: { x: [1, 2] } } }));
  const drawn = (res, id) => res.anchors.entries.filter((e) => e.kind === 'datum' && !e.hidden && e.address.startsWith(`${id}/`)).map((e) => e.address);
  assert.deepEqual(drawn(r, 'a'), ['a/line?month=2026-02&region=North', 'a/line?month=2026-03&region=North']);
  assert.equal(drawn(r, 'b').length, 4);
  assert.deepEqual(r.anchors.frames.map((f) => [f.chart, f.zoomed]), [['a', true], ['b', true]]);
  assert.deepEqual(r.anchors.frames[1].x.keys, ['2026-02', '2026-03']);
  assert.deepEqual(r.anchors.legend.filter((l) => l.chart === 'a').map((l) => [l.name, l.hidden]), [['North', false], ['South', true]]);
  assert.equal(r.anchors.source, base.anchors.source);
  // the y axis follows what is in view, colours stay with their series, and a view that fits nothing is ignored
  assert.ok(base.svg.includes('>$80<') && !r.svg.slice(0, r.svg.indexOf('Bars')).includes('>$80<'));
  assert.deepEqual(render(src, { view: { a: { x: ['x', 'y'], hide: ['North', 'South'] }, b: { x: ['2020-01', '2026-03'] } } }).svg, base.svg);
  assert.equal(render(src, { view: { b: { hide: ['North'] } } }).svg.match(/mpf-s1"[^>]*data-mp="b\/bar\?/g).length, 4);
  for (const bad of [null, 7, 'x', [], { a: null }, { a: { x: 'q', hide: 5 } }, { a: { x: [NaN, Infinity] } }]) assert.deepEqual(audit(render(src, { view: bad }).svg), []);
});

test('reading a pointer: what is under it, what a drag covers, where the next zoom goes', () => {
  const src = `${SALES}chart "Lines" #a\n  line x=month y=revenue color=region\nchart "Bars" #b\n  bar x=month y=revenue color=region stack\nchart "Dots" #c\n  point x=revenue y=revenue\n`;
  const map = render(src).anchors;
  const [fa, fb, fc] = map.frames;
  assert.deepEqual([fa.x.kind, fb.x.kind, fc.hover, fa.hover], ['time', 'band', 'point', 'x']);
  const mid = (f) => [f.box[0] + f.box[2] / 2, f.box[1] + f.box[3] / 2];
  assert.equal(frameAt(map, ...mid(fb)).chart, 'b');
  assert.equal(frameAt(map, 2, 2), null);
  // a line chart: every series at the nearest x, with a guide through it
  const north = map.entries.find((e) => e.address === 'a/line?month=2026-03&region=North');
  let h = hoverAt(map, north.pin[0] + 3, fa.box[1] + 5);
  assert.deepEqual([h.title, h.rows.map((r) => [r.name, r.text]), h.guide[0], h.slot], ['2026-03', [['North', '$150'], ['South', '$91']], north.pin[0], null]);
  // a bar chart: the whole slot
  const bar = map.entries.find((e) => e.address === 'b/bar?month=2026-02&region=South');
  h = hoverAt(map, bar.pin[0], fb.box[1] + 4);
  assert.deepEqual([h.title, h.rows.length, h.guide, Math.round(h.slot[2])], ['2026-02', 2, null, Math.round(fb.box[2] / 4)]);
  // a scatter: the nearest point, and nothing when none is near
  const dot = map.entries.find((e) => e.kind === 'datum' && e.address.startsWith('c/'));
  assert.equal(hoverAt(map, dot.pin[0] + 2, dot.pin[1] - 2).title, dot.label);
  assert.equal(hoverAt(map, 1, 1), null);
  assert.equal(legendAt(map, map.legend[1].box[0] + 3, map.legend[1].box[1] + 3).name, 'South');

  // a drag
  const step = (fb.x.to - fb.x.from) / 4;
  assert.deepEqual(brushRange(fb, fb.x.from + step * 1.2, fb.x.from + step * 2.9), ['2026-02', '2026-03']);
  assert.equal(brushRange(fb, fb.x.from, fb.x.to), null, 'everything is not a zoom');
  assert.equal(brushRange(fb, 100, 103), null, 'too small to be meant');
  const t = brushRange(fa, fa.x.from, (fa.x.from + fa.x.to) / 2);
  assert.ok(t[0] === Date.UTC(2026, 0, 1) && t[1] > Date.UTC(2026, 1, 1) && t[1] < Date.UTC(2026, 2, 1));
  const s = brushSummary(map, fb, fb.x.from + step, fb.x.from + step * 3);
  assert.deepEqual([s.count, s.sum, s.min, s.max, s.from, s.to, s.say(s.sum)], [4, 474, 91, 150, '2026-02', '2026-03', '$474']);

  // buttons
  assert.deepEqual(nextRange(fb, null, 'in'), ['2026-02', '2026-03']);
  assert.deepEqual(nextRange(fb, ['2026-02', '2026-03'], 'left'), ['2026-01', '2026-02']);
  assert.deepEqual(nextRange(fb, ['2026-01', '2026-02'], 'left'), ['2026-01', '2026-02']);
  assert.equal(nextRange(fb, ['2026-02', '2026-03'], 'out'), null);
  const [d0, d1] = fa.x.domain;
  assert.deepEqual(nextRange(fa, null, 'in'), [d0 + (d1 - d0) / 4, d1 - (d1 - d0) / 4]);
  assert.equal(nextRange(fa, [d0 + 1, d1 - 1], 'out'), null);

  // charts on the same column move together, each in its own terms
  assert.deepEqual(linkedCharts(map, 'a'), ['a', 'b']);
  assert.deepEqual(linkedCharts(map, 'c'), ['c']);
  assert.deepEqual(rangeFor(fb, fa, [Date.UTC(2026, 1, 1), Date.UTC(2026, 2, 1)]), ['2026-02', '2026-03']);
  assert.deepEqual(rangeFor(fa, fb, ['2026-02', '2026-03']), [Date.UTC(2026, 1, 1), Date.UTC(2026, 2, 1)]);
  let v = withRange({}, ['a', 'b'], ['2026-02', '2026-03']);
  assert.deepEqual(Object.keys(v), ['a', 'b']);
  assert.deepEqual(withRange(v, ['a', 'b'], null), {});
  v = withToggle({}, map, 'South');
  assert.deepEqual(v, { a: { hide: ['South'] }, b: { hide: ['South'] } });
  assert.deepEqual(withToggle(v, map, 'North'), v, 'the last series stays on');
  assert.deepEqual(withToggle(v, render(src, { view: v }).anchors, 'South'), {});
});

test('the runtime is a browser module: it loads anywhere and touches the page only when mounted', async () => {
  const { mount } = await import('../src/runtime.js');
  assert.equal(typeof mount, 'function');
  assert.throws(() => mount(null, ''));
});
