// Picks the painter for a plan, and lays facet panels out in a grid under one shared title and legend.
import { paintChart, paintError } from './paint.js';
import { paintPolar } from './paint-polar.js';
import { paintCells } from './paint-cells.js';
import { paintFunnel, paintGauge } from './paint-shapes.js';
import { paintTreemap } from './paint-treemap.js';
import { paintSankey } from './paint-sankey.js';
import { paintStat } from './paint-stat.js';
import { PAD, FONT, paintHeader, shifted } from './paint-parts.js';
import { fitText } from './measure.js';

const SHAPE = { funnel: paintFunnel, gauge: paintGauge, treemap: paintTreemap, sankey: paintSankey, stat: paintStat };

export function paintPlan(plan, opts = {}) {
  if (plan.shape) return SHAPE[plan.shape](plan, opts);
  if (plan.cells) return paintCells(plan, opts);
  if (plan.polar) return paintPolar(plan, opts);
  return paintChart(plan, opts);
}

export function paintFacets(chart, facets, { width = 640 } = {}) {
  const first = facets.find((f) => f.plan).plan;
  const head = paintHeader({ title: chart.title, id: chart.id, series: first.series }, width);
  const ops = [...head.ops];
  const hits = [];
  const frames = [];
  let top = head.top;
  const pie = first.polar && first.layers[0].mark === 'bar';
  const label = first.cells || pie || first.shape ? '' : first.y.label;
  if (label) { ops.push({ op: 'text', x: PAD, y: top + 8, text: fitText(`${label}, by ${chart.facet}`, FONT, width - 2 * PAD), size: FONT, fill: 'muted' }); top += 16; }
  const n = facets.length;
  const gap = 8;
  let cols = chart.cols || (n <= 3 ? n : n === 4 ? 2 : 3);
  cols = Math.max(1, Math.min(cols, n, Math.floor((width + gap) / (150 + gap)) || 1));
  const w = Math.floor((width - (cols - 1) * gap) / cols);
  for (let i = 0; i < n; i += cols) {
    const row = facets.slice(i, i + cols).map((f) => (f.plan
      ? paintPlan({ ...f.plan, title: f.name, bare: false }, { width: w, height: first.flip ? undefined : 210, sub: true })
      : paintError(`${f.name}: ${f.error || 'This panel could not be drawn.'}`, { width: w })));
    row.forEach((p, k) => {
      ops.push({ op: 'group', cls: 'mp-facet', tx: k * (w + gap), ty: top, ops: p.ops });
      for (const f of p.frames || []) frames.push(shifted(f, k * (w + gap), top));
      for (const h of p.hits || []) hits.push({ ...h, box: [h.box[0] + k * (w + gap), h.box[1] + top, h.box[2], h.box[3]], pin: [h.pin[0] + k * (w + gap), h.pin[1] + top] });
    });
    top += Math.max(...row.map((p) => p.height));
  }
  return { ops, width, height: Math.round(top + 4), hits, frames, legend: head.legend };
}
