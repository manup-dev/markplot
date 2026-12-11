import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { render, parse, planChart, planFacets } from '../src/index.js';
import { CHART_TYPES } from '../src/catalog.js';
import { boxStats, quantile } from '../src/stats.js';
import { audit } from './helpers.js';

const plan = (src) => { const { doc } = parse(src); return planChart(doc.charts[0], doc.datasets); };
const codes = (r) => r.diagnostics.map((d) => `${d.severity}:${d.code}`);
const D = (rows) => `  data\n${rows.map((r) => `    ${r}`).join('\n')}\n`;
const ABC = D(['k, g, v, w', 'a, p, 1, 5', 'b, p, 2, 6', 'c, q, 3, 7', 'd, q, 10, 8']);

test('every chart in the catalog draws clean and matches its gallery picture', () => {
  const names = new Set();
  for (const t of CHART_TYPES) {
    assert.ok(!names.has(t.name), t.name); names.add(t.name);
    for (const theme of ['light', 'dark']) {
      const r = render(t.source, { width: 560, theme });
      assert.deepEqual(r.diagnostics.filter((d) => d.severity !== 'noted'), [], t.name);
      assert.deepEqual(audit(r.svg), [], t.name);
      assert.ok(!r.svg.includes('could not be drawn'), t.name);
    }
    const svg = render(t.source, { width: 560 }).svg;
    assert.equal(svg, readFileSync(new URL(`../docs/gallery/${t.name}.svg`, import.meta.url), 'utf8'), `${t.name} changed; run npm run gallery if that is intended`);
    assert.ok(readFileSync(new URL('../docs/gallery.md', import.meta.url), 'utf8').includes(`gallery/${t.name}.svg`));
  }
  assert.ok(CHART_TYPES.length >= 25);
});

test('sugar rewrites to marks', () => {
  const layers = (line, flags = '') => parse(`chart "T"${flags}\n  ${line}\n`).doc.charts[0];
  let c = layers('pie x=k y=v');
  assert.equal(c.polar, true);
  assert.deepEqual([c.layers[0].mark, c.layers[0].position, c.layers[0].channels.color.field, c.layers[0].channels.x], ['bar', 'stack', 'k', undefined]);
  c = layers('donut x=k y=v'); assert.equal(c.inner, 0.6);
  c = layers('donut x=k y=v', ' inner=0.4'); assert.equal(c.inner, 0.4);
  c = layers('histogram x=v bins=5');
  assert.deepEqual([c.layers[0].channels.x.stat, c.layers[0].channels.x.arg, c.layers[0].channels.y.stat], ['bin', 5, 'count']);
  c = layers('lollipop x=k y=v'); assert.deepEqual(c.layers.map((l) => l.mark), ['rule', 'point']);
  c = layers('waterfall x=k y=v total'); assert.deepEqual([c.layers[0].channels.y.stat, c.layers[0].total], ['waterfall', true]);
  c = layers('radar x=k y=v'); assert.deepEqual([c.polar, c.layers[0].mark], [true, 'line']);
  c = layers('sparkline x=k y=v'); assert.equal(c.bare, true);
  c = layers('bar x=bin(v,7) y=count()'); assert.equal(c.layers[0].channels.x.arg, 7);
});

test('box summary', () => {
  assert.equal(quantile([1, 2, 3, 4], 0.5), 2.5);
  const b = boxStats([1, 2, 3, 4, 5, 6, 7, 8, 9, 100]);
  assert.deepEqual([b.q1, b.med, b.q3, b.lo, b.hi, b.outliers], [3.25, 5.5, 7.75, 1, 9, [100]]);
  const p = plan(`chart "T"\n${ABC}  box x=g y=v\n`).plan;
  assert.equal(p.form, 'box');
  assert.deepEqual(p.layers[0].items.map((i) => [i.x, i.value]), [['p', 1.5], ['q', 6.5]]);
  assert.deepEqual(codes(plan(`chart "T"\n${ABC}  box x=g y=mean(v)\n`)), ['error:illegal_stat']);
});

test('histogram bins have round edges and count every row once', () => {
  const p = plan(`chart "T"\n${D(['v', '1', '2', '2', '3', '9', '10'])}  histogram x=v bins=5\n`).plan;
  assert.equal(p.form, 'histogram');
  assert.deepEqual(p.x.domain, [0, 10]);
  assert.deepEqual(p.layers[0].items.map((i) => [i.x0, i.x1, i.value]), [[0, 2, 1], [2, 4, 3], [8, 10, 2]]);
  assert.deepEqual(codes(plan(`chart "T"\n${ABC}  histogram x=k\n`)), ['error:illegal_stat']);
  assert.deepEqual(codes(plan(`chart "T"\n${ABC}  line x=bin(v) y=count()\n`)), ['error:illegal_stat']);
});

test('waterfall runs a total and colours by direction', () => {
  const r = plan(`chart "T"\n${D(['s, v, g', 'A, 10, x', 'B, -4, x', 'C, 2, y'])}  waterfall x=s y=v color=g total\n`);
  assert.deepEqual(codes(r), ['noted:bad_value']);
  assert.deepEqual(r.plan.layers[0].items.map((i) => [i.x, i.y0, i.y1, i.series]), [['A', 0, 10, 0], ['B', 10, 6, 1], ['C', 6, 8, 0], ['Total', 0, 8, 2]]);
  assert.deepEqual(r.plan.series.map((s) => s.name), ['Increase', 'Decrease', 'Total']);
});

test('several measures without color= become named series', () => {
  let p = plan(`chart "T"\n${ABC}  bar x=k y=v\n  line x=k y=w\n`).plan;
  assert.deepEqual(p.series.map((s) => s.name), ['v', 'w']);
  assert.deepEqual([p.layers[0].items[0].series, p.layers[1].items[0].series, p.y.label], [0, 1, '']);
  p = plan(`chart "T"\n${ABC}  lollipop x=k y=v\n`).plan;
  assert.deepEqual([p.series.length, p.form], [0, 'lollipop']);
  p = plan(`chart "T"\n${ABC}  rule x=k y=v y2=w\n  point x=k y=v\n  point x=k y=w\n`).plan;
  assert.deepEqual([p.series.map((s) => s.name), p.layers[0].neutral, p.layers[0].items[0].y0, p.layers[0].items[0].y1], [['v', 'w'], true, 1, 5]);
});

test('reference lines, ranges, bubbles and labels', () => {
  let r = plan(`chart "T"\n${ABC}  bar x=k y=v\n  rule y=20 "Goal"\n  rule y=-5\n`);
  assert.deepEqual(r.plan.refs.map((q) => [q.value, q.label]), [[20, 'Goal'], [-5, '']]);
  assert.deepEqual(r.plan.y.domain, [-5, 20]);
  assert.deepEqual(codes(plan(`chart "T"\n${ABC}  rule y=20\n`)), ['error:missing_channel']);
  r = plan(`chart "T"\n${ABC}  bar x=k y=v y2=w\n`);
  assert.deepEqual([r.plan.layers[0].range, r.plan.y.label, r.plan.layers[0].items[3].y0, r.plan.layers[0].items[3].y1], [true, 'v to w', 10, 8]);
  r = plan(`chart "T"\n${ABC}  point x=v y=w size=v\n  text x=v y=w label=k\n`);
  assert.deepEqual([r.plan.form, r.plan.size, r.plan.layers[1].items[0].label], ['bubble', { field: 'v', max: 10 }, 'a']);
  assert.deepEqual(codes(plan(`chart "T"\n${ABC}  text x=v y=w\n`)), ['error:missing_channel']);
  assert.deepEqual(codes(plan(`chart "T"\n${ABC}  point x=v y=w size=k\n`)), ['error:illegal_stat']);
});

test('polar: a pie is one ring, a radar needs three spokes', () => {
  let r = plan(`chart "T"\n${ABC}  pie x=k y=v\n`);
  assert.deepEqual([r.plan.form, r.plan.polar, r.plan.series.length, r.plan.x.keys], ['pie', true, 4, ['']]);
  assert.equal(plan(`chart "T"\n${ABC}  donut x=k y=v\n`).plan.form, 'donut');
  assert.deepEqual(codes(plan(`chart "T" polar\n${ABC}  bar x=k y=v\n`)), ['error:bad_value']);
  assert.deepEqual(codes(plan(`chart "T"\n${D(['k, v', 'a, 3', 'b, -1'])}  pie x=k y=v\n`)), ['error:bad_value']);
  assert.deepEqual(codes(plan(`chart "T"\n${D(['k, v', 'a, 3', 'b, 1'])}  radar x=k y=v\n`)), ['error:bad_value']);
  r = plan(`chart "T"\n${ABC}  radar x=k y=v color=g\n`);
  assert.deepEqual([r.plan.form, r.plan.y.domain[0], r.plan.x.kind], ['radar', 0, 'band']);
  const svg = render(`chart "One"\n${D(['k, v', 'a, 3'])}  pie x=k y=v\n`).svg;
  assert.ok(svg.includes('<path d="M') && !svg.includes('NaN'));
});

test('heatmap', () => {
  const src = (mark) => `chart "T"\n${D(['d, h, n', 'Mon, 9, 1', 'Mon, 10, 4', 'Tue, 9, 2', 'Tue, 9, 3'])}  ${mark}\n`;
  let r = plan(src('cell x=h y=d color=n'));
  assert.deepEqual(codes(r), ['noted:implicit_sum']);
  assert.deepEqual([r.plan.form, r.plan.x.keys, r.plan.yc.keys, r.plan.color.domain], ['heatmap', ['9', '10'], ['Mon', 'Tue'], [1, 5]]);
  assert.deepEqual(plan(src('heatmap x=h y=d color=mean(n)')).plan.color, { label: 'Mean of n', domain: [1, 4] });
  assert.deepEqual(plan(src('cell x=h y=d color=count()')).plan.color.domain, [1, 2]);
  assert.deepEqual(codes(plan(src('cell x=h y=d'))), ['error:missing_channel']);
  assert.deepEqual(codes(plan(src('cell x=h y=d color=d'))), ['error:illegal_stat']);
  assert.deepEqual(codes(plan(src('cell x=h y=d color=n\n  bar x=h y=n'))), ['error:bad_value', 'noted:implicit_sum']);
});

test('log scale', () => {
  const src = (rows, mark = 'line') => `chart "T"\n${D(['k, v', ...rows])}  ${mark} x=k y=v\n  scale y log\n`;
  let r = plan(src(['a, 3', 'b, 4000']));
  assert.deepEqual([r.plan.y.log, r.plan.y.ticks], [true, [1, 10, 100, 1000, 10000]]);
  r = plan(src(['a, 0', 'b, 40']));
  assert.deepEqual([codes(r), r.plan.y.log], [['error:bad_value'], false]);
  assert.deepEqual(codes(plan(src(['a, 3', 'b, 40'], 'bar'))), ['warn:log_bar_axis']);
  assert.ok(!render(src(['a, 0.001', 'b, 1e9'.replace('1e9', '1000000000')])).svg.includes('NaN'));
});

test('facets share axes, series and one legend', () => {
  const src = `chart "T" facet=g\n${D(['k, g, s, v', 'a, p, m, 1', 'b, p, n, 2', 'a, q, m, 30', 'c, q, n, 4'])}  bar x=k y=v color=s\n`;
  const { doc } = parse(src);
  const r = planFacets(doc.charts[0], doc.datasets);
  assert.deepEqual(r.facets.map((f) => f.name), ['p', 'q']);
  assert.deepEqual(r.facets.map((f) => f.plan.y.domain), [[0, 30], [0, 30]]);
  assert.deepEqual(r.facets.map((f) => f.plan.x.keys), [['a', 'b', 'c'], ['a', 'b', 'c']]);
  assert.deepEqual(r.facets.map((f) => f.plan.series.map((s) => s.name)), [['m', 'n'], ['m', 'n']]);
  const out = render(src);
  assert.deepEqual(out.diagnostics, []);
  assert.equal(out.svg.split('class="mp-legend"').length, 2);
  assert.equal(out.svg.split('class="mp-facet"').length, 3);
  assert.ok(out.svg.includes('one panel per g'));
  assert.deepEqual(render(src.replace('facet=g', 'facet=gg')).diagnostics.map((d) => d.code), ['unknown_field']);
  const many = `chart "T" facet=k\n${D(['k, v', ...Array.from({ length: 13 }, (_, i) => `f${i}, ${i}`)])}  bar x=k y=v\n`;
  assert.deepEqual(render(many).diagnostics.map((d) => d.code), ['too_many_facets']);
});

test('descriptions name the form', () => {
  const desc = (name) => render(CHART_TYPES.find((t) => t.name === name).source).svg.match(/<desc>(.*?)<\/desc>/)[1];
  assert.equal(desc('donut'), 'Donut chart of users by language, 5 series: Python, JavaScript, Go, Rust, Kotlin.');
  assert.equal(desc('heatmap'), 'Heatmap of signups by hour and day.');
  assert.equal(desc('bubble'), 'Bubble chart of life by income, sized by population.');
  assert.equal(desc('histogram'), 'Histogram of Count by score.');
  assert.equal(desc('combo'), 'Bar chart of values by month, 2 series: revenue, cost.');
});
