import test from 'node:test';
import assert from 'node:assert/strict';
import { render, makeAnchor, anchorAt, resolve, parseAddress, encodeKey, CHART_TYPES } from '../src/index.js';
import { enc } from '../src/address.js';
import { EXAMPLE } from './helpers.js';

const map = (src, opts) => render(src, opts).anchors;
const kinds = (m, kind) => m.entries.filter((e) => e.kind === kind).map((e) => e.address);
const D = (rows) => `  data\n${rows.map((r) => `    ${r}`).join('\n')}\n`;

test('address vectors', () => {
  assert.equal(enc('a b/é?&=~.-_'), 'a%20b%2F%C3%A9%3F%26%3D~.-_');
  assert.equal(enc('\ud800'), '%EF%BF%BD'); // a broken character cannot make it throw
  assert.equal(encodeKey({ status: 'Open', channel: 'Chat & Co' }), 'channel=Chat%20%26%20Co&status=Open');
  assert.deepEqual(parseAddress('tickets/bar?channel=Chat%20%26%20Co&status=Open'), { chart: 'tickets', layer: 'bar', query: 'channel=Chat%20%26%20Co&status=Open', keys: { channel: 'Chat & Co', status: 'Open' } });
  assert.deepEqual(parseAddress('tickets'), { chart: 'tickets', layer: null, query: '', keys: {} });
  assert.equal(parseAddress('a/b?x=%E0%A4%A').bad, true);
});

test('the example chart: chart, layer, series and marks', () => {
  const m = map(EXAMPLE);
  assert.equal(m.anchors, 1);
  assert.match(m.source, /^[0-9a-f]{8}$/);
  assert.deepEqual(kinds(m, 'chart'), ['tickets']);
  assert.deepEqual(kinds(m, 'layer'), ['tickets/bar']);
  assert.deepEqual(kinds(m, 'series'), ['tickets/bar?status=Open', 'tickets/bar?status=Closed']);
  assert.deepEqual(kinds(m, 'datum'), ['tickets/bar?channel=Email&status=Open', 'tickets/bar?channel=Email&status=Closed', 'tickets/bar?channel=Chat&status=Open', 'tickets/bar?channel=Chat&status=Closed']);
  const e = m.entries.find((q) => q.address === 'tickets/bar?channel=Chat&status=Open');
  assert.deepEqual([e.label, e.value, e.text, e.line, e.parent], ['Chat, Open: 80', 80, '80', 6, 'tickets/bar?status=Open']);
  assert.ok(e.box.every(Number.isFinite) && e.box[2] > 0 && e.box[3] > 0);
  const svg = render(EXAMPLE).svg;
  for (const a of ['tickets', 'tickets/bar', 'tickets/bar?channel=Chat&amp;status=Open']) assert.ok(svg.includes(`data-mp="${a}"`), a);
});

test('every layer has its own address, with or without color=', () => {
  const m = map(`chart "R" #rev\n${D(['m, a, b', 'x, 1, 2', 'y, 3, 4'])}  bar x=m y=a\n  line x=m y=b\n  line x=m y=a\n  rule y=3 "Goal"\n  rule y=1 "Goal"\n`);
  assert.deepEqual(kinds(m, 'layer'), ['rev/bar', 'rev/line', 'rev/line-2']);
  assert.deepEqual(kinds(m, 'ref'), ['rev/@goal', 'rev/@goal-2']);
  assert.deepEqual(kinds(m, 'datum').slice(0, 4), ['rev/bar?m=x', 'rev/bar?m=y', 'rev/line?m=x', 'rev/line?m=y']);
  assert.equal(m.entries.find((e) => e.address === 'rev/line').label, 'b (line)');
});

test('every form in the catalog: unique addresses, real boxes, parents that exist', () => {
  for (const t of CHART_TYPES) {
    const m = map(t.source, { width: 560 });
    const seen = new Set();
    for (const e of m.entries) {
      assert.ok(!seen.has(e.address), `${t.name}: ${e.address} twice`);
      seen.add(e.address);
      if (!e.hidden) assert.ok(e.box.length === 4 && e.box.every(Number.isFinite) && e.pin.every(Number.isFinite), `${t.name}: ${e.address}`);
    }
    for (const e of m.entries) assert.ok(e.parent === null || seen.has(e.parent), `${t.name}: parent of ${e.address}`);
    assert.ok(m.entries.some((e) => e.kind === 'datum'), t.name);
    assert.ok(m.entries.filter((e) => e.kind === 'layer').length >= 1, t.name);
    assert.ok(!m.entries.some((e) => e.hidden), t.name);
  }
  const facet = map(CHART_TYPES.find((t) => t.name === 'facet').source);
  assert.ok(facet.entries.some((e) => e.address === 'revenue-and-cost-by-region/area?month=2026-03&region=South'));
  assert.ok(facet.entries.some((e) => e.address === 'revenue-and-cost-by-region/line?region=North' && e.kind === 'layer'));
  const hist = map(CHART_TYPES.find((t) => t.name === 'histogram').source);
  assert.ok(hist.entries.some((e) => e.address === 'spread-of-scores/bar?score=70..80'));
});

test('rows with no naming column fall back to a count, and say so', () => {
  const m = map(`chart "S" #s\n${D(['a, b', '1, 2', '1, 2', '3, 4'])}  point x=a y=b\n`);
  assert.deepEqual(kinds(m, 'datum'), ['s/point?~=1', 's/point?~=2', 's/point?~=3']);
  assert.ok(m.entries.filter((e) => e.kind === 'datum').every((e) => e.ordinal));
});

test('anchorAt: a click becomes an anchor with fallbacks', () => {
  const m = map(EXAMPLE);
  const e = m.entries.find((q) => q.address === 'tickets/bar?channel=Chat&status=Open');
  const a = anchorAt(m, e.box[0] + 5, e.box[1] + 5);
  assert.deepEqual(a, { anchors: 1, addresses: ['tickets/bar?channel=Chat&status=Open', 'tickets/bar?status=Open', 'tickets/bar', 'tickets'], snapshot: { label: 'Chat, Open: 80', value: 80, text: '80', kind: 'datum' } });
  assert.deepEqual(anchorAt(m, e.box[0] + 5, e.box[1] + 5, { level: 'series' }).addresses, ['tickets/bar?status=Open', 'tickets/bar', 'tickets']);
  assert.deepEqual(anchorAt(m, e.box[0] + 5, e.box[1] + 5, { level: 'layer' }).addresses, ['tickets/bar', 'tickets']);
  assert.deepEqual(anchorAt(m, 3, 3).addresses, ['tickets']);
  assert.equal(anchorAt(m, -50, -50), null);
  assert.equal(makeAnchor(m, 'nope'), null);
  assert.deepEqual(makeAnchor(m, 'tickets/bar').snapshot.kind, 'layer');
});

test('resolve: every state', () => {
  const a = makeAnchor(map(EXAMPLE), 'tickets/bar?channel=Chat&status=Open');
  // exact: nothing that matters changed (another row did)
  let r = resolve(a, map(EXAMPLE.replace('Email, Open, 120', 'Email, Open, 999')));
  assert.deepEqual([r.state, r.address, r.label], ['exact', 'tickets/bar?channel=Chat&status=Open', 'Chat, Open: 80']);
  // changed: same mark, new value
  r = resolve(a, map(EXAMPLE.replace('Chat, Open, 80', 'Chat, Open, 95')));
  assert.deepEqual([r.state, r.was, r.now], ['changed', { value: 80, text: '80' }, { value: 95, text: '95' }]);
  assert.ok(r.box[2] > 0);
  // moved: the bars became a line; the key is the same
  r = resolve(a, map(EXAMPLE.replace('bar x=channel y=tickets color=status stack', 'line x=channel y=tickets color=status')));
  assert.deepEqual([r.state, r.address], ['moved', 'tickets/line?channel=Chat&status=Open']);
  // hidden: the row is still in the data but draws nothing (a zero-length bar)
  r = resolve(a, map(EXAMPLE.replace('Chat, Open, 80', 'Chat, Open, 0')));
  assert.deepEqual([r.state, r.address, r.was.label], ['hidden', 'tickets/bar?status=Open', 'Chat, Open: 80']);
  // orphaned: the row is gone; fall back to the series and keep what the reader saw
  r = resolve(a, map(EXAMPLE.replace('    Chat, Open, 80\n', '')));
  assert.deepEqual([r.state, r.address, r.was.text], ['orphaned', 'tickets/bar?status=Open', '80']);
  // orphaned further: the whole series is gone; fall back to the layer
  r = resolve(a, map(EXAMPLE.replace('    Chat, Open, 80\n', '').replace('    Email, Open, 120\n', '')));
  assert.deepEqual([r.state, r.address], ['orphaned', 'tickets/bar']);
  // the chart itself is gone
  r = resolve(a, map('chart "Other"\n  data\n    a, b\n    x, 1\n  bar x=a y=b\n'));
  assert.deepEqual([r.state, r.address, r.box], ['orphaned', null, null]);
  // layer and series anchors survive data changes as exact
  assert.equal(resolve(makeAnchor(map(EXAMPLE), 'tickets/bar'), map(EXAMPLE.replace('80', '81'))).state, 'exact');
  // junk never throws
  for (const junk of [null, {}, { addresses: [] }, { addresses: ['%%%/?&&=='] }, { addresses: [42] }]) assert.equal(resolve(junk, map(EXAMPLE)).state, 'orphaned');
  assert.equal(resolve(a, null).state, 'orphaned');
});

test('resolve: a range covers the marks between its ends', () => {
  const m = map(CHART_TYPES.find((t) => t.name === 'line').source);
  const r = resolve({ addresses: ['revenue-over-time/line?month=2026-02..2026-04&region=North', 'revenue-over-time'] }, m);
  assert.equal(r.state, 'exact');
  assert.deepEqual(r.marks, ['2026-02', '2026-03', '2026-04'].map((d) => `revenue-over-time/line?month=${d}&region=North`));
  assert.ok(r.box[2] > 50);
  assert.equal(resolve({ addresses: ['revenue-over-time/line?month=2031-01..2031-04', 'revenue-over-time'] }, m).state, 'orphaned');
});

test('the same source gives the same map', () => assert.deepEqual(map(EXAMPLE), map(EXAMPLE)));
