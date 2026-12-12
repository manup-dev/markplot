// The playground: text on the left, the drawn chart on the right, and the address of whatever you click.
// Everything is local. The SVG comes from markplot's own renderer, which escapes every author string.
import { render, parse, CHART_TYPES, PALETTES, AI_CONTRACT, esc } from '../src/index.js';
import { mount } from '../src/runtime.js';
import { encodeShare, decodeShare } from './share.js';
import { pinAt, pinReport, entryAt } from './pin.js';
import { setHeader } from './headers.js';

const $ = (id) => document.getElementById(id);
const src = $('src'), chartView = $('view-chart'), dataView = $('view-data'), svgView = $('view-svg');
const problems = $('problems'), markPanel = $('mark'), toastEl = $('toast');
const STORE = 'markplot.playground.text';
const THEME = 'markplot.playground.theme';
const themePick = $('theme'), palettePick = $('palette');
const SVG_NS = 'http://www.w3.org/2000/svg';

const system = matchMedia('(prefers-color-scheme: dark)');
let dark = system.matches; // what the page shows now; set by setTheme()
let last = null; // the latest render result
let stage = null; // the mounted chart
let pin = null; // { anchor, address } of the clicked mark
let timer = 0;

const kept = (key) => ({ get: () => { try { return localStorage.getItem(key); } catch { return null; } }, set: (v) => { try { localStorage.setItem(key, v); } catch { /* private mode */ } } });
const store = kept(STORE), themeStore = kept(THEME);

function toast(text) {
  toastEl.textContent = text;
  toastEl.classList.add('on');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => toastEl.classList.remove('on'), 2200);
}

// --- text helpers ---

function lineSpan(text, line) {
  let from = 0;
  for (let n = 1; n < line; n++) { const next = text.indexOf('\n', from); if (next < 0) return null; from = next + 1; }
  const end = text.indexOf('\n', from);
  return [from, end < 0 ? text.length : end];
}

function goToLine(line) {
  const span = lineSpan(src.value, line);
  if (!span) return;
  src.focus();
  src.setSelectionRange(span[0], span[1]);
  // Scroll the line into view: a textarea has no API for it, so use its line height.
  const lh = parseFloat(getComputedStyle(src).lineHeight) || 20;
  src.scrollTop = Math.max(0, (line - 4) * lh);
}

const lineLink = (line) => (line ? `<button type="button" class="line" data-line="${line}">line ${line}</button>` : '');

// --- drawing ---

const chartTheme = (head) => head.theme ?? (dark ? 'dark' : 'light');

function draw() {
  const width = Math.max(280, Math.min(960, Math.floor(chartView.clientWidth) - 32));
  // A header in the text wins, as it does everywhere else the chart is drawn; the Theme menu is only how this page shows the rest.
  const head = parse(src.value).doc.headers;
  palettePick.value = head.palette ?? 'default';
  $('theme-note').hidden = !head.theme;
  // The runtime draws markplot's own SVG and adds tooltips, the drag that zooms and the legend switches.
  if (stage) stage.update(src.value, { width, theme: chartTheme(head) });
  else stage = mount(chartView, src.value, { width, theme: chartTheme(head), onRender: drawn, onView: (v) => { $('zoom-note').hidden = !Object.keys(v).length; } });
}

function drawn(result) {
  last = result;
  svgView.textContent = last.svg;
  $('size').textContent = `${(new Blob([last.svg]).size / 1024).toFixed(1)} KB of SVG`;
  drawProblems(last.diagnostics);
  drawData(last.charts);
  drawPin();
}

function drawProblems(list) {
  const shown = list.filter((d) => d.severity !== 'noted');
  problems.innerHTML = shown.map((d) => `<li class="${d.severity === 'error' ? 'error' : 'warn'}">${lineLink(d.line)} <span>${esc(d.message)}</span> <code>${esc(d.code)}</code></li>`).join('')
    || '<li class="ok">No problems.</li>';
}

function drawData(charts) {
  dataView.innerHTML = charts.map((c) => {
    const t = c.table;
    const head = `<h3>${esc(c.title || c.id)}</h3><p>${esc(c.description)}</p>`;
    if (!t) return head;
    const rows = t.rows.map((r) => `<tr>${r.map((v) => `<td>${esc(v)}</td>`).join('')}</tr>`).join('');
    const more = t.more ? `<p class="muted">and ${t.more} more rows</p>` : '';
    return `${head}<table><thead><tr>${t.columns.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>${more}`;
  }).join('') || '<p class="muted">Nothing to show yet.</p>';
}

/** A ring around a mark, drawn into the chart's own SVG so it scales with it. */
function ring(report) {
  const svg = chartView.querySelector('svg');
  if (!svg || (!report.box && !report.point)) return;
  let el;
  if (report.box && report.box[2] > 0 && report.box[3] > 0) {
    const [x, y, w, h] = report.box;
    el = document.createElementNS(SVG_NS, 'rect');
    for (const [k, v] of [['x', x - 3], ['y', y - 3], ['width', w + 6], ['height', h + 6], ['rx', 4]]) el.setAttribute(k, v);
  } else {
    const [x, y] = report.point ?? [report.box[0], report.box[1]];
    el = document.createElementNS(SVG_NS, 'circle');
    for (const [k, v] of [['cx', x], ['cy', y], ['r', 9]]) el.setAttribute(k, v);
  }
  el.setAttribute('class', `pg-ring pg-${report.state}`);
  el.setAttribute('pointer-events', 'none');
  svg.appendChild(el);
}

function drawPin() {
  if (!pin) return;
  const r = pinReport(pin, last.anchors);
  ring(r);
  const rows = [
    ['Address', `<code>${esc(r.pinned)}</code>`],
    r.address && r.address !== r.pinned ? ['Now at', `<code>${esc(r.address)}</code>`] : null,
    ['Shows', esc(r.label)],
    r.line ? ['Written on', lineLink(r.line)] : null,
    r.fallbacks.length > 1 ? ['Falls back to', r.fallbacks.slice(1).map((a) => `<code>${esc(a)}</code>`).join(' then ')] : null,
  ].filter(Boolean);
  markPanel.innerHTML = `<div class="mark-head"><strong>${esc(r.kind)}</strong><span class="state s-${r.state}">${esc(r.state)}</span>
    <button type="button" id="copy-address">Copy address</button><button type="button" id="unpin">Clear</button></div>
    <p class="sentence">${esc(r.sentence)}</p>
    <dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
    <p class="hint">Now change this mark's number, or delete its row, and watch what the pin says.</p>`;
}

function clearPin() {
  pin = null;
  markPanel.innerHTML = '<p class="hint">Hover for values, drag across a chart to zoom in, click a legend entry to switch a series off. Click a bar, point or line for its address: it is made from the data, so a comment or a link can stay on it while the numbers change.</p>';
  draw();
}

// --- events ---

function changed() {
  clearTimeout(timer);
  timer = setTimeout(() => { store.set(src.value); draw(); }, 120);
}

src.addEventListener('input', changed);
src.addEventListener('keydown', (e) => {
  if (e.key !== 'Tab' || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
  // Tab indents (the language is indented); Escape then Tab leaves the box, as in other code editors.
  if (src.dataset.escaped) { delete src.dataset.escaped; return; }
  e.preventDefault();
  src.setRangeText('  ', src.selectionStart, src.selectionEnd, 'end');
  changed();
});
src.addEventListener('keyup', (e) => { if (e.key === 'Escape') src.dataset.escaped = '1'; });
const where = () => { const before = src.value.slice(0, src.selectionStart); $('where').textContent = `line ${before.split('\n').length}`; };
for (const ev of ['keyup', 'click', 'input', 'focus']) src.addEventListener(ev, where);

chartView.addEventListener('click', (e) => {
  const hit = e.target instanceof Element ? e.target.closest('[data-mp]') : null;
  const address = hit?.getAttribute('data-mp');
  const next = address && entryAt(last.anchors, address) ? pinAt(last.anchors, address) : null;
  if (!next) return;
  pin = next;
  draw();
});

document.addEventListener('click', (e) => {
  const t = e.target instanceof Element ? e.target : null;
  const line = t?.closest('[data-line]')?.getAttribute('data-line');
  if (line) goToLine(Number(line));
  if (t?.id === 'unpin') clearPin();
  if (t?.id === 'copy-address' && pin) copy(pin.address, 'Address copied.');
});

async function copy(text, done) {
  try { await navigator.clipboard.writeText(text); toast(done); } catch { toast('Copying is blocked in this browser.'); }
}

$('share').addEventListener('click', async () => {
  const hash = await encodeShare(src.value);
  history.replaceState(null, '', `#${hash}`);
  copy(location.href, 'Link copied. The chart text is inside the link.');
});
$('copy-md').addEventListener('click', () => {
  const runs = src.value.match(/`+/g) ?? [];
  const fence = '`'.repeat(Math.max(3, ...runs.map((r) => r.length + 1)));
  copy(`${fence}markplot\n${src.value.replace(/\n*$/, '\n')}${fence}\n`, 'Markdown copied.');
});
$('copy-svg').addEventListener('click', () => copy(last.svg, 'SVG copied.'));
$('save-svg').addEventListener('click', () => {
  const clean = render(src.value, { width: 640, theme: chartTheme(parse(src.value).doc.headers) }).svg; // without the pin ring, at the default width
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([clean], { type: 'image/svg+xml' }));
  a.download = `${last.charts[0]?.id || 'chart'}.svg`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

function setTheme() {
  const pick = themePick.value;
  dark = pick === 'dark' || (pick === 'auto' && system.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}
themePick.value = ['light', 'dark'].includes(themeStore.get()) ? themeStore.get() : 'auto';
themePick.addEventListener('change', () => { themeStore.set(themePick.value); setTheme(); draw(); });
system.addEventListener('change', () => { setTheme(); draw(); });

// The palette is part of the chart, so choosing one writes its header line into the text.
const title = (s) => s[0].toUpperCase() + s.slice(1);
palettePick.innerHTML = Object.keys(PALETTES).map((p) => `<option value="${esc(p)}">${esc(title(p))}</option>`).join('');
palettePick.addEventListener('change', () => {
  src.value = setHeader(src.value, 'palette', palettePick.value === 'default' ? '' : palettePick.value);
  store.set(src.value);
  draw();
});

$('ai').addEventListener('click', () => copy(`${AI_CONTRACT}\n\nThe chart I want:\n`, 'Prompt copied. Paste it into any AI, then describe your chart.'));

const TABS = [['tab-chart', chartView], ['tab-data', dataView], ['tab-svg', svgView]];
function showTab(id) {
  for (const [tab, view] of TABS) { $(tab).setAttribute('aria-selected', String(tab === id)); view.hidden = tab !== id; }
  if (id === 'tab-chart') draw();
}
for (const [tab] of TABS) $(tab).addEventListener('click', () => showTab(tab));

const picker = $('example');
picker.innerHTML = '<option value="">Choose…</option>' + CHART_TYPES.map((t) => `<option value="${esc(t.name)}">${esc(t.title)}</option>`).join('');
function load(text) { src.value = text; pin = null; clearPin(); store.set(text); where(); }
picker.addEventListener('change', () => {
  const t = CHART_TYPES.find((x) => x.name === picker.value);
  if (t) { load(t.source); history.replaceState(null, '', location.pathname + location.search); }
});

new ResizeObserver(() => { if (!chartView.hidden) { clearTimeout(timer); timer = setTimeout(draw, 80); } }).observe(chartView);
addEventListener('hashchange', async () => { const text = await decodeShare(location.hash); if (text != null) load(text); });

const START = CHART_TYPES.find((t) => t.name === 'bar-stack') ?? CHART_TYPES[0];
setTheme();
const shared = await decodeShare(location.hash);
if (location.hash.startsWith('#v1:') && shared == null) toast('That link could not be read, so this is the last chart you had open.');
load(shared ?? store.get() ?? START.source);
