import test from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../src/parse.js';
import { planChart } from '../src/plan.js';
import { EXAMPLE } from './helpers.js';

const plan = (src, i = 0) => { const { doc } = parse(src); return planChart(doc.charts[i], doc.datasets); };
const DATA = '  data\n    m, s, v\n    a, p, 10\n    a, q, 30\n    b, p, 20\n    b, q, 20\n';
const codes = (r) => r.diagnostics.map((d) => d.code);

test('the example: keys, series and stacks in data order', () => {
  const { plan: p, diagnostics } = plan(EXAMPLE);
  assert.deepEqual(diagnostics, []);
  assert.deepEqual(p.x.keys, ['Email', 'Chat']);
  assert.deepEqual(p.series.map((s) => s.name), ['Open', 'Closed']);
  assert.deepEqual(p.layers[0].items.filter((i) => i.x === 'Email').map((i) => [i.y0, i.y1]), [[0, 120], [120, 460]]);
  assert.deepEqual(p.y.domain, [0, 500]);
  assert.equal(p.flip, true);
});
test('dodge and percent', () => {
  const d = plan(`chart "T"\n${DATA}  bar x=m y=v color=s dodge\n`).plan;
  assert.ok(d.layers[0].items.every((i) => i.y0 === 0));
  const p = plan(`chart "T"\n${DATA}  bar x=m y=v color=s stack=percent\n`).plan;
  assert.deepEqual(p.y.domain, [0, 100]);
  assert.deepEqual(p.layers[0].items.filter((i) => i.x === 'a').map((i) => i.y1), [25, 100]);
});
test('duplicate rows are summed and said so', () => {
  const r = plan('chart "T"\n  data\n    m, v\n    a, 1\n    a, 2\n    b, 5\n  bar x=m y=v\n');
  assert.deepEqual(r.plan.layers[0].items.map((i) => i.value), [3, 5]);
  assert.deepEqual(codes(r), ['implicit_sum']);
});
test('aggregates', () => {
  const v = (fn) => plan(`chart "T"\n  data\n    m, v\n    a, 1\n    a, 2\n    a, 9\n  bar x=m y=${fn}\n`).plan.layers[0].items[0].value;
  assert.equal(v('mean(v)'), 4);
  assert.equal(v('count()'), 3);
  assert.equal(v('min(v)'), 1);
  assert.equal(v('max(v)'), 9);
  assert.equal(v('median(v)'), 2);
});
test('zero baseline for bars and areas, not for lines', () => {
  const d = '  data\n    m, v\n    a, 210\n    b, 290\n';
  assert.equal(plan(`chart "T"\n${d}  bar x=m y=v\n`).plan.y.domain[0], 0);
  assert.equal(plan(`chart "T"\n${d}  area x=m y=v\n`).plan.y.domain[0], 0);
  assert.equal(plan(`chart "T"\n${d}  line x=m y=v\n`).plan.y.domain[0], 200);
  const t = plan(`chart "T"\n${d}  bar x=m y=v\n  scale y domain=100..300\n`);
  assert.deepEqual(t.plan.y.domain, [100, 300]);
  assert.deepEqual(codes(t), ['truncated_bar_axis']);
});
test('problems', () => {
  const uf = plan(`chart "T"\n${DATA}  bar x=m y=vv\n`);
  assert.equal(uf.plan, null);
  assert.equal(uf.diagnostics[0].code, 'unknown_field');
  assert.match(uf.diagnostics[0].message, /Did you mean "v"/);
  assert.deepEqual(codes(plan(`chart "T"\n${DATA}  bar x=m y=sum(s)\n`)), ['illegal_stat']);
  assert.deepEqual(codes(plan('chart "T"\n  bar x=m y=v\n')), ['missing_data']);
  assert.deepEqual(codes(plan(`chart "T"\n${DATA}  bar x=m\n`)), ['missing_channel']);
  assert.deepEqual(codes(plan('chart "T" data=nope\n  bar x=m y=v\n')), ['missing_data']);
});
test('series limits', () => {
  const rows = (n) => Array.from({ length: n }, (_, i) => `    a, s${i}, ${i + 1}\n`).join('');
  const nine = plan(`chart "T"\n  data\n    m, s, v\n${rows(9)}  bar x=m y=v color=s\n`);
  assert.equal(nine.plan, null);
  assert.deepEqual(nine.diagnostics.map((d) => [d.code, d.severity]), [['too_many_series', 'error']]);
  const six = plan(`chart "T"\n  data\n    m, s, v\n${rows(6)}  bar x=m y=v color=s\n`);
  assert.ok(six.plan);
  assert.deepEqual(six.diagnostics.map((d) => [d.code, d.severity]), [['too_many_series', 'warn']]);
});
test('dates on a line sort and say so', () => {
  const r = plan('chart "T"\n  data\n    d, v\n    2026-03, 3\n    2026-01, 1\n    2026-02, 2\n  line x=d y=v\n');
  assert.equal(r.plan.x.kind, 'time');
  assert.deepEqual(r.plan.layers[0].items.map((i) => i.value), [1, 2, 3]);
  assert.deepEqual(codes(r), ['unsorted_time']);
});
test('a year column works on x and as a measure', () => {
  const p = plan('chart "T"\n  data\n    year, v\n    2021, 5\n    2022, 7\n  line x=year y=v\n').plan;
  assert.equal(p.x.kind, 'time');
  assert.equal(p.x.unit, 'year');
  const q = plan('chart "T"\n  data\n    name, founded\n    a, 1999\n    b, 2010\n  bar x=name y=founded\n').plan;
  assert.deepEqual(q.layers[0].items.map((i) => i.value), [1999, 2010]);
});
test('named dataset, scatter and sort', () => {
  const s = plan('data d\n  a, b\n  1, 5\n  2, 3\n  2, 4\nchart "T"\n  point x=a y=b\n');
  assert.equal(s.plan.x.kind, 'linear');
  assert.equal(s.plan.layers[0].items.length, 3);
  const o = plan(`chart "T"\n  data\n    m, v\n    a, 1\n    b, 9\n    c, 5\n  bar x=m y=v sort=-y\n`).plan;
  assert.deepEqual(o.x.keys, ['b', 'c', 'a']);
});
