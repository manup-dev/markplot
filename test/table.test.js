import { test } from 'node:test';
import assert from 'node:assert/strict';
import { render, renderFigure, markplotPlugin, CHART_TYPES } from '../src/index.js';
import { audit } from './helpers.js';

const SRC = 'chart "Tickets by channel"\n  data\n    channel, status, tickets\n    Email, Open, 120\n    Chat, Open, 80\n    Chat, Closed, 410\n  bar x=channel y=tickets color=status stack\n';

test('every chart says what it is and what it shows as rows', () => {
  const [c] = render(SRC).charts;
  assert.equal(c.description, 'Bar chart of tickets by channel, 2 series: Open, Closed.');
  assert.deepEqual(c.table, { columns: ['channel', 'status', 'tickets'], rows: [['Email', 'Open', '120'], ['Chat', 'Open', '80'], ['Chat', 'Closed', '410']], more: 0 });
});

test('every catalogue form has a table whose rows match its columns', () => {
  for (const t of CHART_TYPES) {
    const { charts } = render(t.source);
    assert.ok(charts.length >= 1, t.name);
    for (const c of charts) {
      assert.ok(c.description.endsWith('.'), t.name);
      assert.ok(c.table && c.table.rows.length > 0, t.name);
      for (const r of c.table.rows) assert.equal(r.length, c.table.columns.length, t.name);
    }
  }
});

test('layers over the same rows share a row; a scatter keeps its x', () => {
  const combo = render(CHART_TYPES.find((t) => t.name === 'combo').source).charts[0].table;
  assert.deepEqual(combo.columns, ['month', 'revenue', 'cost']);
  const scatter = render(CHART_TYPES.find((t) => t.name === 'scatter').source).charts[0].table;
  assert.ok(scatter.columns.includes('income') && scatter.columns.includes('life'));
});

test('a long table is cut and says how much is left', () => {
  const rows = Array.from({ length: 260 }, (_, i) => `    k${i}, ${i}`).join('\n');
  const t = render(`chart "Big"\n  data\n    k, v\n${rows}\n  bar x=k y=v\n`).charts[0].table;
  assert.equal(t.rows.length, 200);
  assert.equal(t.more, 60);
});

test('the figure carries the data block only when asked, and escapes every cell', () => {
  assert.ok(!renderFigure(SRC).html.includes('mp-data'));
  const html = renderFigure(SRC, { data: true }).html;
  assert.match(html, /<\/svg>\n?<details class="mp-data"><summary>View data<\/summary><p>Bar chart of tickets by channel, 2 series: Open, Closed\.<\/p><table><caption>Tickets by channel<\/caption>/);
  assert.match(html, /<td>Chat<\/td><td>Closed<\/td><td class="mp-num">410<\/td>/);
  const hostile = renderFigure('chart "<img src=x onerror=1>"\n  data\n    "<b>k", v\n    "<script>alert(1)</script>", 3\n    "a&b", 4\n  bar x="<b>k" y=v\n', { data: true, dataLabel: '<i>Data' }).html;
  const tail = hostile.slice(hostile.indexOf('</svg>') + 6);
  assert.ok(!/<(script|img|b|i)\b/i.test(tail), tail);
  assert.ok(tail.includes('&lt;i&gt;Data'));
  assert.deepEqual(audit(hostile.slice(hostile.indexOf('<svg'), hostile.indexOf('</svg>') + 6)), []);
  assert.ok(!renderFigure('nonsense', { data: true }).html.includes('mp-data'));
});

test('the plugin passes the option through', () => {
  const rules = {};
  const md = { renderer: { rules }, core: { ruler: { push() {} } } };
  markplotPlugin(md, { data: true });
  assert.ok(rules.fence([{ info: 'markplot', content: SRC }], 0, {}, {}, {}).includes('<details class="mp-data">'));
});

test('per render: the host names the data block and collects what each figure shows', () => {
  const rules = {};
  markplotPlugin({ renderer: { rules }, core: { ruler: { push() {} } } }, { data: true });
  const env = { mpDataLabel: 'Ver datos', mpCharts: [] };
  const html = rules.fence([{ info: 'markplot', content: SRC }], 0, {}, env, {});
  assert.ok(html.includes('<summary>Ver datos</summary>'));
  assert.deepEqual(env.mpCharts, [{ block: 0, id: 'tickets-by-channel', title: 'Tickets by channel', description: 'Bar chart of tickets by channel, 2 series: Open, Closed.', columns: ['channel', 'status', 'tickets'], rows: 3 }]);
});
