// Drawing ops to SVG. The only module that writes markup.
// Everything an author wrote passes through esc(); numbers are coerced; colours are tokens.
import { THEMES, TOKENS, PALETTES } from './theme.js';

export function esc(str) {
  let out = '';
  for (const ch of String(str == null ? '' : str)) {
    const c = ch.codePointAt(0);
    if (c < 32 && c !== 9 && c !== 10) continue;
    if ((c >= 0x7f && c <= 0x9f) || (c >= 0xd800 && c <= 0xdfff) || c === 0xfffe || c === 0xffff) continue;
    out += ch === '&' ? '&amp;' : ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '"' ? '&quot;' : ch === "'" ? '&#39;' : ch;
  }
  return out;
}

const num = (v) => { const n = Number(v); return Number.isFinite(n) ? String(Math.round(n * 100) / 100) : '0'; };
// The palette in use: series slot i is drawn in hue order[i]. Chrome tokens are untouched.
let order = PALETTES.default;
const token = (t) => (!TOKENS.includes(t) ? 'ink' : t.length === 2 && t[0] === 's' ? `s${order[Number(t[1])]}` : t);
// In 'host' mode nothing depends on a stylesheet: each element carries its light colour as an attribute
// (for readers that drop styles, such as e-book apps) and a style that lets the page override it.
let inline = false;
const LIGHT = THEMES.light;

function paint(fill, stroke) {
  const f = fill && fill !== 'none' ? token(fill) : null;
  const k = stroke ? token(stroke) : null;
  if (inline) {
    const style = [f ? `fill:var(--mp-${f},${LIGHT[f]})` : '', k ? `stroke:var(--mp-${k},${LIGHT[k]})` : ''].filter(Boolean).join(';');
    return `${fill === 'none' ? ' fill="none"' : f ? ` fill="${LIGHT[f]}"` : ''}${k ? ` stroke="${LIGHT[k]}"` : ''}${style ? ` style="${style}"` : ''}`;
  }
  const cls = [];
  if (f) cls.push(`mpf-${f}`);
  if (k) cls.push(`mps-${k}`);
  return (cls.length ? ` class="${cls.join(' ')}"` : '') + (fill === 'none' ? ' fill="none"' : '');
}
const fillAttr = (t) => paint(t, null);

const alpha = (o) => (o.opacity ? ` opacity="${num(o.opacity)}"` : '');
// An address is written as data-mp. It is escaped like any text and capped in length.
const mp = (o) => (typeof o.addr === 'string' && o.addr && o.addr.length <= 600 ? ` data-mp="${esc(o.addr)}"` : '');
const PATH_OK = /^[MLQCAZ0-9 .\-]*$/;
const DASH_OK = /^[0-9 .]*$/;
const CLS_OK = /^mp-[a-z]+$/;

function write(ops, out) {
  for (const o of ops) {
    if (!o || typeof o !== 'object') continue;
    if (o.op === 'group') {
      const move = Number.isFinite(o.tx) || Number.isFinite(o.ty) ? ` transform="translate(${num(o.tx || 0)} ${num(o.ty || 0)})"` : '';
      out.push(`<g${CLS_OK.test(o.cls || '') ? ` class="${o.cls}"` : ''}${move}${mp(o)}>`);
      write(Array.isArray(o.ops) ? o.ops : [], out);
      out.push('</g>');
    } else if (o.op === 'rect') {
      out.push(`<rect x="${num(o.x)}" y="${num(o.y)}" width="${num(Math.max(0, o.w))}" height="${num(Math.max(0, o.h))}"${o.rx ? ` rx="${num(o.rx)}"` : ''}${paint(o.fill, o.stroke)}${o.dash && DASH_OK.test(o.dash) ? ` stroke-dasharray="${o.dash}"` : ''}${alpha(o)}${mp(o)}/>`);
    } else if (o.op === 'line') {
      out.push(`<line x1="${num(o.x1)}" y1="${num(o.y1)}" x2="${num(o.x2)}" y2="${num(o.y2)}"${paint(null, o.stroke)}${o.width ? ` stroke-width="${num(o.width)}"` : ''}${o.dash && DASH_OK.test(o.dash) ? ` stroke-dasharray="${o.dash}"` : ''}${mp(o)}/>`);
    } else if (o.op === 'circle') {
      out.push(`<circle cx="${num(o.cx)}" cy="${num(o.cy)}" r="${num(o.r)}"${paint(o.fill, o.stroke)}${o.stroke && o.width ? ` stroke-width="${num(o.width)}"` : ''}${alpha(o)}${mp(o)}/>`);
    } else if (o.op === 'path') {
      if (typeof o.d !== 'string' || !PATH_OK.test(o.d)) continue;
      out.push(`<path d="${o.d}"${paint(o.fill, o.stroke)}${o.stroke ? ` stroke-width="${num(o.width || 1)}" stroke-linejoin="round" stroke-linecap="round"` : ''}${o.opacity ? ` opacity="${num(o.opacity)}"` : ''}${mp(o)}/>`);
    } else if (o.op === 'text') {
      const anchor = o.anchor === 'middle' || o.anchor === 'end' ? ` text-anchor="${o.anchor}"` : '';
      out.push(`<text x="${num(o.x)}" y="${num(o.y)}" font-size="${num(o.size || 12)}"${o.bold ? ' font-weight="600"' : ''}${anchor}${fillAttr(o.fill || 'ink')}>${esc(o.text)}</text>`);
    }
  }
}

function rules(sel, theme) {
  let css = '';
  for (const k of TOKENS) css += `${sel} .mpf-${k}{fill:${theme[k]}}${sel} .mps-${k}{stroke:${theme[k]}}`;
  return css;
}

function css(mode) {
  const font = `.mp-${mode} text{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;font-variant-numeric:tabular-nums}`;
  if (mode === 'dark') return font + rules('.mp-dark', THEMES.dark);
  if (mode === 'auto') return `${font}${rules('.mp-auto', THEMES.light)}@media (prefers-color-scheme:dark){${rules('.mp-auto', THEMES.dark)}}`;
  return font + rules('.mp-light', THEMES.light);
}

// panels: [{ops, width, height}] stacked top to bottom in one picture.
export function toSvg(panels, opts = {}) {
  order = Object.hasOwn(PALETTES, opts.palette) ? PALETTES[opts.palette] : PALETTES.default;
  try { return draw(panels, opts); } finally { order = PALETTES.default; }
}

function draw(panels, { theme = 'light', title = '', desc = '' } = {}) {
  const mode = theme === 'dark' || theme === 'auto' || theme === 'host' ? theme : 'light';
  const width = Math.max(1, ...panels.map((p) => p.width));
  const gap = 8;
  let height = 0;
  const body = [];
  const open = [];
  panels.forEach((p, i) => {
    if (i) height += gap;
    p.top = height;
    open.push(`<g transform="translate(0 ${num(height)})"${mp(p)}>`);
    height += p.height;
  });
  height = Math.max(1, height);
  const head = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${num(width)} ${num(height)}" width="${num(width)}" height="${num(height)}" role="img" class="mp mp-${mode}"`;
  if (mode === 'host') {
    inline = true;
    try {
      const inner = [];
      write([{ op: 'rect', x: 0, y: 0, w: width, h: height, rx: 8, fill: 'plate' }], inner);
      panels.forEach((p, i) => { inner.push(open[i]); write(p.ops, inner); inner.push('</g>'); });
      return `${head} font-family="system-ui,-apple-system,Segoe UI,sans-serif"><title>${esc(title)}</title>${desc ? `<desc>${esc(desc)}</desc>` : ''}${inner.join('')}</svg>\n`;
    } finally { inline = false; }
  }
  panels.forEach((p, i) => { body.push(open[i]); write(p.ops, body); body.push('</g>'); });
  return `${head}><title>${esc(title)}</title>${desc ? `<desc>${esc(desc)}</desc>` : ''}<style>${css(mode)}</style>`
    + `<rect width="${num(width)}" height="${num(height)}" rx="8" class="mpf-plate"/>${body.join('')}</svg>\n`;
}
