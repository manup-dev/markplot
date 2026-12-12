// Source text to a document tree plus problems. Never throws.
import { lexLine } from './lex.js';
import { splitCsv } from './csv.js';
import { LIMITS, diag, sortDiags } from './limits.js';
import { PALETTE_NAMES } from './theme.js';
import { WINDOWS } from './window.js';

export const MARKS = ['bar', 'line', 'area', 'point', 'cell', 'rule', 'text', 'box'];
export const CHANNELS = ['x', 'y', 'color', 'size', 'y2', 'label'];
export const STATS = ['sum', 'count', 'mean', 'median', 'min', 'max'];
// Functions that read along x, such as change(col), growth(col), running(col) and rolling(col, 7): see window.js.
export const DELTAS = WINDOWS;
const FUNCS = [...STATS, ...DELTAS, 'bin', 'waterfall'];
const ALIAS = { pct_change: 'growth', percent_change: 'growth', diff: 'change', delta: 'change', cumsum: 'running', cumulative: 'running', moving_average: 'rolling', ma: 'rolling', percent_of_total: 'share' };
// Charts with their own layout: one mark, no shared axes.
export const SHAPES = ['funnel', 'gauge', 'treemap', 'sankey', 'stat'];
// Lines drawn over a chart that are not data marks. A rule at an x value (rule x=2026-03 "Launch") is one too.
export const NOTES = ['trend', 'callout', 'band'];
// Chart names people and models already know. Each is rewritten to a mark plus settings.
export const SUGAR = {
  column: { mark: 'bar' }, scatter: { mark: 'point' }, bubble: { mark: 'point' },
  heatmap: { mark: 'cell' }, boxplot: { mark: 'box' },
  histogram: { mark: 'bar', histogram: true },
  pie: { mark: 'bar', pie: true }, donut: { mark: 'bar', pie: true, inner: 0.6 },
  radar: { mark: 'line', polar: true },
  waterfall: { mark: 'bar', waterfall: true },
  lollipop: { mark: 'rule', lollipop: true },
  sparkline: { mark: 'line', bare: true },
  funnel: { mark: 'funnel' }, gauge: { mark: 'gauge' }, treemap: { mark: 'treemap' }, sankey: { mark: 'sankey' }, stat: { mark: 'stat' },
};
const HEADERS = { theme: ['light', 'dark', 'auto'], palette: PALETTE_NAMES, dir: ['ltr', 'rtl'] };
// Words the language will take later. Naming them gives a clearer message than "unknown".
const LATER = ['label', 'event', 'highlight', 'link', 'grid', 'stat', 'table', 'select', 'field', 'writes'];

export function slug(s) {
  let out = '';
  let dash = false;
  for (const ch of String(s).toLowerCase()) {
    const ok = (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9');
    if (ok) { out += ch; dash = false; } else if (!dash && out) { out += '-'; dash = true; }
    if (out.length >= 40) break;
  }
  while (out.endsWith('-')) out = out.slice(0, -1);
  return out;
}

// "sum(tickets)" → {field:'tickets', stat:'sum'}; "tickets" → {field:'tickets', stat:null}
function parseChannel(tok) {
  const v = tok.v;
  if (!tok.quoted && v.endsWith(')')) {
    const open = v.indexOf('(');
    if (open > 0) {
      const named = v.slice(0, open);
      const stat = Object.hasOwn(ALIAS, named) ? ALIAS[named] : named;
      const inner = v.slice(open + 1, -1);
      const comma = inner.indexOf(',');
      const field = (comma < 0 ? inner : inner.slice(0, comma)).trim();
      const arg = comma < 0 ? NaN : Number(inner.slice(comma + 1));
      return { field: field || null, stat, arg: Number.isFinite(arg) ? arg : null, known: FUNCS.includes(stat) };
    }
  }
  return { field: v, stat: null, known: true };
}

function parseRange(v) {
  const i = v.indexOf('..');
  if (i < 1) return null;
  const a = Number(v.slice(0, i));
  const b = Number(v.slice(i + 2));
  return Number.isFinite(a) && Number.isFinite(b) && a < b ? [a, b] : null;
}

function run(source) {
  const diags = [];
  const doc = { headers: {}, datasets: {}, charts: [] };
  const usedIds = new Map();
  let lines = String(source).split('\n');
  if (lines.length > LIMITS.lines) {
    diags.push(diag(LIMITS.lines + 1, 1, 'limit_lines', 'error', `Only the first ${LIMITS.lines} lines are read.`));
    lines = lines.slice(0, LIMITS.lines);
  }
  let chart = null;       // chart being filled
  let chartIndent = 0;
  let block = null;       // open data block: { indent, raw }

  const newRaw = (name, line) => ({ name, line, header: null, rows: [], rowLines: [] });

  for (let n = 0; n < lines.length; n++) {
    const lineNo = n + 1;
    let text = lines[n];
    if (text.endsWith('\r')) text = text.slice(0, -1);
    if (text.length > LIMITS.lineLength) {
      diags.push(diag(lineNo, 1, 'limit_line_length', 'error', `Line is longer than ${LIMITS.lineLength} characters and was skipped.`));
      continue;
    }
    const trimmed = text.trim();
    if (!trimmed || trimmed.startsWith('//')) continue;
    let indent = 0;
    while (text[indent] === ' ') indent++;
    if (text[indent] === '\t') {
      diags.push(diag(lineNo, indent + 1, 'bad_indent', 'error', 'Indent with spaces, not tabs.'));
      continue;
    }

    // Rows of an open data block are CSV, not tokens.
    if (block && indent > block.indent) {
      const raw = block.raw;
      const cells = splitCsv(trimmed);
      if (!raw.header) {
        if (cells.length > LIMITS.columns) {
          diags.push(diag(lineNo, 1, 'limit_columns', 'error', `Only the first ${LIMITS.columns} columns are read.`));
          cells.length = LIMITS.columns;
        }
        raw.header = cells;
      } else if (cells.length !== raw.header.length && !(cells.length > raw.header.length && raw.header.length === LIMITS.columns)) {
        diags.push(diag(lineNo, 1, 'ragged_row', 'warn', `Row has ${cells.length} cells but the header has ${raw.header.length}; the row was skipped.`));
      } else if (raw.rows.length >= LIMITS.rows) {
        if (raw.rows.length === LIMITS.rows && !raw.over) {
          raw.over = true;
          diags.push(diag(lineNo, 1, 'limit_rows', 'error', `Only the first ${LIMITS.rows} rows are read.`));
        }
      } else {
        raw.rows.push(cells.slice(0, raw.header.length));
        raw.rowLines.push(lineNo);
      }
      continue;
    }
    block = null;

    const lx = lexLine(text);
    if (lx.error) {
      diags.push(diag(lineNo, lx.col || 1, 'bad_token', 'error', 'A quote is opened but never closed.'));
      continue;
    }
    const toks = lx.tokens;
    if (!toks.length) continue;
    const head = toks[0];

    if (head.t === 'at') {
      const allowed = HEADERS[head.v];
      const val = toks[1] && toks[1].t === 'word' ? toks[1].v : null;
      if (!allowed) diags.push(diag(lineNo, head.col, 'unknown_attr', 'warn', `Unknown header @${head.v}.`));
      else if (!allowed.includes(val)) diags.push(diag(lineNo, head.col, 'bad_value', 'warn', `@${head.v} takes one of: ${allowed.join(', ')}.`));
      else doc.headers[head.v] = val;
      continue;
    }
    if (head.t !== 'word') {
      diags.push(diag(lineNo, head.col, 'unknown_block', 'error', 'A line starts with a word such as chart, data or a mark.'));
      continue;
    }
    const word = head.v;
    const inside = chart && indent > chartIndent;

    if (word === 'data') {
      if (inside) {
        chart.inline = newRaw(null, lineNo);
        block = { indent, raw: chart.inline };
      } else {
        const nameTok = toks[1];
        const name = nameTok && nameTok.t === 'word' ? nameTok.v : null;
        chart = null;
        if (!name) {
          diags.push(diag(lineNo, head.col, 'bad_value', 'error', 'A data block outside a chart needs a name: data sales'));
          block = { indent, raw: newRaw('', lineNo) };
        } else {
          if (doc.datasets[name]) diags.push(diag(lineNo, nameTok.col, 'duplicate_id', 'error', `Dataset "${name}" is defined twice; the later one is used.`));
          doc.datasets[name] = newRaw(name, lineNo);
          block = { indent, raw: doc.datasets[name] };
        }
      }
      continue;
    }

    if (word === 'chart') {
      if (doc.charts.length >= LIMITS.charts) {
        if (doc.charts.length === LIMITS.charts && !doc.over) {
          doc.over = true;
          diags.push(diag(lineNo, 1, 'limit_charts', 'error', `Only the first ${LIMITS.charts} charts are drawn.`));
        }
        chart = { layers: [], scales: [], dropped: true };
        chartIndent = indent;
        continue;
      }
      chart = { title: '', id: '', idExplicit: false, line: lineNo, flip: false, polar: false, inner: 0, bare: false, facet: null, cols: 0, data: null, inline: null, layers: [], scales: [], notes: [] };
      chartIndent = indent;
      for (const t of toks.slice(1)) {
        if (t.t === 'label' && !chart.title) chart.title = t.v;
        else if (t.t === 'id' && t.v) { chart.id = slug(t.v) || t.v; chart.idExplicit = true; chart.idCol = t.col; }
        else if (t.t === 'word' && (t.v === 'flip' || t.v === 'polar' || t.v === 'bare')) chart[t.v] = true;
        else if (t.t === 'kv' && t.k === 'data') chart.data = t.v;
        else if (t.t === 'kv' && t.k === 'facet' && t.v) { chart.facet = t.v; chart.facetCol = t.col; }
        else if (t.t === 'kv' && t.k === 'cols' && Number(t.v) >= 1 && Number(t.v) <= 6) chart.cols = Math.floor(Number(t.v));
        else if (t.t === 'kv' && t.k === 'inner' && Number(t.v) >= 0 && Number(t.v) < 1) chart.inner = Number(t.v);
        else if (t.t === 'kv' && (t.k === 'cols' || t.k === 'inner')) diags.push(diag(lineNo, t.col, 'bad_value', 'warn', t.k === 'cols' ? 'cols is a whole number from 1 to 6.' : 'inner is a share of the radius, from 0 up to 1: inner=0.6'));
        else diags.push(diag(lineNo, t.col, 'unknown_attr', 'warn', `chart does not take "${t.t === 'kv' ? t.k : t.v}".`));
      }
      if (!chart.title) diags.push(diag(lineNo, head.col, 'missing_title', 'warn', 'Give the chart a title in quotes; it is also what a screen reader announces.'));
      if (chart.idExplicit) {
        if (usedIds.has(chart.id)) diags.push(diag(lineNo, chart.idCol, 'duplicate_id', 'error', `#${chart.id} is already used on line ${usedIds.get(chart.id)}.`));
      } else {
        chart.id = slug(chart.title) || `chart-${doc.charts.length + 1}`;
      }
      let id = chart.id;
      for (let k = 2; usedIds.has(id); k++) id = `${chart.id}-${k}`;
      chart.id = id;
      usedIds.set(id, lineNo);
      doc.charts.push(chart);
      continue;
    }

    if (!inside) {
      chart = null;
      const hint = MARKS.includes(word) || NOTES.includes(word) || Object.hasOwn(SUGAR, word) ? ` Put "${word}" inside a chart block.` : LATER.includes(word) ? ` "${word}" is not supported in this version.` : '';
      diags.push(diag(lineNo, head.col, 'unknown_block', 'error', `Unknown block "${word}".${hint}`));
      continue;
    }
    if (chart.dropped) continue;

    if (word === 'scale') {
      const ch = toks[1] && toks[1].t === 'word' ? toks[1].v : null;
      if (ch !== 'x' && ch !== 'y') {
        diags.push(diag(lineNo, head.col, 'bad_value', 'error', 'scale needs a channel: scale y domain=0..500'));
        continue;
      }
      const sc = { channel: ch, line: lineNo };
      for (const t of toks.slice(2)) {
        if (t.t === 'kv' && t.k === 'domain') {
          const r = parseRange(t.v);
          if (r) sc.domain = r; else diags.push(diag(lineNo, t.col, 'bad_value', 'error', 'domain is two numbers, low first: domain=0..500'));
        } else if (t.t === 'kv' && t.k === 'zero' && (t.v === 'true' || t.v === 'false')) sc.zero = t.v === 'true';
        else if (t.t === 'word' && t.v === 'log' && ch === 'y') sc.log = true;
        else diags.push(diag(lineNo, t.col, 'unknown_attr', 'warn', `scale does not take "${t.t === 'kv' ? t.k : t.v}".`));
      }
      chart.scales.push(sc);
      continue;
    }

    if (NOTES.includes(word)) {
      // trend ["Name"] [y=column]          a straight line fitted through a mark's values
      // callout x=<value> [y=<number>] [color=<series>] "Text"   a ringed point with words beside it
      // band x=<from>..<to> "Text"  or  band y=<low>..<high> "Text"   a shaded range
      const note = { kind: word, line: lineNo, col: head.col, label: '', id: '', x: null, y: null, color: null };
      const takes = word === 'trend' ? ['y'] : word === 'band' ? ['x', 'y'] : ['x', 'y', 'color'];
      for (const t of toks.slice(1)) {
        if (t.t === 'label' && !note.label) note.label = t.v;
        else if (t.t === 'id' && t.v) note.id = slug(t.v);
        else if (t.t === 'kv' && takes.includes(t.k) && t.v !== '') { note[t.k] = t.v; note[`${t.k}Col`] = t.col; }
        else diags.push(diag(lineNo, t.col, 'unknown_attr', 'warn', `${word} does not take "${t.t === 'kv' ? t.k : t.v}".`));
      }
      if (chart.notes.length >= LIMITS.layers) diags.push(diag(lineNo, head.col, 'limit_layers', 'error', `A chart takes at most ${LIMITS.layers} trend lines and callouts.`));
      else chart.notes.push(note);
      continue;
    }

    const sugar = Object.hasOwn(SUGAR, word) ? SUGAR[word] : null;
    if (!sugar && !MARKS.includes(word)) {
      const hint = LATER.includes(word) ? ` "${word}" is not supported in this version.` : ` Marks are: ${MARKS.join(', ')}. Chart names such as pie, funnel or treemap work too.`;
      diags.push(diag(lineNo, head.col, 'unknown_mark', 'error', `Unknown mark "${word}".${hint}`));
      continue;
    }
    if (chart.layers.length >= LIMITS.layers) {
      diags.push(diag(lineNo, head.col, 'limit_layers', 'error', `A chart takes at most ${LIMITS.layers} marks.`));
      continue;
    }
    const layer = { mark: sugar ? sugar.mark : word, line: lineNo, channels: {}, position: 'none', sort: null, curve: null, total: false, label: '' };
    if (sugar) layer.sugar = word;
    let bins = null;
    for (const t of toks.slice(1)) {
      if (t.t === 'kv' && CHANNELS.includes(t.k)) {
        const c = parseChannel(t);
        if (!c.known) diags.push(diag(lineNo, t.col, 'bad_value', 'error', `Unknown function "${c.stat}". Functions are: ${[...STATS, ...DELTAS].join(', ')}.`));
        else layer.channels[t.k] = { field: c.field, stat: c.stat, arg: c.arg === undefined ? null : c.arg, col: t.col };
      } else if (t.t === 'kv' && (t.k === 'from' || t.k === 'to') && word === 'sankey' && t.v !== '') layer.channels[t.k] = { field: t.v, stat: null, arg: null, col: t.col };
      else if (t.t === 'kv' && t.k === 'stack' && (t.v === 'percent' || t.v === 'true')) layer.position = t.v === 'percent' ? 'percent' : 'stack';
      else if (t.t === 'kv' && t.k === 'sort' && ['y', '-y', 'x', '-x'].includes(t.v)) layer.sort = t.v;
      else if (t.t === 'kv' && t.k === 'curve' && ['step', 'smooth', 'linear'].includes(t.v)) layer.curve = t.v === 'linear' ? null : t.v;
      else if (t.t === 'kv' && t.k === 'curve') diags.push(diag(lineNo, t.col, 'bad_value', 'warn', 'curve takes one of: linear, step, smooth.'));
      else if (t.t === 'kv' && t.k === 'bins' && Number(t.v) >= 2) bins = Number(t.v);
      else if (t.t === 'label' && !layer.label) layer.label = t.v;
      else if (t.t === 'id' && t.v && word === 'rule') layer.id = slug(t.v);
      else if (t.t === 'word' && t.v === 'total') layer.total = true;
      else if (t.t === 'kv') diags.push(diag(lineNo, t.col, 'unknown_channel', 'error', `Unknown channel "${t.k}". Channels are: ${CHANNELS.join(', ')}.`));
      else if (t.t === 'word' && (t.v === 'stack' || t.v === 'dodge')) layer.position = t.v;
      else diags.push(diag(lineNo, t.col, 'unknown_attr', 'warn', `${word} does not take "${t.v}".`));
    }
    const c = layer.channels;
    if (sugar) {
      if (sugar.histogram) {
        if (c.x && !c.x.stat) { c.x.stat = 'bin'; c.x.arg = bins; }
        if (!c.y) c.y = { field: null, stat: 'count', col: head.col };
      }
      if (sugar.pie) {
        if (c.x && !c.color) { c.color = c.x; delete c.x; }
        layer.position = 'stack';
        chart.polar = true;
        if (sugar.inner && !chart.inner) chart.inner = sugar.inner;
      }
      if (sugar.polar) chart.polar = true;
      if (sugar.bare) chart.bare = true;
      if (sugar.waterfall && c.y && !c.y.stat) c.y.stat = 'waterfall';
    } else if (bins && c.x && c.x.stat === 'bin' && c.x.arg === null) c.x.arg = bins;
    // rule x=2026-03 "Launch": a rule with an x and nothing to measure marks a place on the x axis.
    if (word === 'rule' && c.x && !c.x.stat && !c.y && !c.y2) {
      if (chart.notes.length < LIMITS.layers) chart.notes.push({ kind: 'event', line: lineNo, col: head.col, label: layer.label, id: layer.id || '', x: c.x.field, xCol: c.x.col, y: null, color: null });
      continue;
    }
    chart.layers.push(layer);
    if (sugar && sugar.lollipop) chart.layers.push({ ...layer, mark: 'point', channels: { ...c } });
  }
  doc.charts = doc.charts.filter((c) => !c.dropped);
  delete doc.over;
  return { doc, diagnostics: sortDiags(diags) };
}

export function parse(source) {
  try {
    return run(source == null ? '' : source);
  } catch (e) {
    return { doc: { headers: {}, datasets: {}, charts: [] }, diagnostics: [diag(1, 1, 'internal', 'error', 'The parser failed on this input.')] };
  }
}
