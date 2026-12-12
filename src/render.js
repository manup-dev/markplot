// Source text to one SVG picture plus problems. Never throws.
import { parse } from './parse.js';
import { planChart, planFacets } from './plan.js';
import { paintError } from './paint.js';
import { paintPlan, paintFacets } from './compose.js';
import { toSvg } from './svg.js';
import { diag, sortDiags } from './limits.js';
import { tableOf } from './table.js';
import { shifted } from './paint-parts.js';

const FORM = {
  bar: 'Bar chart', line: 'Line chart', area: 'Area chart', scatter: 'Scatter plot', bubble: 'Bubble chart', point: 'Scatter plot',
  histogram: 'Histogram', box: 'Box plot', waterfall: 'Waterfall chart', lollipop: 'Lollipop chart', pie: 'Pie chart', donut: 'Donut chart',
  radar: 'Radar chart', heatmap: 'Heatmap', rule: 'Range chart', text: 'Labelled plot',
  funnel: 'Funnel chart', gauge: 'Gauge', treemap: 'Treemap', sankey: 'Sankey diagram', stat: 'Stat tiles',
};

function describe(plan, facet) {
  const kind = FORM[plan.form] || 'Chart';
  const n = plan.series.length;
  const split = facet ? `, one panel per ${facet}` : '';
  if (plan.cells) return `${kind} of ${plan.color.label || 'values'} by ${plan.x.field} and ${plan.yc.field}${split}.`;
  const by = plan.by ? ` from ${plan.by}` : plan.x.field ? ` by ${plan.x.field}` : plan.colorField ? ` by ${plan.colorField}` : '';
  const size = plan.size ? `, sized by ${plan.size.field}` : '';
  const said = (plan.notes || []).filter((q) => q.kind === 'trend' || q.label).slice(0, 4).map((q) => (q.kind === 'trend' ? `${q.label} from ${q.text}` : `${q.label} at ${q.text}`));
  const notes = said.length ? `, with ${said.join('; ')}` : '';
  return `${kind} of ${plan.y.label || 'values'}${by}${size}${n > 1 ? `, ${n} series: ${plan.series.map((s) => s.name).join(', ')}` : ''}${notes}${split}.`;
}

// A short fingerprint of the source, so a host can tell whether a stored map is still current.
function fingerprint(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

// Every address in the picture with where it is, what it says and which source line it came from.
// Rows that are in the data but drew nothing are listed as hidden, so a comment on them is not mistaken for deleted.
function anchorMap(panels, source) {
  const entries = [];
  const frames = [];
  const legend = [];
  for (const p of panels) {
    if (!p.chart) continue;
    const top = p.top || 0;
    for (const f of p.frames || []) frames.push(shifted(f, 0, top));
    for (const l of p.legend || []) legend.push(shifted(l, 0, top));
    entries.push({ address: p.addr, kind: 'chart', parent: null, box: [0, top, p.width, p.height], pin: [p.width - 16, top + 16], label: p.chart.title || p.addr, line: p.chart.line });
    const drawn = new Set();
    for (const h of p.hits || []) {
      drawn.add(h.address);
      entries.push({ ...h, box: [h.box[0], Math.round((h.box[1] + top) * 10) / 10, h.box[2], h.box[3]], pin: [h.pin[0], Math.round((h.pin[1] + top) * 10) / 10] });
    }
    for (const plan of p.plans) for (const layer of plan.layers) for (const it of layer.items) {
      if (drawn.has(it.addr)) continue;
      drawn.add(it.addr);
      entries.push({ address: it.addr, kind: 'datum', parent: layer.seriesAddr && layer.seriesAddr.has(it.series) ? layer.seriesAddr.get(it.series).address : layer.addr, hidden: true, box: null, pin: null, label: it.say, value: it.value, text: it.text, line: it.row });
    }
  }
  return { anchors: 1, source: fingerprint(String(source == null ? '' : source)), entries, frames, legend };
}

export function render(source, opts = {}) {
  try {
    const width = Number.isFinite(opts.width) ? Math.min(2000, Math.max(240, Math.round(opts.width))) : 640;
    const { doc, diagnostics } = parse(source);
    const all = [...diagnostics];
    const theme = opts.theme || doc.headers.theme || 'light';
    // What a reader is looking at for now (a stretch of x, series switched off), per chart id. See view.js.
    const viewOf = (chart) => (opts.view && typeof opts.view === 'object' && Object.hasOwn(opts.view, chart.id) ? opts.view[chart.id] : null);
    const panels = [];
    const titles = [];
    const descs = [];
    // Per chart: what it is in one sentence and what it shows as rows (the text alternative).
    const charts = [];
    for (const chart of doc.charts) {
      if (chart.facet) {
        const r = planFacets(chart, doc.datasets, { view: viewOf(chart) });
        all.push(...r.diagnostics);
        if (r.facets) {
          panels.push({ ...paintFacets(chart, r.facets, { width }), addr: chart.id, chart, plans: r.facets.map((f) => f.plan).filter(Boolean) });
          descs.push(describe(r.facets.find((f) => f.plan).plan, chart.facet));
          charts.push({ id: chart.id, title: chart.title || '', description: descs[descs.length - 1], table: tableOf(r.facets.map((f) => f.plan).filter(Boolean)) });
        } else panels.push(paintError(`${chart.title ? `${chart.title}: ` : ''}${r.error || 'This chart could not be drawn.'}`, { width }));
      } else {
        const r = planChart(chart, doc.datasets, { view: viewOf(chart) });
        all.push(...r.diagnostics);
        if (r.plan) {
          panels.push({ ...paintPlan(r.plan, { width }), addr: chart.id, chart, plans: [r.plan] });
          descs.push(describe(r.plan));
          charts.push({ id: chart.id, title: chart.title || '', description: descs[descs.length - 1], table: tableOf([r.plan]) });
        } else panels.push(paintError(`${chart.title ? `${chart.title}: ` : ''}${r.error || 'This chart could not be drawn.'}`, { width }));
      }
      if (chart.title) titles.push(chart.title);
    }
    if (!doc.charts.length) {
      const first = all.find((d) => d.severity === 'error');
      panels.push(paintError(first ? first.message : 'Nothing to draw yet. Start with: chart "Title"', { width }));
    }
    const palette = typeof opts.palette === 'string' && opts.palette ? opts.palette : doc.headers.palette;
    const svg = toSvg(panels, { theme, palette, title: titles.join('; ') || 'Chart', desc: descs.join(' ') });
    return { svg, diagnostics: sortDiags(all), doc, anchors: anchorMap(panels, source), charts };
  } catch (e) {
    const panels = [paintError('This chart could not be drawn.', {})];
    return { svg: toSvg(panels, { title: 'Chart' }), diagnostics: [diag(1, 1, 'internal', 'error', 'The renderer failed on this input.')], doc: null, anchors: { anchors: 1, source: '', entries: [], frames: [], legend: [] }, charts: [] };
  }
}

export function lint(source) {
  return render(source).diagnostics;
}
