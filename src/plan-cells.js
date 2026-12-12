// A heatmap: two category axes and a number shown as depth of colour.
import { LIMITS, diag } from './limits.js';
import { AGG } from './stats.js';
import { keyOf } from './fields.js';
import { assignAddresses } from './address.js';

export function planCells(chart, ctx) {
  const { use, col, colNames, diags, fail, checkField, facetKey } = ctx;
  const layer = chart.layers.find((l) => l.mark === 'cell');
  for (const l of chart.layers) if (l !== layer) diags.push(diag(l.line, 1, 'bad_value', 'error', 'A heatmap takes one cell mark and nothing else.'));
  const { x, y, color } = layer.channels;
  if (!x || !y || !color) return fail(layer.line, 1, 'missing_channel', `cell needs x, y and color, for example: cell x=${colNames[0]} y=${colNames[1] || 'row'} color=${colNames[colNames.length - 1]}`);
  if (x.stat || y.stat) return fail(layer.line, (x.stat ? x : y).col, 'illegal_stat', 'In a heatmap, functions go on color: cell x=day y=hour color=mean(value)');
  let ok = checkField(layer, 'x');
  ok = checkField(layer, 'y') && ok;
  ok = checkField(layer, 'color') && ok;
  if (!ok) return { plan: null, diagnostics: diags, error: diags[diags.length - 1].message };
  if (color.stat && !AGG[color.stat]) return fail(layer.line, color.col, 'illegal_stat', `${color.stat}() does not work on color. Use sum, count, mean, median, min or max.`);
  if (color.field === null && color.stat !== 'count') return fail(layer.line, color.col, 'bad_value', `${color.stat}() needs a column.`);
  const vc = color.field === null ? null : col(color.field);
  if (vc && vc.type !== 'number' && color.stat !== 'count') return fail(layer.line, color.col, 'illegal_stat', `"${color.field}" is ${vc.type === 'date' ? 'a date' : 'text'}; a heatmap colours by a number. Use a number column, or color=count().`);

  const xc = col(x.field); const yc = col(y.field);
  const xKeys = new Map(); const yKeys = new Map();
  const groups = new Map();
  for (const { r, line } of use) {
    const xk = keyOf(xc, r[x.field]); const yk = keyOf(yc, r[y.field]);
    const v = vc ? r[color.field] : 1;
    if (xk === null || yk === null || (v === null && color.stat !== 'count')) continue;
    if (!xKeys.has(xk)) xKeys.set(xk, r[x.field]);
    if (!yKeys.has(yk)) yKeys.set(yk, r[y.field]);
    const gk = `${xk}\u0000${yk}`;
    let g = groups.get(gk);
    if (!g) { g = { x: xk, y: yk, values: [], row: line, key: { ...facetKey, [x.field]: xk, [y.field]: yk } }; groups.set(gk, g); }
    g.values.push(v);
  }
  if (!groups.size) return fail(chart.line, 1, 'missing_data', 'No row has a value for x, y and color.');
  if (xKeys.size * yKeys.size > LIMITS.marks) return fail(chart.line, 1, 'limit_marks', `This heatmap would draw ${xKeys.size * yKeys.size} cells; the limit is ${LIMITS.marks}.`);
  const ordered = (keys, c) => {
    const list = [...keys.keys()];
    if (c.type !== 'category') list.sort((a, b) => keys.get(a) - keys.get(b));
    return list;
  };
  let implicit = false;
  let lo = Infinity; let hi = -Infinity;
  const items = [];
  for (const g of groups.values()) {
    if (g.values.length > 1 && !color.stat) implicit = true;
    const value = AGG[color.stat || 'sum'](g.values);
    lo = Math.min(lo, value); hi = Math.max(hi, value);
    items.push({ x: g.x, y: g.y, value, row: g.row, key: g.key });
  }
  if (implicit) diags.push(diag(layer.line, color.col, 'implicit_sum', 'noted', `Several rows share a cell; their "${color.field}" values were added up. Write color=sum(${color.field}) to say so, or another function such as mean.`));
  if (lo === hi) lo = Math.min(0, lo);
  // Values on both sides of zero (a correlation, a change): two colours that meet at zero, on an even scale.
  const diverging = lo < 0 && hi > 0;
  if (diverging) { hi = Math.max(-lo, hi); lo = -hi; }
  const label = color.stat === 'count' && !color.field ? 'Count' : color.stat && color.stat !== 'sum' ? `${color.stat[0].toUpperCase()}${color.stat.slice(1)} of ${color.field}` : color.field;
  const plan = {
    cells: true, form: 'heatmap', title: chart.title, id: chart.id,
    x: { field: x.field, kind: 'band', keys: ordered(xKeys, xc), type: xc.type, grain: xc.grain },
    yc: { field: y.field, keys: ordered(yKeys, yc), type: yc.type, grain: yc.grain },
    color: diverging ? { label, domain: [lo, hi], diverging } : { label, domain: [lo, hi] },
    series: [], refs: [],
    layers: [{ mark: 'cell', line: layer.line, items, yField: color.field }],
  };
  assignAddresses(plan, facetKey);
  return { plan, diagnostics: diags };
}
