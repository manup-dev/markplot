// A chart node plus its data to a resolved plan: axes, series, stacked values, domains.
import { parseNumber } from './data.js';
import { niceTicks, timeTicks } from './scale.js';
import { LIMITS, diag } from './limits.js';
import { AGG, boxStats } from './stats.js';
import { resolveData, nearest, keyOf, cellText } from './fields.js';
import { planCells } from './plan-cells.js';
import { planShape } from './plan-shapes.js';
import { planNotes } from './annotate.js';
import { SHAPES, DELTAS } from './parse.js';
import { assignAddresses } from './address.js';
import { applyWindow, windowNeeds, PERCENT, SIGNED } from './window.js';
import { applyView, hiddenSeries } from './view.js';

const yearOf = (ms) => new Date(ms).getUTCFullYear();
const cap = (s) => `${s[0].toUpperCase()}${s.slice(1)}`;
// What a measure is called on an axis or in a legend.
const measureLabel = (stat, field, arg) => (stat === 'count' && !field ? 'Count' : stat === 'change' ? `Change in ${field}` : stat === 'growth' ? `Change in ${field} (%)`
  : stat === 'running' ? `Running total of ${field}` : stat === 'rolling' ? `${Math.max(1, Math.round(arg || 3))}-point average of ${field}`
  : stat === 'share' ? `Share of ${field} (%)` : stat === 'index' ? `${field}, first value = 100`
  : stat && stat !== 'sum' && stat !== 'waterfall' ? `${cap(stat)} of ${field}` : field);

function formOf(planned, chart, x) {
  const f = planned[0];
  if (chart.polar) return f.mark === 'bar' ? (chart.inner ? 'donut' : 'pie') : 'radar';
  if (f.waterfall) return 'waterfall';
  if (x.binned) return 'histogram';
  if (f.mark === 'rule' && planned.some((p) => p.mark === 'point')) return 'lollipop';
  if (f.mark === 'point') return f.sized ? 'bubble' : 'scatter';
  return f.mark;
}

function logTicks(lo, hi) {
  let a = Math.floor(Math.log10(lo) + 1e-9);
  let b = Math.ceil(Math.log10(hi) - 1e-9);
  if (b <= a) b = a + 1;
  const every = Math.ceil((b - a) / 8);
  const out = [];
  for (let e = a; e <= b; e += every) out.push(Number(`1e${e}`));
  if (out[out.length - 1] < hi) out.push(Number(`1e${a + every * out.length}`));
  return out;
}

export function planChart(chart, datasets, opts = {}) {
  const diags = [];
  const fail = (line, col, code, message) => { diags.push(diag(line, col || 1, code, 'error', message)); return { plan: null, diagnostics: diags, error: message }; };

  const d = resolveData(chart, datasets);
  if (d.error) return fail(d.line, 1, 'missing_data', d.error);
  const { raw, columns } = d;
  if (!chart.layers.length) return fail(chart.line, 1, 'missing_channel', 'This chart has no marks. Add a line such as: bar x=category y=value');
  if (!d.rows.length) return fail(raw.line, 1, 'missing_data', 'The data block has a header but no rows.');

  const col = (name) => columns.find((c) => c.name === name);
  const colNames = columns.map((c) => c.name);
  const allRows = d.rows;
  let use = allRows.map((r, i) => ({ r, line: raw.rowLines[i] }));
  const facetKey = opts.only ? { [opts.only.field]: opts.only.value } : null;
  if (opts.only) {
    const fc = col(opts.only.field);
    use = use.filter(({ r }) => keyOf(fc, r[opts.only.field]) === opts.only.value);
  }

  const checkField = (layer, ch) => {
    const c = layer.channels[ch];
    if (!c || c.field === null) return true;
    if (col(c.field)) return true;
    const near = nearest(c.field, colNames);
    diags.push(diag(layer.line, c.col, 'unknown_field', 'error', `No column named "${c.field}".${near ? ` Did you mean "${near}"?` : ` Columns are: ${colNames.join(', ')}.`}`));
    return false;
  };
  const isNumeric = (c) => c.type === 'number' || c.yearLike;

  const ownLayout = chart.layers.find((l) => SHAPES.includes(l.mark) || l.mark === 'cell');
  if (ownLayout) {
    for (const n of chart.notes || []) diags.push(diag(n.line, n.col, 'bad_value', 'warn', `${n.kind} needs a chart with axes, so it was left out of this ${ownLayout.sugar || 'heatmap'}.`));
    const ctx = { use, col, colNames, diags, fail, checkField, facetKey, allRows };
    return ownLayout.mark === 'cell' ? planCells(chart, ctx) : planShape(chart, chart.layers.find((l) => SHAPES.includes(l.mark)), ctx);
  }

  // Validate layers; keep the good ones.
  const refs = [];
  const layers = [];
  const hasWaterfall = chart.layers.some((l) => l.channels.y && l.channels.y.stat === 'waterfall' && l.mark === 'bar');
  for (const src of chart.layers) {
    let layer = src;
    const m = layer.mark;
    const ch = layer.channels;
    const { x, y } = ch;
    // rule y=4200 "Target": a number that is not a column is a reference line.
    if (m === 'rule' && !x && y && !y.stat && !col(y.field) && parseNumber(y.field) !== null) {
      refs.push({ value: parseNumber(y.field), label: layer.label || '', stem: layer.id || '', line: layer.line });
      continue;
    }
    if (!y || (!x && m !== 'bar' && m !== 'box')) {
      diags.push(diag(layer.line, 1, 'missing_channel', 'error', `${layer.sugar || m} needs both x and y, for example: ${layer.sugar || m} x=${colNames[0] || 'category'} y=${colNames[colNames.length - 1] || 'value'}`));
      continue;
    }
    if (x && x.stat && !(x.stat === 'bin' && m === 'bar')) {
      diags.push(diag(layer.line, x.col, 'illegal_stat', 'error', x.stat === 'bin' ? 'bin() groups numbers into ranges for bars: bar x=bin(value) y=count()' : 'Functions go on y. x is the category, date or number the chart runs along.'));
      continue;
    }
    if (DELTAS.includes(y.stat) && (!x || x.stat || ch.y2 || !['bar', 'line', 'area', 'point'].includes(m))) {
      diags.push(diag(layer.line, y.col, 'illegal_stat', 'error', `${y.stat}() reads the values in order along x, on a bar, line, area or point: bar x=${colNames[0]} y=${y.stat}(${y.field || colNames[colNames.length - 1]})`));
      continue;
    }
    if (y.stat === 'bin' || (y.stat === 'waterfall' && m !== 'bar') || (m === 'box' && y.stat)) {
      diags.push(diag(layer.line, y.col, 'illegal_stat', 'error', m === 'box' ? 'box works out its own summary; give it the plain column: box y=value' : y.stat === 'bin' ? 'bin() goes on x: bar x=bin(value) y=count()' : 'waterfall() works on bar.'));
      continue;
    }
    if (m === 'text' && !ch.label) {
      diags.push(diag(layer.line, 1, 'missing_channel', 'error', `text needs label=, the column whose words it writes: text x=${x.field} y=${y.field} label=${colNames[0]}`));
      continue;
    }
    let ok = true;
    for (const c of ['x', 'y', 'color', 'y2', 'size', 'label']) ok = checkField(layer, c) && ok;
    if (!ok) continue;
    if (y.field === null && y.stat !== 'count') { diags.push(diag(layer.line, y.col, 'bad_value', 'error', `${y.stat}() needs a column: ${y.stat}(${colNames[colNames.length - 1]})`)); continue; }
    let numeric = true;
    for (const c of ['y', 'y2', 'size']) {
      const cc = ch[c];
      if (!cc || cc.field === null) continue;
      const k = col(cc.field);
      if (!isNumeric(k) && !(c === 'y' && y.stat === 'count')) {
        diags.push(diag(layer.line, cc.col, 'illegal_stat', 'error', `"${cc.field}" is ${k.type === 'date' ? 'a date' : 'text'}, so it cannot be measured on ${c}. Use a number column${c === 'y' ? ', or y=count()' : ''}.`));
        numeric = false;
      }
    }
    if (!numeric) continue;
    if (x && x.stat === 'bin' && col(x.field).type !== 'number') {
      diags.push(diag(layer.line, x.col, 'illegal_stat', 'error', `bin() needs a number column; "${x.field}" is ${col(x.field).type === 'date' ? 'a date' : 'text'}.`));
      continue;
    }
    if (hasWaterfall && y.stat !== 'waterfall') {
      diags.push(diag(layer.line, 1, 'bad_value', 'error', 'A waterfall chart takes one bar mark. Reference lines (rule y=100) are fine.'));
      continue;
    }
    if (hasWaterfall && ch.color) {
      diags.push(diag(layer.line, ch.color.col, 'bad_value', 'noted', 'A waterfall colours its bars by direction, so color= was ignored.'));
      layer = { ...layer, channels: { ...ch, color: undefined } };
    }
    layers.push(layer);
  }
  if (!layers.length) {
    if (refs.length && !diags.some((q) => q.severity === 'error')) return fail(chart.line, 1, 'missing_channel', 'A reference line needs a chart to sit on. Add a mark such as bar or line.');
    return { plan: null, diagnostics: diags, error: diags.length ? diags[diags.length - 1].message : 'Nothing to draw.' };
  }

  // The x axis comes from the first layer; every layer must run along the same column.
  const x0 = layers[0].channels.x || null;
  const xField = x0 ? x0.field : null;
  const binned = !!(x0 && x0.stat === 'bin');
  const xCol = xField ? col(xField) : { type: 'category', grain: null };
  let kept = layers.filter((l) => {
    const lx = l.channels.x || null;
    if ((lx ? lx.field : null) === xField && !!(lx && lx.stat === 'bin') === binned) return true;
    diags.push(diag(l.line, lx ? lx.col : 1, 'bad_value', 'error', `Every mark in a chart shares one x. This one uses ${lx ? `"${lx.field}"` : 'none'} but the chart runs along ${xField ? `"${xField}"` : 'no x'}${binned ? ' in bins' : ''}.`));
    return false;
  });
  if (hasWaterfall) kept = kept.slice(0, 1);
  const needsBand = chart.polar || kept.some((l) => l.mark === 'bar' || l.mark === 'box');
  const kind = binned ? 'linear' : !xField || needsBand || xCol.type === 'category' ? 'band' : xCol.type === 'date' ? 'time' : 'linear';

  // Bins: round edges that cover the values.
  let edges = null;
  if (binned) {
    let lo = Infinity; let hi = -Infinity;
    for (const { r } of use) { const v = r[xField]; if (v !== null) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
    if (lo > hi) return fail(kept[0].line, x0.col, 'missing_data', `No row has a value for "${xField}".`);
    if (lo === hi) hi = lo + 1;
    const want = Math.min(60, Math.max(2, Math.round(x0.arg || 10)));
    edges = niceTicks(lo, hi, want);
  }
  const xOf = (r) => {
    if (!xField) return '';
    const v = r[xField];
    if (v === null) return null;
    if (binned) return Math.min(edges.length - 2, Math.max(0, Math.floor((v - edges[0]) / (edges[1] - edges[0]) + 1e-9)));
    return kind === 'band' ? keyOf(xCol, v) : v;
  };

  // Series are shared by every layer, in the order the data first names them, so a colour follows its entity.
  let seriesNames = [];
  const seriesIndex = new Map();
  let colorField = null;
  for (const l of kept) {
    const c = l.channels.color;
    if (!c) continue;
    colorField = colorField || c.field;
    const cc = col(c.field);
    for (const r of allRows) {
      const name = keyOf(cc, r[c.field]);
      if (name === null) continue;
      if (!seriesIndex.has(name)) { seriesIndex.set(name, seriesNames.length); seriesNames.push(name); }
    }
  }
  // A mark with no color= on a chart that has one (an average over stacked bars) is a series of its own,
  // named by its text in quotes or by what it measures, so it never borrows the first series' colour and name.
  const extra = new Map();
  if (colorField) for (const l of kept) {
    if (l.channels.color || l.channels.y2 || !['bar', 'line', 'area', 'point'].includes(l.mark)) continue;
    const name = l.label || measureLabel(l.channels.y.stat, l.channels.y.field, l.channels.y.arg);
    if (!seriesIndex.has(name)) { seriesIndex.set(name, seriesNames.length); seriesNames.push(name); }
    extra.set(l, seriesIndex.get(name));
  }
  // No color= but several measures: each measure is its own series, named in the legend.
  const measureKey = (l) => `${l.channels.y.stat || ''}(${l.channels.y.field || ''}${l.channels.y.arg ? `,${l.channels.y.arg}` : ''})`;
  const measureName = (yc) => measureLabel(yc.stat, yc.field, yc.arg);
  let byMeasure = null;
  if (!colorField && !hasWaterfall) {
    const ms = [];
    for (const l of kept) {
      if (l.mark === 'text' || l.mark === 'rule' || l.channels.y2) continue;
      if (!ms.some((q) => q.key === measureKey(l))) ms.push({ key: measureKey(l), name: l.label || measureName(l.channels.y) });
    }
    if (ms.length > LIMITS.series) return fail(kept[0].line, 1, 'too_many_series', `This chart layers ${ms.length} measures; at most ${LIMITS.series} colours can be told apart.`);
    if (ms.length > 1) { byMeasure = new Map(ms.map((q, i) => [q.key, i])); seriesNames = ms.map((q) => q.name); }
  }
  if (seriesNames.length > LIMITS.series) {
    return fail(kept[0].line, kept[0].channels.color ? kept[0].channels.color.col : 1, 'too_many_series',
      `"${colorField}" has ${seriesNames.length} values; a chart can tell at most ${LIMITS.series} colours apart. Group the small ones into "Other", or split into several charts${chart.facet ? '' : ' with facet='}.`);
  }
  if (seriesNames.length > 5) diags.push(diag(kept[0].line, 1, 'too_many_series', 'warn', `${seriesNames.length} series is hard to read. Five or fewer is better.`));
  const hidden = hasWaterfall ? new Set() : hiddenSeries(opts.view, seriesNames);
  if (hasWaterfall) seriesNames = kept[0].total ? ['Increase', 'Decrease', 'Total'] : ['Increase', 'Decrease'];

  const xKeys = [];
  const xSeen = new Set();
  let unsorted = false;
  const lastX = new Map(); // order is judged within a series: rows grouped by series are still in order
  for (const { r } of use) {
    const k = xOf(r);
    if (k === null) continue;
    if (kind === 'band' && !xSeen.has(k)) { xSeen.add(k); xKeys.push(k); }
    const v = xField ? r[xField] : null;
    if (typeof v === 'number' && !binned) {
      const g = colorField ? r[colorField] : '';
      if (lastX.has(g) && v < lastX.get(g)) unsorted = true;
      lastX.set(g, v);
    }
  }
  if (kind === 'band' && xCol.type !== 'category' && unsorted) {
    // dates and numbers on a band axis read best in order
    const order = new Map();
    for (const { r } of use) if (r[xField] !== null) order.set(xOf(r), r[xField]);
    xKeys.sort((a, b) => order.get(a) - order.get(b));
  }
  if (xCol.type === 'date' && unsorted) diags.push(diag(raw.line, 1, 'unsorted_time', 'noted', `Rows are not in date order; the chart draws them sorted by "${xField}".`));

  let markCount = 0;
  const planned = [];
  let percent = false;
  let sizeMax = 0;
  let sizeField = null;
  for (const layer of kept) {
    const { y, color, y2, size, label } = layer.channels;
    const m = layer.mark;
    const yCol = y.field === null ? null : col(y.field);
    const wf = y.stat === 'waterfall';
    const win = DELTAS.includes(y.stat) ? y.stat : null;
    const delta = SIGNED.includes(win) ? win : null;
    const fn = wf || win || !y.stat ? 'sum' : y.stat;
    const yOf = (r) => {
      if (y.field === null) return 1;
      const v = r[y.field];
      return v === null ? null : yCol.yearLike ? yearOf(v) : v;
    };
    const colorCol = color ? col(color.field) : null;
    const own = extra.has(layer) ? extra.get(layer) : byMeasure && byMeasure.has(measureKey(layer)) ? byMeasure.get(measureKey(layer)) : 0;
    const seriesOf = (r) => {
      if (!color) return own;
      const k = keyOf(colorCol, r[color.field]);
      return k === null ? -1 : seriesIndex.get(k);
    };
    const perRow = (m === 'point' || m === 'text') && !y.stat;
    const range = !!y2 && !perRow;
    let items = [];
    if (perRow) {
      for (const { r, line } of use) {
        const xv = xOf(r); const yv = yOf(r); const s = seriesOf(r);
        if (xv === null || yv === null || s < 0) continue;
        const key = { ...facetKey };
        for (const c of columns) if (c.type !== 'number' && r[c.name] !== null) key[c.name] = keyOf(c, r[c.name]);
        const it = { x: xv, series: s, y0: yv, y1: yv, value: yv, row: line, key };
        if (size && m === 'point') {
          const sv = r[size.field];
          if (sv === null) continue;
          it.size = sv; sizeMax = Math.max(sizeMax, sv); sizeField = size.field;
        }
        if (label) {
          const lv = r[label.field];
          if (lv === null) continue;
          it.label = cellText(col(label.field), lv);
        }
        items.push(it);
      }
    } else {
      const groups = new Map();
      for (const { r, line } of use) {
        const xv = xOf(r); const yv = yOf(r); const s = seriesOf(r);
        if (xv === null || s < 0) continue;
        if (yv === null && y.stat !== 'count') continue;
        const v2 = range ? r[y2.field] : 0;
        if (v2 === null) continue;
        const gk = `${s}\u0000${xv}`;
        let g = groups.get(gk);
        if (!g) {
          const key = { ...facetKey };
          if (xField && !binned) key[xField] = keyOf(xCol, r[xField]);
          if (color) key[color.field] = seriesNames[s];
          g = { x: xv, series: s, values: [], values2: [], row: line, key };
          groups.set(gk, g);
        }
        g.values.push(yv);
        g.values2.push(v2);
      }
      let implicit = false;
      for (const g of groups.values()) {
        if (m === 'box') {
          const b = boxStats(g.values);
          items.push({ x: g.x, series: g.series, y0: b.q1, y1: b.q3, value: b.med, row: g.row, key: g.key, box: b });
          continue;
        }
        if (g.values.length > 1 && !y.stat) implicit = true;
        const value = AGG[fn](g.values);
        if (range) {
          const top = AGG[fn](g.values2);
          items.push({ x: g.x, series: g.series, y0: value, y1: top, value: top - value, row: g.row, key: g.key });
        } else items.push({ x: g.x, series: g.series, y0: 0, y1: value, value, row: g.row, key: g.key });
      }
      if (implicit) diags.push(diag(layer.line, y.col, 'implicit_sum', 'noted', `Several rows share the same x${color ? ' and colour' : ''}; their "${y.field}" values were added up. Write y=sum(${y.field}) to say so, or another function such as mean.`));
    }

    if (hidden.size) items = items.filter((it) => !hidden.has(seriesNames[it.series]));

    // change(), growth(), running(), rolling(), share() and index() read along x within each series.
    if (win) {
      const order = kind === 'band' ? new Map(xKeys.map((k, i) => [k, i])) : null;
      const had = items.length;
      items = applyWindow(items, win, y.arg, order ? (k) => order.get(k) : (k) => k);
      if (!items.length && had) diags.push(diag(layer.line, y.col, 'missing_data', 'warn', `${win}() needs at least ${windowNeeds(win, y.arg)} values along x${win === 'share' || win === 'index' ? ' and a total that is not zero' : ''}; nothing was drawn for it.`));
    }

    let position = layer.position;
    if (chart.polar && m === 'bar') position = position === 'percent' ? 'percent' : 'stack';
    const canStack = (m === 'bar' || m === 'area') && !range && !wf;
    const canDodge = m === 'bar' && !wf;
    if (position !== 'none' && (position === 'dodge' ? !canDodge : !canStack)) {
      diags.push(diag(layer.line, 1, 'bad_value', 'noted', `${position === 'dodge' ? 'dodge' : 'stack'} applies to ${position === 'dodge' ? 'bars' : 'bars and areas that start from zero'}; it was ignored on this ${m}.`));
      position = 'none';
    }
    if (m === 'box' && color) position = 'dodge';
    if (position === 'stack' || position === 'percent') {
      const byX = new Map();
      for (const it of items) { if (!byX.has(it.x)) byX.set(it.x, []); byX.get(it.x).push(it); }
      for (const group of byX.values()) {
        group.sort((a, b) => a.series - b.series);
        const total = group.reduce((a, it) => a + Math.abs(it.value), 0);
        let pos = 0; let neg = 0;
        for (const it of group) {
          const v = position === 'percent' ? (total ? (Math.abs(it.value) / total) * 100 : 0) : it.value;
          if (v >= 0) { it.y0 = pos; pos += v; it.y1 = pos; } else { it.y0 = neg; neg += v; it.y1 = neg; }
          if (position === 'percent') it.share = v;
        }
      }
      if (position === 'percent') percent = true;
    }
    // order along x
    if (kind === 'band') {
      const order = new Map(xKeys.map((k, i) => [k, i]));
      items.sort((a, b) => order.get(a.x) - order.get(b.x) || a.series - b.series);
    } else if (!perRow) items.sort((a, b) => a.x - b.x || a.series - b.series);
    if (binned) for (const it of items) { it.x0 = edges[it.x]; it.x1 = edges[it.x + 1]; it.x = (it.x0 + it.x1) / 2; it.key[xField] = `${it.x0}..${it.x1}`; }
    if (wf) {
      let run = 0;
      for (const it of items) { it.y0 = run; run += it.value; it.y1 = run; it.series = it.value >= 0 ? 0 : 1; }
      if (layer.total) {
        const key = xKeys.includes('Total') ? 'Grand total' : 'Total';
        xKeys.push(key);
        items.push({ x: key, series: 2, y0: 0, y1: run, value: run, row: layer.line, total: true, key: { ...facetKey, [xField || 'x']: key } });
      }
    }

    markCount += items.length;
    const unit = y.stat === 'count' || win === 'index' || !yCol ? null : PERCENT.includes(win) ? { pre: '', suf: '%' } : yCol.unit || null;
    planned.push({ mark: m, position, items, line: layer.line, said: layer.label || '', yField: y.field, stat: y.stat, curve: layer.curve, range, waterfall: wf, delta, window: win, measure: win ? measureLabel(win, y.field, y.arg) : '', pre: unit ? unit.pre : '', suf: unit ? unit.suf : '', sized: !!sizeField && m === 'point', sort: layer.sort, neutral: !!byMeasure && range, y2Field: range ? y2.field : null, colorField: color ? color.field : null });
  }

  // A change has no first period, so its empty slot is dropped when nothing else is drawn there.
  if (kind === 'band' && planned.some((p) => p.window)) {
    const drawn = new Set();
    for (const p of planned) for (const it of p.items) drawn.add(it.x);
    for (let i = xKeys.length - 1; i >= 0; i--) if (!drawn.has(xKeys[i])) xKeys.splice(i, 1);
  }
  const sorter = kept.find((q) => q.sort);
  if (sorter && kind === 'band' && !hasWaterfall) {
    const pl = planned[kept.indexOf(sorter)];
    if (sorter.sort === 'y' || sorter.sort === '-y') {
      const totals = new Map();
      for (const it of pl.items) totals.set(it.x, (totals.get(it.x) || 0) + it.value);
      const dir = sorter.sort === 'y' ? 1 : -1;
      xKeys.sort((a, b) => dir * ((totals.get(a) || 0) - (totals.get(b) || 0)));
      const order = new Map(xKeys.map((k, i) => [k, i]));
      for (const p of planned) p.items.sort((a, b) => order.get(a.x) - order.get(b.x) || a.series - b.series);
    }
  }
  const fullKeys = kind === 'band' ? [...xKeys] : null;
  const zoomed = !binned && !chart.polar && applyView(opts.view, kind, xKeys, planned);
  if (zoomed) markCount = planned.reduce((a, p) => a + p.items.length, 0);
  if (markCount > LIMITS.marks) return fail(chart.line, 1, 'limit_marks', `This chart would draw ${markCount} marks; the limit is ${LIMITS.marks}. Aggregate with a function such as y=mean(...).`);
  if (!markCount) return fail(chart.line, 1, 'missing_data', 'No row has a value for both x and y.');

  // Polar charts come in two shapes: one ring of slices, or a web of spokes.
  if (chart.polar) {
    const bars = planned.filter((p) => p.mark === 'bar');
    if (bars.length) {
      if (planned.length > 1) return fail(planned[1].line, 1, 'bad_value', 'A pie or donut takes one bar mark.');
      if (xKeys.length > 1) return fail(bars[0].line, 1, 'bad_value', 'A pie draws one ring: put the slices on color=, not x=. For example: pie x=category y=value');
      if (bars[0].items.some((it) => it.value < 0)) return fail(bars[0].line, 1, 'bad_value', 'A pie cannot show negative values. A bar chart can.');
      if (!bars[0].items.some((it) => it.value > 0)) return fail(bars[0].line, 1, 'missing_data', 'Every slice is zero, so there is no pie to draw.');
    } else {
      const odd = planned.find((p) => p.mark !== 'line' && p.mark !== 'area' && p.mark !== 'point');
      if (odd) return fail(odd.line, 1, 'bad_value', `A radar takes line, area and point marks; ${odd.mark} was found.`);
      if (xKeys.length < 3) return fail(planned[0].line, 1, 'bad_value', 'A radar needs at least three categories on x.');
    }
  }

  // y domain
  let lo = Infinity; let hi = -Infinity; let least = Infinity;
  const see = (v) => { lo = Math.min(lo, v); hi = Math.max(hi, v); };
  for (const p of planned) {
    const based = p.mark === 'bar' || p.mark === 'area' || p.mark === 'rule';
    for (const it of p.items) {
      if (it.box) {
        see(it.box.lo); see(it.box.hi);
        for (const o of it.box.outliers) see(o);
        least = Math.min(least, it.box.lo, ...it.box.outliers);
        continue;
      }
      see(it.y1);
      least = Math.min(least, it.y1);
      if (based) see(it.y0);
      if (p.range || p.waterfall) least = Math.min(least, it.y0);
    }
  }
  for (const r of refs) { see(r.value); least = Math.min(least, r.value); }
  let notes = [];
  if (chart.notes && chart.notes.length) {
    if (chart.polar || chart.bare) for (const n of chart.notes) diags.push(diag(n.line, n.col, 'bad_value', 'warn', `${n.kind} needs a chart with axes, so it was left out here.`));
    else notes = planNotes(chart, planned, { kind, xKeys, binned, seriesNames, diags, fullKeys, quiet: zoomed });
    for (const n of notes) for (const v of n.kind === 'trend' ? [n.ay, n.by] : n.kind === 'callout' ? [n.y] : n.kind === 'band' && n.axis === 'y' ? [n.from, n.to] : []) { see(v); least = Math.min(least, v); }
  }
  const needsZero = chart.polar || planned.some((p) => p.delta || ((p.mark === 'bar' || p.mark === 'area' || p.mark === 'rule') && !p.range));
  const ys = chart.scales.filter((s) => s.channel === 'y');
  const yDomainSet = ys.map((s) => s.domain).filter(Boolean).pop();
  const zeroSet = ys.map((s) => s.zero).filter((z) => z !== undefined).pop();
  let log = ys.some((s) => s.log) && !percent && !chart.polar;
  if (log && !(least > 0)) {
    const s = ys.find((q) => q.log);
    diags.push(diag(s.line, 1, 'bad_value', 'error', 'A log scale needs every value above zero; this chart has zero or negative values, so a plain scale was used.'));
    log = false;
  }
  if (!log && (needsZero || zeroSet === true)) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
  let ticks; let domain;
  if (percent) { ticks = [0, 25, 50, 75, 100]; domain = [0, 100]; } else if (log) {
    const s = ys.find((q) => q.log);
    if (planned.some((p) => p.mark === 'bar' || p.mark === 'area')) diags.push(diag(s.line, 1, 'log_bar_axis', 'warn', 'Bars and areas show size by length, and a log scale has no zero to measure from. Points or a line read more honestly here.'));
    ticks = logTicks(yDomainSet && yDomainSet[0] > 0 ? yDomainSet[0] : least, yDomainSet && yDomainSet[0] > 0 ? yDomainSet[1] : hi);
    domain = [ticks[0], ticks[ticks.length - 1]];
  } else if (yDomainSet) {
    domain = yDomainSet;
    ticks = niceTicks(domain[0], domain[1]).filter((t) => t >= domain[0] && t <= domain[1]);
    if (needsZero && (domain[0] > 0 || domain[1] < 0)) {
      const s = ys.find((q) => q.domain === yDomainSet);
      diags.push(diag(s.line, 1, 'truncated_bar_axis', 'warn', 'Bars and areas show size by their length from zero. An axis that does not start at zero makes differences look bigger than they are.'));
    }
  } else {
    ticks = niceTicks(lo, hi);
    domain = [ticks[0], ticks[ticks.length - 1]];
  }

  // x axis
  const x = { field: xField, kind, type: xCol.type, grain: xCol.grain };
  if (kind === 'band') {
    x.keys = xKeys;
  } else if (binned) {
    x.binned = true;
    x.domain = [edges[0], edges[edges.length - 1]];
    x.ticks = edges.length <= 11 ? edges : niceTicks(edges[0], edges[edges.length - 1]);
  } else {
    let a = Infinity; let b = -Infinity;
    for (const p of planned) for (const it of p.items) { a = Math.min(a, it.x); b = Math.max(b, it.x); }
    if (kind === 'time') {
      const tt = timeTicks(a, b, 6, xCol.grain);
      x.domain = a === b ? [a - 43200000, b + 43200000] : [a, b];
      x.ticks = tt.values; x.unit = tt.unit;
    } else {
      x.ticks = niceTicks(a, b);
      x.domain = [x.ticks[0], x.ticks[x.ticks.length - 1]];
    }
  }

  const first = planned[0];
  const yLabel = byMeasure ? '' : first.range ? `${first.yField} to ${first.y2Field}` : percent ? `Share of ${first.yField || 'rows'} (%)` : measureLabel(first.stat, first.yField, kept[0].channels.y.arg);
  const measured = planned.filter((p) => p.mark !== 'text');
  const sameUnit = measured.length > 0 && measured.every((p) => p.pre === measured[0].pre && p.suf === measured[0].suf);
  const plan = {
    title: chart.title, id: chart.id, flip: chart.flip && !chart.polar, polar: chart.polar, inner: chart.inner, bare: chart.bare,
    x, y: { label: yLabel, domain, ticks, percent, log, fixed: !!yDomainSet, pre: sameUnit && !percent ? measured[0].pre : '', suf: sameUnit && !percent ? measured[0].suf : '' },
    series: seriesNames.map((name) => (hidden.has(name) ? { name, hidden: true } : { name })), colorField, zoomed,
    size: sizeField ? { field: sizeField, max: sizeMax } : null,
    refs, notes, layers: planned,
  };
  plan.form = formOf(planned, chart, x);
  assignAddresses(plan, facetKey);
  return { plan, diagnostics: diags };
}

// One plan per facet value, then shared axes so the panels can be compared.
export function planFacets(chart, datasets, opts = {}) {
  const diags = [];
  const fail = (line, col, code, message) => ({ facets: null, diagnostics: [...diags, diag(line, col || 1, code, 'error', message)], error: message });
  const d = resolveData(chart, datasets);
  if (d.error) return fail(d.line, 1, 'missing_data', d.error);
  const fc = d.columns.find((c) => c.name === chart.facet);
  if (!fc) {
    const names = d.columns.map((c) => c.name);
    const near = nearest(chart.facet, names);
    return fail(chart.line, chart.facetCol, 'unknown_field', `No column named "${chart.facet}".${near ? ` Did you mean "${near}"?` : ` Columns are: ${names.join(', ')}.`}`);
  }
  const values = [];
  const seen = new Set();
  for (const r of d.rows) {
    const k = keyOf(fc, r[chart.facet]);
    if (k !== null && !seen.has(k)) { seen.add(k); values.push(k); }
  }
  if (!values.length) return fail(chart.line, chart.facetCol, 'missing_data', `No row has a value for "${chart.facet}".`);
  if (values.length > LIMITS.facets) return fail(chart.line, chart.facetCol, 'too_many_facets', `"${chart.facet}" has ${values.length} values; a chart splits into at most ${LIMITS.facets} panels.`);
  const facets = values.map((value) => {
    const r = planChart(chart, datasets, { only: { field: chart.facet, value }, view: opts.view });
    diags.push(...r.diagnostics);
    return { name: value, plan: r.plan, error: r.error };
  });
  const plans = facets.map((f) => f.plan).filter(Boolean);
  if (!plans.length) return { facets: null, diagnostics: diags, error: facets[0].error };
  unify(plans);
  return { facets, diagnostics: diags };
}

function unify(plans) {
  const p0 = plans[0];
  if (p0.shape) return;
  if (p0.cells) {
    const lo = Math.min(...plans.map((p) => p.color.domain[0]));
    const hi = Math.max(...plans.map((p) => p.color.domain[1]));
    for (const p of plans) p.color.domain = [lo, hi];
    return;
  }
  const pie = p0.polar && p0.layers[0].mark === 'bar';
  if (!pie && !p0.y.percent && !p0.y.fixed) {
    const lo = Math.min(...plans.map((p) => p.y.domain[0]));
    const hi = Math.max(...plans.map((p) => p.y.domain[1]));
    const ticks = p0.y.log ? logTicks(lo, hi) : niceTicks(lo, hi);
    for (const p of plans) { p.y.ticks = ticks; p.y.domain = [ticks[0], ticks[ticks.length - 1]]; }
  }
  if (pie || plans.some((p) => p.layers.some((l) => l.waterfall || l.sort))) return;
  if (p0.x.kind === 'band') {
    const keys = [];
    const seen = new Set();
    for (const p of plans) for (const k of p.x.keys) if (!seen.has(k)) { seen.add(k); keys.push(k); }
    if (p0.x.type === 'date') keys.sort();
    else if (p0.x.type === 'number') keys.sort((a, b) => Number(a) - Number(b));
    for (const p of plans) p.x.keys = keys;
  } else if (!p0.x.binned) {
    const a = Math.min(...plans.map((p) => p.x.domain[0]));
    const b = Math.max(...plans.map((p) => p.x.domain[1]));
    for (const p of plans) {
      if (p.x.kind === 'time') { const tt = timeTicks(a, b, 4, p.x.grain); p.x.domain = [a, b]; p.x.ticks = tt.values; p.x.unit = tt.unit; } else { p.x.ticks = niceTicks(a, b); p.x.domain = [p.x.ticks[0], p.x.ticks[p.x.ticks.length - 1]]; }
    }
  }
}
