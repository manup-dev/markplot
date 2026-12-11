// markdown-it plugin. The host passes its markdown-it instance and a `defer(env, html)` that stores
// trusted HTML and returns a placeholder, so the figure is spliced in after the host's sanitizer.
// The library never imports markdown-it. The only markup written here is the figure wrapper;
// everything inside it comes from svg.js.
import { render } from './render.js';
import { esc } from './svg.js';
import { THEMES as PALETTES } from './theme.js';

const DARK = PALETTES.dark;

export const MAX_BLOCKS_PER_DOC = 50;
const MAX_INDEX = 9999;

/** The fence language as markdown-it consumers read it: the first word of the info string. */
export function fenceLang(info) {
  return String(info ?? '').trim().split(/\s+/)[0];
}
export const isMarkplotLang = (lang) => lang === 'markplot';

/** What a page needs so a figure sits well in running text. */
export const MARKPLOT_CSS = '.mp-fig{margin:1.5em 0}.mp-fig svg{display:block;max-width:100%;height:auto}.mp-fig [data-mp]{cursor:default}'
  + '.mp-data{font-size:.85em;margin-top:.4em}.mp-data summary{cursor:pointer}.mp-data p{margin:.4em 0}.mp-data table{border-collapse:collapse;margin-top:.4em}'
  + '.mp-data caption{text-align:left;font-weight:600;padding:2px 10px 2px 0}.mp-data th,.mp-data td{padding:2px 10px;text-align:left;border-bottom:1px solid currentColor}.mp-data td.mp-num,.mp-data th.mp-num{text-align:right}';

/** The dark series colours as CSS variables, for a host that draws with theme 'host' and has its own dark mode. */
export const MARKPLOT_DARK_VARS = Object.keys(DARK).filter((k) => k[0] === 's' && k.length === 2).map((k) => `--mp-${k}:${DARK[k]}`).join(';');

const THEMES = ['light', 'dark', 'auto', 'host'];

/**
 * One fence body as a figure. `data-mp-block` is the fence's place among the document's markplot
 * fences: with a mark's `data-mp` address it names that mark in the whole document.
 * With `data: true` a closed "View data" block follows the picture: each chart's one-sentence
 * description and what it shows as a table (the text alternative for readers, crawlers and feeds).
 * Returns { html, anchors, diagnostics }.
 */
export function renderFigure(body, opts = {}) {
  const block = Number.isInteger(opts.blockIndex) && opts.blockIndex >= 0 ? Math.min(opts.blockIndex, MAX_INDEX) : 0;
  const theme = THEMES.includes(opts.theme) ? opts.theme : 'auto';
  const out = render(String(body ?? ''), { theme, width: opts.width });
  const errors = out.diagnostics.filter((d) => d.severity === 'error').length;
  const data = opts.data ? dataBlock(out.charts, typeof opts.dataLabel === 'string' && opts.dataLabel ? opts.dataLabel : 'View data') : '';
  const html = `<figure class="mp-fig" data-mp-block="${block}"${errors ? ` data-mp-errors="${errors}"` : ''}>${out.svg}${data}</figure>\n`;
  return { html, anchors: out.anchors, diagnostics: out.diagnostics, charts: out.charts };
}

const NUMERIC = /^[-+−]?[\d.,\s]+%?$/;

// The text alternative under the picture: one sentence and one table per chart, closed until asked for.
// Every string goes through esc; the classes are fixed.
function dataBlock(charts, label) {
  const parts = [];
  for (const c of charts || []) {
    if (!c.table) continue;
    const { columns, rows, more } = c.table;
    const num = columns.map((_, i) => rows.every((r) => r[i] === '' || NUMERIC.test(r[i])) && rows.some((r) => r[i] !== ''));
    const cls = (i) => (num[i] ? ' class="mp-num"' : '');
    const head = columns.map((h, i) => `<th scope="col"${cls(i)}>${esc(h)}</th>`).join('');
    const body = rows.map((r) => `<tr>${r.map((v, i) => `<td${cls(i)}>${esc(v)}</td>`).join('')}</tr>`).join('');
    const rest = more ? `<p>${esc(`And ${more} more ${more === 1 ? 'row' : 'rows'}.`)}</p>` : '';
    parts.push(`<p>${esc(c.description)}</p><table>${c.title ? `<caption>${esc(c.title)}</caption>` : ''}<thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>${rest}`);
  }
  return parts.length ? `<details class="mp-data"><summary>${esc(label)}</summary>${parts.join('')}</details>` : '';
}

const tooMany = (block) => `<figure class="mp-fig" data-mp-block="${block}"><p>${esc(`Too many chart blocks in one document; only the first ${MAX_BLOCKS_PER_DOC} are drawn.`)}</p></figure>\n`;

export function markplotPlugin(md, opts = {}) {
  const defer = opts && typeof opts.defer === 'function' ? opts.defer : (_env, html) => html;
  // A fresh count per render, even when a host reuses its env.
  if (md.core && md.core.ruler && typeof md.core.ruler.push === 'function') {
    md.core.ruler.push('mp_count', (state) => { if (state && state.env && typeof state.env === 'object') state.env.mpCount = 0; });
  }
  const rules = md.renderer.rules;
  const prev = rules.fence || ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options));
  rules.fence = (tokens, idx, options, env, self) => {
    const t = tokens[idx];
    if (!isMarkplotLang(fenceLang(t.info))) return prev(tokens, idx, options, env, self);
    const scope = env && typeof env === 'object' ? env : {};
    const n = Number.isInteger(scope.mpCount) && scope.mpCount >= 0 ? scope.mpCount : 0;
    scope.mpCount = n + 1;
    // A host that joins separately rendered pages sets env.mpBase per page so block numbers never repeat.
    const base = Number.isInteger(scope.mpBase) && scope.mpBase >= 0 ? scope.mpBase : 0;
    const blockIndex = Math.min(base + n, MAX_INDEX);
    if (n >= MAX_BLOCKS_PER_DOC) return defer(scope, tooMany(blockIndex));
    // Per render: env.mpDataLabel names the data block in the page's language; env.mpCharts (an array the
    // host puts there) collects what each figure shows, for the host's own metadata.
    const dataLabel = typeof scope.mpDataLabel === 'string' && scope.mpDataLabel ? scope.mpDataLabel : opts.dataLabel;
    const fig = renderFigure(t.content, { blockIndex, theme: opts.theme, width: opts.width, data: opts.data, dataLabel });
    if (Array.isArray(scope.mpCharts)) for (const c of fig.charts) scope.mpCharts.push({ block: blockIndex, id: c.id, title: c.title, description: c.description, columns: c.table ? c.table.columns : [], rows: c.table ? c.table.rows.length + c.table.more : 0 });
    return defer(scope, fig.html);
  };
}
