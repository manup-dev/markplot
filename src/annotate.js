// Trend lines and callouts: drawn over a chart with axes, named like reference lines (chart/@name),
// and worked out from the marks already planned, so they follow the data when it changes.
import { parseNumber, parseDate } from './data.js';
import { formatNumber } from './scale.js';
import { diag } from './limits.js';
import { slug } from './parse.js';

const FITS = ['bar', 'line', 'area', 'point'];

// Least squares through [x, y] pairs. Null when x never changes.
export function fitLine(pts) {
  const n = pts.length;
  let sx = 0; let sy = 0;
  for (const [x, y] of pts) { sx += x; sy += y; }
  const mx = sx / n; const my = sy / n;
  let num = 0; let den = 0;
  for (const [x, y] of pts) { num += (x - mx) * (y - my); den += (x - mx) * (x - mx); }
  if (!(den > 0)) return null;
  const slope = num / den;
  return { slope, at: (x) => my + slope * (x - mx) };
}

export function planNotes(chart, planned, env) {
  const { kind, xKeys, binned, seriesNames, diags } = env;
  const out = [];
  const warn = (n, col, message) => diags.push(diag(n.line, col || n.col, 'annotation_target_missing', 'warn', message));
  const order = kind === 'band' ? new Map(xKeys.map((k, i) => [k, i])) : null;
  const along = (x) => (order ? order.get(x) : x);

  for (const n of chart.notes || []) {
    if (n.kind === 'trend') {
      const fit = (p) => FITS.includes(p.mark) && !p.range && !p.waterfall;
      const layer = n.y ? planned.find((p) => p.yField === n.y && fit(p)) : planned.find(fit);
      if (!layer) { warn(n, n.yCol, n.y ? `No bar, line, area or point mark measures "${n.y}", so there is nothing for the trend to follow.` : 'trend follows a bar, line, area or point mark; this chart has none.'); continue; }
      if (binned || layer.position === 'percent') { warn(n, 0, binned ? 'A histogram has no trend to draw.' : 'Shares always add up to 100%, so there is no trend to draw. Use stack instead of stack=percent.'); continue; }
      // Stacked marks have one trend, through the totals; otherwise one per series.
      const groups = new Map();
      if (layer.position === 'stack') {
        const totals = new Map();
        for (const it of layer.items) totals.set(it.x, (totals.get(it.x) || 0) + it.value);
        groups.set(-1, [...totals].map(([x, v]) => [along(x), v, x]));
      } else for (const it of layer.items) {
        if (!groups.has(it.series)) groups.set(it.series, []);
        groups.get(it.series).push([along(it.x), it.y1, it.x]);
      }
      const base = n.label || 'Trend';
      let drawn = 0;
      for (const [s, pts] of groups) {
        const line = pts.length >= 2 ? fitLine(pts) : null;
        if (!line) continue;
        let a = pts[0]; let b = pts[0];
        for (const p of pts) { if (p[0] < a[0]) a = p; if (p[0] > b[0]) b = p; }
        const ay = line.at(a[0]); const by = line.at(b[0]);
        const named = groups.size > 1 && seriesNames[s] !== undefined;
        out.push({
          kind: 'trend', series: seriesNames.length > 1 && s >= 0 ? s : -1, ax: a[2], ay, bx: b[2], by,
          label: named ? `${base}, ${seriesNames[s]}` : base,
          stem: (n.id || slug(base) || 'trend') + (named ? `-${slug(seriesNames[s]) || s + 1}` : ''),
          value: by - ay, text: `${formatNumber(ay)} to ${formatNumber(by)}`, line: n.line,
        });
        drawn++;
      }
      if (!drawn) warn(n, 0, 'A trend needs at least two points along x.');
      continue;
    }

    // callout
    if (n.x === null) { diags.push(diag(n.line, n.col, 'missing_channel', 'error', 'callout needs x=, the place on the x axis it points at: callout x=2026-04 "Launch"')); continue; }
    const xv = kind === 'band' ? (order.has(n.x) ? n.x : null) : kind === 'time' ? parseDate(n.x) : parseNumber(n.x);
    if (xv === null) { warn(n, n.xCol, `Nothing on the x axis is "${n.x}".${kind === 'band' && xKeys.length ? ` It has: ${xKeys.slice(0, 8).join(', ')}${xKeys.length > 8 ? ', …' : ''}.` : ''}`); continue; }
    let s = -1;
    if (n.color !== null) {
      s = seriesNames.indexOf(n.color);
      if (s < 0) { warn(n, n.colorCol, `No series is named "${n.color}".${seriesNames.length ? ` Series are: ${seriesNames.join(', ')}.` : ''}`); continue; }
    }
    let yv = null;
    let dip = false;
    if (n.y !== null) {
      yv = parseNumber(n.y);
      if (yv === null) { diags.push(diag(n.line, n.yCol, 'bad_value', 'error', 'On a callout, y is a number: callout x=2026-04 y=120 "Launch"')); continue; }
    } else {
      for (const p of planned) {
        if (p.mark === 'text') continue;
        let found = null;
        for (const it of p.items) if (it.x === xv && (s < 0 || it.series === s) && (!found || it.y1 > found.y1)) found = it;
        if (!found) continue;
        yv = found.y1;
        if (p.mark !== 'bar') {
          const run = p.items.filter((it) => it.series === found.series).sort((a, b) => along(a.x) - along(b.x));
          const i = run.indexOf(found);
          const near = [run[i - 1], run[i + 1]].filter(Boolean);
          dip = near.length > 0 && near.every((it) => it.y1 > yv);
        }
        break;
      }
      if (yv === null) { warn(n, n.xCol, `No mark is drawn at x=${n.x}${s >= 0 ? ` for ${n.color}` : ''}. Add y= to place the callout yourself.`); continue; }
    }
    out.push({ kind: 'callout', dip, series: s, x: xv, y: yv, label: n.label, stem: n.id || slug(n.label) || 'callout', value: yv, text: formatNumber(yv), line: n.line });
  }
  return out;
}
