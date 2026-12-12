import test from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../src/parse.js';
import { EXAMPLE } from './helpers.js';

const codes = (src) => parse(src).diagnostics.map((d) => `${d.line}:${d.code}`);

test('the example', () => {
  const { doc, diagnostics } = parse(EXAMPLE);
  assert.deepEqual(diagnostics, []);
  assert.equal(doc.charts.length, 1);
  const c = doc.charts[0];
  assert.equal(c.title, 'Support tickets by channel');
  assert.equal(c.id, 'tickets');
  assert.equal(c.flip, true);
  assert.deepEqual(c.inline.header, ['channel', 'status', 'tickets']);
  assert.equal(c.inline.rows.length, 4);
  assert.deepEqual(c.inline.rowLines, [4, 5, 6, 7]);
  assert.equal(c.layers.length, 1);
  assert.equal(c.layers[0].mark, 'bar');
  assert.equal(c.layers[0].position, 'stack');
  assert.deepEqual(Object.keys(c.layers[0].channels), ['x', 'y', 'color']);
});
test('stats on channels', () => {
  const l = parse('chart "T"\n  bar x=a y=sum(tickets)\n  bar x=a y=count()\n').doc.charts[0].layers;
  assert.deepEqual([l[0].channels.y.field, l[0].channels.y.stat], ['tickets', 'sum']);
  assert.deepEqual([l[1].channels.y.field, l[1].channels.y.stat], [null, 'count']);
});
test('named dataset and reference', () => {
  const { doc } = parse('data sales\n  m, v\n  Jan, 1\nchart "T" data=sales\n  line x=m y=v\n');
  assert.deepEqual(doc.datasets.sales.rows, [['Jan', '1']]);
  assert.equal(doc.charts[0].data, 'sales');
});
test('scale lines', () => {
  const s = parse('chart "T"\n  bar x=a y=b\n  scale y domain=0..500\n  scale y zero=false\n').doc.charts[0].scales;
  assert.deepEqual(s[0].domain, [0, 500]);
  assert.equal(s[1].zero, false);
});
test('derived ids and repeats', () => {
  const { doc, diagnostics } = parse('chart "My Chart!"\nchart "My chart"\nchart\n');
  assert.deepEqual(doc.charts.map((c) => c.id), ['my-chart', 'my-chart-2', 'chart-3']);
  assert.deepEqual(diagnostics.map((d) => d.code), ['missing_title']);
});
test('problems carry line and code', () => {
  assert.deepEqual(codes('gadget "x"\n'), ['1:unknown_block']);
  assert.deepEqual(codes('chart "T"\n  highlight x=a\n'), ['2:unknown_mark']);
  assert.deepEqual(codes('chart "T"\n  bar q=a\n'), ['2:unknown_channel']);
  assert.deepEqual(codes('chart "T"\n  bar x=a bogus\n'), ['2:unknown_attr']);
  assert.deepEqual(codes('chart "A" #same\nchart "B" #same\n'), ['2:duplicate_id']);
  assert.deepEqual(codes('chart "T"\n\tbar x=a\n'), ['2:bad_indent']);
  assert.deepEqual(codes('chart "T"\n  data\n    a, b\n    1\n    1, 2\n'), ['4:ragged_row']);
  assert.deepEqual(codes('chart "T\n'), ['1:bad_token']);
  assert.deepEqual(codes('chart "T"\n  bar x=a y=total(b)\n'), ['2:bad_value']);
});
test('never throws', () => {
  assert.equal(parse('').doc.charts.length, 0);
  assert.equal(parse(null).doc.charts.length, 0);
  let s = '';
  for (let i = 0; i < 10000; i++) s += String.fromCharCode((i * 7919) % 256);
  parse(s);
  const big = parse('chart "T"\n'.repeat(3000));
  assert.ok(big.diagnostics.some((d) => d.code === 'limit_lines'));
  assert.ok(big.diagnostics.some((d) => d.code === 'limit_charts'));
});
