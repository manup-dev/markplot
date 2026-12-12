// Charts with their own layout and no shared axes: a funnel, a gauge, a treemap, a sankey, stat tiles.
// Each takes one mark. The planner turns rows into named items; the painters decide where they go.
import { parseNumber } from './data.js';
import { niceTicks, formatNumber, withUnit } from './scale.js';
import { LIMITS, diag } from './limits.js';
import { AGG } from './stats.js';
import { keyOf } from './fields.js';
import { assignAddresses } from './address.js';

const A = { funnel: 'A funnel', gauge: 'A gauge', treemap: 'A treemap', sankey: 'A sankey', stat: 'A row of stat tiles' };
const FREE = ['gauge', 'stat']; // x is optional, and the value may be zero or negative
const EXAMPLE = {
  funnel: 'funnel x=stage y=users',
  gauge: 'gauge y=score',
  treemap: 'treemap x=name y=size',
  sankey: 'sankey from=source to=target y=amount',
  stat: 'stat x=metric y=value y2=previous',
};
const NODES = 60; // a sankey with more names than this cannot be read

export function planShape(chart, layer, ctx) {
  const { diags, fail, col, colNames, checkField } = ctx;
  const kind = layer.mark;
  const stop = () => ({ plan: null, diagnostics: diags, error: diags.length ? diags[diags.length - 1].message : 'Nothing to draw.' });
  const refs = [];
  for (const l of chart.layers) {
    if (l === layer) continue;
    const y = l.channels.y;
    if (kind === 'gauge' && l.mark === 'rule' && !l.channels.x && y && !y.stat && !col(y.field) && parseNumber(y.field) !== null) refs.push({ value: parseNumber(y.field), label: l.label || '', stem: l.id || '', line: l.line });
    else diags.push(diag(l.line, 1, 'bad_value', 'error', `${A[kind]} takes one mark and nothing else${kind === 'gauge' ? ', apart from reference lines (rule y=90 "Target")' : ''}.`));
  }

  // ---- the number being measured
  const ch = layer.channels;
  const y = ch.y || (kind === 'sankey' ? { field: null, stat: 'count', col: 1 } : null);
  if (!y) return fail(layer.line, 1, 'missing_channel', `${kind} needs y, the number it measures, for example: ${EXAMPLE[kind]}`);
  if (y.stat && !AGG[y.stat]) return fail(layer.line, y.col, 'illegal_stat', `${y.stat}() does not work on ${kind}. Use sum, count, mean, median, min or max.`);
  const names = kind === 'sankey' ? ['from', 'to'] : FREE.includes(kind) ? (ch.x ? ['x'] : []) : ['x'];
  for (const n of names) if (!ch[n]) return fail(layer.line, 1, 'missing_channel', `${kind} needs ${names.join(' and ')}${names.length ? ' and y' : ''}, for example: ${EXAMPLE[kind]}`);
  for (const n of names) if (ch[n].stat) return fail(layer.line, ch[n].col, 'illegal_stat', 'Functions go on y, the number being measured.');
  let ok = ch.y ? checkField(layer, 'y') : true;
  for (const n of names) ok = checkField(layer, n) && ok;
  const grouped = kind === 'treemap' && ch.color;
  if (grouped) ok = checkField(layer, 'color') && ok;
  const y2 = kind === 'stat' && ch.y2 ? ch.y2 : null; // the earlier value a stat is compared with
  if (y2) ok = checkField(layer, 'y2') && ok;
  if (!ok) return stop();
  if (y.field === null && y.stat !== 'count') return fail(layer.line, y.col, 'bad_value', `${y.stat}() needs a column: ${y.stat}(${colNames[colNames.length - 1]})`);
  const yc = y.field === null ? null : col(y.field);
  if (yc && yc.type !== 'number' && y.stat !== 'count') return fail(layer.line, y.col, 'illegal_stat', `"${y.field}" is ${yc.type === 'date' ? 'a date' : 'text'}, so it cannot be measured. Use a number column, or y=count().`);
  if (y2 && (y2.stat || col(y2.field).type !== 'number')) return fail(layer.line, y2.col, 'illegal_stat', 'y2 is the number column a stat is compared with: stat x=metric y=value y2=previous');
  if (ch.color && !grouped) diags.push(diag(layer.line, ch.color.col, 'bad_value', 'noted', `${A[kind]} has one colour, so color= was ignored.`));
  const label = y.stat === 'count' && !y.field ? 'Count' : y.stat && y.stat !== 'sum' ? `${y.stat[0].toUpperCase()}${y.stat.slice(1)} of ${y.field}` : y.field;

  // ---- rows to items: one per distinct name, in the order the data first names it
  const fields = grouped ? ['color', 'x'] : names;
  const cols = fields.map((n) => col(ch[n].field));
  const groups = new Map();
  const cellUnit = (r) => (kind === 'stat' && yc && yc.cellUnits && y.stat !== 'count' ? yc.cellUnits[ctx.allRows.indexOf(r)] : null);
  for (const { r, line } of ctx.use) {
    const keys = fields.map((n, i) => keyOf(cols[i], r[ch[n].field]));
    const v = yc ? r[y.field] : 1;
    if (keys.includes(null) || (v === null && y.stat !== 'count')) continue;
    const gk = keys.join('\u0000');
    let g = groups.get(gk);
    if (!g) { g = { keys, values: [], before: [], row: line, unit: cellUnit(r) }; groups.set(gk, g); }
    g.values.push(v);
    if (y2 && r[y2.field] !== null) g.before.push(r[y2.field]);
  }
  if (!groups.size) return fail(chart.line, 1, 'missing_data', `No row has a value for ${[...names, 'y'].join(', ')}.`);
  if (groups.size > LIMITS.marks) return fail(chart.line, 1, 'limit_marks', `This chart would draw ${groups.size} marks; the limit is ${LIMITS.marks}.`);
  let implicit = false;
  const items = [];
  for (const g of groups.values()) {
    if (g.values.length > 1 && !y.stat) implicit = true;
    const value = AGG[y.stat || 'sum'](g.values);
    const key = { ...ctx.facetKey };
    fields.forEach((n, i) => { key[ch[n].field] = g.keys[i]; });
    const it = { names: g.keys, series: 0, y0: 0, y1: value, value, row: g.row, key };
    if (g.before.length) it.prev = AGG[y.stat || 'sum'](g.before);
    if (g.unit) { it.pre = g.unit.pre; it.suf = g.unit.suf; }
    items.push(it);
  }
  if (implicit) diags.push(diag(layer.line, y.col, 'implicit_sum', 'noted', `Several rows share a name; their "${y.field}" values were added up. Write y=sum(${y.field}) to say so, or another function such as mean.`));
  const negative = items.find((it) => it.value < 0);
  if (negative && !FREE.includes(kind)) return fail(layer.line, y.col, 'bad_value', `${A[kind]} shows size, so it cannot draw a negative value (${negative.names.join(', ')}). A bar chart can.`);
  if (!FREE.includes(kind) && !items.some((it) => it.value > 0)) return fail(layer.line, y.col, 'missing_data', 'Every value is zero, so there is nothing to draw.');

  const xField = kind === 'sankey' ? ch.from.field : ch.x ? ch.x.field : null;
  const plan = {
    shape: kind, form: kind, title: chart.title, id: chart.id,
    x: { field: xField, kind: 'band', keys: [], type: 'category', grain: null },
    y: { label }, series: [], refs,
    layers: [{ mark: kind, line: layer.line, items, yField: y.field, stat: y.stat, pre: yc && yc.unit && y.stat !== 'count' ? yc.unit.pre : '', suf: yc && yc.unit && y.stat !== 'count' ? yc.unit.suf : '' }],
  };
  const extra = SHAPE[kind](plan, items, { chart, layer, ctx, grouped });
  if (extra) return fail(extra.line || layer.line, extra.col || 1, extra.code || 'bad_value', extra.message);
  assignAddresses(plan, ctx.facetKey);
  return { plan, diagnostics: diags };
}

const pct = (part, whole) => { const p = (part / whole) * 100; return p > 0 && p < 1 ? '<1%' : `${Math.round(p)}%`; };

const SHAPE = {
  // Stages in the order written. Each one remembers what share of the stage before it survived.
  funnel(plan, items) {
    let prev = null;
    for (const it of items) {
      it.x = it.names[0];
      plan.x.keys.push(it.x);
      if (prev && prev.value > 0) { it.step = pct(it.value, prev.value); it.note = `${it.step} of ${prev.x}`; }
      prev = it;
    }
    return null;
  },

  // One tile per x value, or a single tile. With y2, each says how far it moved from that earlier value.
  stat(plan, items, { layer }) {
    if (items.length > 12) return { message: `A chart holds at most 12 stat tiles; "${layer.channels.x.field}" has ${items.length} values. A bar chart reads better here.` };
    for (const it of items) {
      it.x = it.names[0] === undefined ? '' : it.names[0];
      plan.x.keys.push(it.x);
      if (it.prev !== undefined && it.prev !== 0) {
        it.move = Math.round(((it.value - it.prev) / Math.abs(it.prev)) * 1000) / 10;
        it.note = `${it.move > 0 ? '+' : ''}${it.move}% from ${withUnit(formatNumber(it.prev), it.pre === undefined ? plan.layers[0].pre : it.pre, it.suf === undefined ? plan.layers[0].suf : it.suf)}`;
      }
    }
    return null;
  },

  // One dial per x value, or a single dial. The range is scale y domain=, else 0 to 100, else round numbers.
  gauge(plan, items, { chart, layer }) {
    if (items.length > 6) return { message: `A chart holds at most 6 gauges; "${layer.channels.x.field}" has ${items.length} values. A bar chart reads better here.` };
    for (const it of items) { it.x = it.names[0] === undefined ? '' : it.names[0]; plan.x.keys.push(it.x); }
    const set = chart.scales.filter((s) => s.channel === 'y' && s.domain).map((s) => s.domain).pop();
    let lo = Math.min(0, ...items.map((it) => it.value), ...plan.refs.map((r) => r.value));
    let hi = Math.max(...items.map((it) => it.value), ...plan.refs.map((r) => r.value));
    if (set) [lo, hi] = set;
    else if (lo >= 0 && hi <= 100 && hi > 1) hi = 100;
    else { const t = niceTicks(lo, hi); lo = t[0]; hi = t[t.length - 1]; }
    plan.y.domain = [lo, hi];
    plan.y.fixed = !!set;
    return null;
  },

  // Tiles sized by value. color= groups the tiles and gives each group a colour.
  treemap(plan, items, { layer, ctx, grouped }) {
    const order = new Map();
    if (grouped) {
      const c = layer.channels.color;
      const cc = ctx.col(c.field);
      for (const r of ctx.allRows) { const k = keyOf(cc, r[c.field]); if (k !== null && !order.has(k)) order.set(k, order.size); }
      if (order.size > LIMITS.series) return { col: c.col, code: 'too_many_series', message: `"${c.field}" has ${order.size} values; a chart can tell at most ${LIMITS.series} colours apart. Group the small ones into "Other".` };
      plan.series = [...order.keys()].map((name) => ({ name }));
      plan.colorField = c.field;
      plan.layers[0].colorField = c.field;
    }
    const total = items.reduce((a, it) => a + it.value, 0);
    for (const it of items) {
      it.x = it.names[it.names.length - 1];
      if (grouped) it.series = order.get(it.names[0]);
      it.note = `${pct(it.value, total)} of the total`;
    }
    return null;
  },

  // Links between named nodes. A name on both sides is one node, so flows can run through several steps.
  sankey(plan, items, { layer }) {
    const { from, to } = layer.channels;
    if (from.field === to.field) return { col: to.col, message: 'from= and to= need two different columns.' };
    const nodes = [];
    const index = new Map();
    const node = (name) => { if (!index.has(name)) { index.set(name, nodes.length); nodes.push({ name, depth: 0, into: 0, out: 0 }); } return index.get(name); };
    const links = [];
    for (const it of items) {
      it.from = node(it.names[0]); it.to = node(it.names[1]);
      if (it.from !== it.to && it.value > 0) links.push(it);
    }
    if (nodes.length > NODES) return { message: `This sankey has ${nodes.length} names; more than ${NODES} cannot be read. Group the small ones.` };
    if (!links.length) return { code: 'missing_data', message: 'No row links two different names.' };
    // Depth is the longest path from a node with nothing flowing in. A loop has no such order.
    const waiting = nodes.map(() => 0);
    for (const l of links) waiting[l.to]++;
    const queue = nodes.map((_, i) => i).filter((i) => !waiting[i]);
    let done = 0;
    while (queue.length) {
      const i = queue.shift(); done++;
      for (const l of links) if (l.from === i) { nodes[l.to].depth = Math.max(nodes[l.to].depth, nodes[i].depth + 1); if (!--waiting[l.to]) queue.push(l.to); }
    }
    if (done < nodes.length) return { message: 'This sankey loops back on itself (A to B and B back to A), so it has no left-to-right order.' };
    for (const l of links) { nodes[l.from].out += l.value; nodes[l.to].into += l.value; }
    for (const n of nodes) n.value = Math.max(n.into, n.out);
    const own = nodes.length <= 8; // enough colours for every node to have its own
    for (const it of items) { it.series = own ? it.from : 0; it.x = `${it.names[0]} to ${it.names[1]}`; }
    plan.nodes = nodes;
    plan.by = `${from.field} to ${to.field}`;
    return null;
  },
};
