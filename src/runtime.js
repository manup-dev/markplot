// markplot/runtime: the optional browser layer. The static SVG stays a full, correct chart; this adds what a
// reader does with a pointer or a keyboard: a tooltip on every mark, a guide across the series at one x,
// a drag along x that sums what it covers and then zooms in, zoom and pan buttons, and a legend that
// switches series off. Nothing here changes the text: it redraws with render(source, { view }).
// The only markup it puts on the page is the renderer's own SVG; everything else is built node by node.
import { render } from './render.js';
import { formatNumber } from './scale.js';
import { hoverAt, frameAt, legendAt, brushRange, brushSummary, nextRange, linkedCharts, rangeFor, withRange, withToggle, xText } from './explore.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, css, text) => { const n = document.createElement(tag); if (css) n.style.cssText = css; if (text !== undefined) n.textContent = text; return n; };
const shape = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const k of Object.keys(attrs)) n.setAttribute(k, attrs[k]); return n; };
const HIDE = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';
const BUTTONS = [['in', '+', 'Zoom in'], ['out', '−', 'Zoom out'], ['left', '←', 'Earlier'], ['right', '→', 'Later'], ['reset', 'Reset', 'Show everything']];

/**
 * Draws `source` into `host` and makes it explorable.
 * options: width (a number, or 'fit' to follow the host), theme, palette, tooltip, zoom, legend, link (all on
 * unless false), onRender(result) after every draw, onView(view) when the reader zooms or switches a series.
 * Returns { update(source, options), view(), setView(view), reset(), result(), destroy() }.
 */
export function mount(host, source, options = {}) {
  let opts = { ...options };
  let text = String(source == null ? '' : source);
  let view = {};
  let last = null; // the drawn result
  let full = null; // anchors of the same text with no view: what "everything" is
  let svg = null;
  let live = null; // overlay group inside the SVG
  let drag = null; // { frame, from, to } while a drag is in progress
  let swallow = false; // the click that ends a drag is not a click on a mark
  let active = null; // the chart the buttons act on
  let cursor = -1; // keyboard position along x

  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
  const stage = el('div', 'touch-action:pan-y');
  const tip = el('div', 'position:absolute;z-index:3;pointer-events:none;display:none;max-width:260px;padding:7px 10px;border-radius:8px;font:12px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;font-variant-numeric:tabular-nums;box-shadow:0 4px 14px rgba(0,0,0,.18);border:1px solid');
  tip.setAttribute('role', 'tooltip');
  const bar = el('div', 'position:absolute;z-index:2;top:6px;right:6px;display:none;gap:4px');
  const said = el('span', HIDE);
  said.setAttribute('aria-live', 'polite');
  for (const [act, label, name] of BUTTONS) {
    const b = el('button', 'font:12px system-ui,sans-serif;min-width:26px;padding:3px 7px;border-radius:6px;border:1px solid;cursor:pointer;opacity:.92', label);
    b.type = 'button'; b.dataset.act = act; b.title = name; b.setAttribute('aria-label', name);
    bar.appendChild(b);
  }
  host.append(stage, bar, tip, said);
  if (!host.hasAttribute('tabindex')) host.tabIndex = 0;

  const widthNow = () => (Number.isFinite(opts.width) ? opts.width : Math.max(280, Math.min(1200, Math.floor(host.clientWidth) || 640)));
  const on = (name) => opts[name] !== false;
  const zoomable = () => on('zoom') && (full.frames || []).some((f) => f.x.kind !== 'bins');
  const busy = () => Object.keys(view).length > 0;

  function draw() {
    const base = { width: widthNow(), theme: opts.theme, palette: opts.palette };
    last = render(text, { ...base, view });
    // A view names charts of the text it was made on; drop what the text no longer has.
    const ids = new Set((last.doc ? last.doc.charts : []).map((c) => c.id));
    for (const id of Object.keys(view)) if (!ids.has(id)) delete view[id];
    full = busy() ? render(text, base).anchors : last.anchors;
    stage.innerHTML = last.svg; // markplot's own output: every author string is escaped by the renderer
    svg = stage.querySelector('svg');
    live = null;
    if (svg) {
      svg.style.maxWidth = '100%'; svg.style.height = 'auto'; svg.style.display = 'block';
      const plate = svg.querySelector('rect'); const word = svg.querySelector('text');
      const bg = plate ? getComputedStyle(plate).fill : ''; const ink = word ? getComputedStyle(word).fill : '';
      for (const n of [tip, ...bar.children]) { n.style.background = bg || 'Canvas'; n.style.color = ink || 'CanvasText'; n.style.borderColor = 'color-mix(in srgb, currentColor 22%, transparent)'; }
    }
    bar.style.display = zoomable() && (busy() || host.matches(':hover, :focus-within')) ? 'flex' : 'none';
    for (const b of bar.children) if (b.dataset.act !== 'in') b.disabled = !busy();
    hideTip();
    if (typeof opts.onRender === 'function') opts.onRender(last);
  }

  // ---- geometry: page positions to the picture's own units and back
  const scale = () => { const r = svg.getBoundingClientRect(); const vb = svg.viewBox.baseVal; return { r, k: vb.width ? r.width / vb.width : 1 }; };
  const toPicture = (ev) => { const { r, k } = scale(); return [(ev.clientX - r.left) / k, (ev.clientY - r.top) / k]; };
  const layer = () => { if (!live || !live.isConnected) { live = shape('g', { class: 'mp-live', 'pointer-events': 'none' }); svg.appendChild(live); } return live; };
  const clearLive = () => { if (live) live.replaceChildren(); };
  const inkOf = () => { const t = svg.querySelector('text'); return t ? getComputedStyle(t).fill : 'currentColor'; };

  function colourOf(addresses) {
    for (const a of addresses) {
      const node = a ? svg.querySelector(`[data-mp="${CSS.escape(a)}"]`) : null;
      if (!node || node.tagName === 'g') continue;
      const cs = getComputedStyle(node);
      if (cs.fill && cs.fill !== 'none' && !/rgba\(0, 0, 0, 0\)/.test(cs.fill)) return cs.fill;
      if (cs.stroke && cs.stroke !== 'none') return cs.stroke;
    }
    return '';
  }

  // ---- tooltip
  function hideTip() { tip.style.display = 'none'; clearLive(); }

  function showTip(h, at) {
    clearLive();
    const g = layer(); const ink = inkOf();
    if (h.slot) g.appendChild(shape('rect', { x: h.slot[0], y: h.slot[1], width: h.slot[2], height: h.slot[3], fill: ink, opacity: 0.07 }));
    if (h.guide) g.appendChild(shape('line', { x1: h.guide[0], y1: h.guide[1], x2: h.guide[2], y2: h.guide[3], stroke: ink, 'stroke-width': 1, opacity: 0.45 }));
    if (!h.slot) for (const r of h.rows) g.appendChild(shape('circle', { cx: r.pin[0], cy: r.pin[1], r: 6, fill: 'none', stroke: ink, 'stroke-width': 1.5 }));
    tip.replaceChildren();
    if (h.title) tip.appendChild(el('div', 'font-weight:600', h.title));
    for (const r of h.rows) {
      if (!r.name && !r.text) continue;
      const row = el('div', 'display:flex;gap:8px;align-items:baseline');
      const c = colourOf(r.paint);
      row.appendChild(el('span', `flex:none;width:8px;height:8px;border-radius:50%;background:${c || 'transparent'}`));
      row.appendChild(el('span', 'flex:1;opacity:.8', r.name));
      row.appendChild(el('span', 'font-weight:600', r.text));
      tip.appendChild(row);
    }
    if (h.more) tip.appendChild(el('div', 'opacity:.7', `and ${h.more} more`));
    place(at);
    return [h.title, ...h.rows.map((r) => `${r.name} ${r.text}`.trim())].filter(Boolean).join('. ');
  }

  // Beside the point, on whichever side has room, in the host's own coordinates.
  function place([px, py]) {
    const { r, k } = scale(); const hr = host.getBoundingClientRect();
    tip.style.display = 'block';
    // The host may scroll (a tall stack of charts in a short pane); positions are in its scrolled content.
    const sx = host.scrollLeft; const sy = host.scrollTop;
    const x = r.left - hr.left + px * k; const y = r.top - hr.top + py * k;
    const w = tip.offsetWidth; const h = tip.offsetHeight;
    tip.style.left = `${sx + Math.max(2, x + 14 + w > host.clientWidth ? x - 14 - w : x + 14)}px`;
    tip.style.top = `${sy + Math.max(2, Math.min(y - h / 2, host.clientHeight - h - 2))}px`;
  }

  // ---- drag along x: sum what it covers, then zoom to it
  function showDrag() {
    clearLive();
    const f = drag.frame; const [L, T, W, H] = f.box;
    const a = Math.min(drag.from, drag.to); const b = Math.max(drag.from, drag.to);
    layer().appendChild(shape('rect', f.flip ? { x: L, y: a, width: W, height: b - a, fill: inkOf(), opacity: 0.12 } : { x: a, y: T, width: b - a, height: H, fill: inkOf(), opacity: 0.12 }));
    const s = brushSummary(last.anchors, f, a, b);
    tip.replaceChildren();
    if (s) {
      tip.appendChild(el('div', 'font-weight:600', s.from === s.to ? s.from : `${s.from} to ${s.to}`));
      for (const [k, v] of [['Marks', s.count], ['Total', s.sum], ['Average', s.mean], ['Lowest', s.min], ['Highest', s.max]]) {
        const row = el('div', 'display:flex;gap:12px;justify-content:space-between');
        row.append(el('span', 'opacity:.8', k), el('span', 'font-weight:600', k === 'Marks' ? formatNumber(v) : s.say(v)));
        tip.appendChild(row);
      }
      tip.appendChild(el('div', 'opacity:.7;margin-top:2px', 'Release to zoom in'));
      place(f.flip ? [L + W, b] : [b, T + H / 2]);
    } else tip.style.display = 'none';
  }

  function setView(next, why) {
    view = { ...(next || {}) };
    cursor = -1;
    draw();
    if (why) said.textContent = why;
    if (typeof opts.onView === 'function') opts.onView(view);
  }
  // One zoom moves every chart on the same x column, each in its own terms (dates as time, or as names).
  function zoomed(id, range) {
    const from = fullFrame(id);
    let next = view;
    for (const other of on('link') ? linkedCharts(full, id) : [id]) {
      const to = fullFrame(other);
      next = withRange(next, [other], other === id || !range ? range : rangeFor(to, from, range));
    }
    return next;
  }
  const fullFrame = (id) => (full.frames || []).find((f) => f.chart === id && f.x.kind !== 'bins') || null;

  function act(what) {
    if (what === 'reset') return setView({}, 'Showing everything.');
    const id = active && fullFrame(active) ? active : ((full.frames || []).find((f) => f.x.kind !== 'bins') || {}).chart;
    const base = id ? fullFrame(id) : null;
    if (!base) return undefined;
    const range = nextRange(base, (view[id] && view[id].x) || null, what);
    return setView(zoomed(id, range), range ? `Showing ${xText(base, range[0])} to ${xText(base, range[1])}.` : 'Showing everything.');
  }

  // ---- events
  const onMove = (ev) => {
    if (!svg) return;
    const [x, y] = toPicture(ev);
    if (drag) {
      drag.to = drag.frame.flip ? y : x;
      if (Math.abs(drag.to - drag.from) > 4) { drag.live = true; stage.style.userSelect = 'none'; showDrag(); }
      return;
    }
    const f = frameAt(last.anchors, x, y);
    if (f) active = f.chart;
    const l = on('legend') ? legendAt(last.anchors, x, y) : null;
    stage.style.cursor = l ? 'pointer' : f && zoomable() && f.x.kind !== 'bins' ? 'crosshair' : '';
    const h = on('tooltip') ? hoverAt(last.anchors, x, y) : null;
    if (h) showTip(h, h.guide ? [h.guide[0] === h.guide[2] ? h.guide[0] : x, h.guide[1] === h.guide[3] ? h.guide[1] : y] : [x, y]); else hideTip();
  };
  const onDown = (ev) => {
    if (svg && ev.pointerType && ev.pointerType !== 'mouse') onMove(ev); // a tap has no hover before it
    if (!svg || ev.button || !on('zoom')) return;
    const [x, y] = toPicture(ev);
    const f = frameAt(last.anchors, x, y);
    if (f && f.x.kind !== 'bins') drag = { frame: f, from: f.flip ? y : x, to: f.flip ? y : x, live: false };
  };
  const onUp = () => {
    if (!drag) return;
    const d = drag; drag = null; stage.style.userSelect = '';
    if (!d.live) return;
    swallow = true;
    setTimeout(() => { swallow = false; }, 0);
    const range = brushRange(d.frame, d.from, d.to);
    if (range) setView(zoomed(d.frame.chart, range), `Showing ${xText(d.frame, range[0])} to ${xText(d.frame, range[1])}.`); else hideTip();
  };
  const onClick = (ev) => {
    if (swallow) { ev.stopPropagation(); ev.preventDefault(); return; }
    if (!svg || !on('legend')) return;
    const [x, y] = toPicture(ev);
    const l = legendAt(last.anchors, x, y);
    if (!l) return;
    ev.stopPropagation();
    setView(withToggle(view, last.anchors, l.name), `${l.name} ${l.hidden ? 'shown' : 'hidden'}.`);
  };
  const onDouble = () => { if (busy()) setView({}, 'Showing everything.'); };
  const onLeave = () => { if (!drag) hideTip(); if (!busy()) bar.style.display = 'none'; };
  const onEnter = () => { if (zoomable()) bar.style.display = 'flex'; };
  const onBar = (ev) => { const b = ev.target instanceof Element ? ev.target.closest('button') : null; if (b && b.dataset.act) { ev.stopPropagation(); act(b.dataset.act); } };

  // Arrow keys walk along x one place at a time; + and - zoom, shift-arrows pan, Escape shows everything.
  const onKey = (ev) => {
    if (!svg || ev.target !== host || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const k = ev.key;
    if (k === '+' || k === '=') act('in');
    else if (k === '-') act('out');
    else if (k === 'Escape' || k === '0') { if (busy()) setView({}, 'Showing everything.'); else hideTip(); }
    else if (ev.shiftKey && (k === 'ArrowLeft' || k === 'ArrowRight')) act(k === 'ArrowLeft' ? 'left' : 'right');
    else if (k === 'ArrowLeft' || k === 'ArrowRight') {
      const f = (last.anchors.frames || []).find((q) => q.chart === active) || (last.anchors.frames || [])[0];
      if (!f) return;
      const places = [...new Map((last.anchors.entries || []).filter((e) => e.kind === 'datum' && !e.hidden && e.box && (e.address === f.chart || e.address.startsWith(`${f.chart}/`)) && e.pin[0] >= f.box[0] - 12 && e.pin[0] <= f.box[0] + f.box[2] + 12 && e.pin[1] >= f.box[1] - 12 && e.pin[1] <= f.box[1] + f.box[3] + 12)
        .map((e) => [f.hover === 'x' ? e.x : e.address, e.pin])).values()];
      if (!places.length) return;
      cursor = Math.max(0, Math.min(places.length - 1, cursor < 0 ? (k === 'ArrowRight' ? 0 : places.length - 1) : cursor + (k === 'ArrowRight' ? 1 : -1)));
      const p = places[cursor];
      const h = hoverAt(last.anchors, p[0], p[1]);
      if (h) said.textContent = showTip(h, p);
    } else return;
    ev.preventDefault();
  };

  stage.addEventListener('pointermove', onMove);
  stage.addEventListener('pointerdown', onDown);
  window.addEventListener('pointerup', onUp);
  host.addEventListener('click', onClick, true);
  stage.addEventListener('dblclick', onDouble);
  host.addEventListener('pointerleave', onLeave);
  host.addEventListener('pointerenter', onEnter);
  host.addEventListener('focusin', onEnter);
  host.addEventListener('keydown', onKey);
  bar.addEventListener('click', onBar);
  const watch = typeof ResizeObserver === 'function' && !Number.isFinite(opts.width) ? new ResizeObserver(() => { if (last && svg && widthNow() !== Number(svg.getAttribute('width'))) draw(); }) : null;
  if (watch) watch.observe(host);
  draw();

  return {
    update(nextSource, nextOptions) {
      const changed = nextSource !== undefined && String(nextSource) !== text;
      if (nextSource !== undefined) text = String(nextSource == null ? '' : nextSource);
      if (nextOptions) opts = { ...opts, ...nextOptions };
      // A view names charts, places and series of the old text. Keep what still exists; render ignores the rest.
      if (changed) cursor = -1;
      draw();
    },
    view: () => view,
    setView: (next) => setView(next && typeof next === 'object' ? next : {}),
    reset: () => setView({}),
    result: () => last,
    destroy() {
      window.removeEventListener('pointerup', onUp);
      host.removeEventListener('click', onClick, true);
      host.removeEventListener('pointerleave', onLeave);
      host.removeEventListener('pointerenter', onEnter);
      host.removeEventListener('focusin', onEnter);
      host.removeEventListener('keydown', onKey);
      if (watch) watch.disconnect();
      stage.remove(); bar.remove(); tip.remove(); said.remove();
    },
  };
}
