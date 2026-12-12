// A view is what a reader is looking at for now: a stretch of the x axis and the series left switched on.
// It never changes the text; render(source, { view: { [chartId]: { x: [from, to], hide: [names] } } }) draws it.
// `from` and `to` are category names on a category axis, numbers (dates as UTC milliseconds) on a continuous one.

/** Series names to leave out. Never all of them: a chart with nothing on it explains nothing. */
export function hiddenSeries(view, names) {
  const list = view && Array.isArray(view.hide) ? view.hide.filter((n) => names.includes(n)) : [];
  return new Set(list.length < names.length ? list : []);
}

/** Narrows planned layers to the stretch of x in the view. Returns true when it did. */
export function applyView(view, kind, xKeys, planned) {
  const span = view && Array.isArray(view.x) && view.x.length === 2 ? view.x : null;
  if (!span) return false;
  let keep;
  let keys = null;
  if (kind === 'band') {
    let a = xKeys.indexOf(String(span[0])); let b = xKeys.indexOf(String(span[1]));
    if (a < 0 || b < 0) return false;
    if (a > b) [a, b] = [b, a];
    keys = xKeys.slice(a, b + 1);
    const set = new Set(keys);
    keep = (it) => set.has(it.x);
  } else {
    const a = Number(span[0]); const b = Number(span[1]);
    if (!Number.isFinite(a) || !Number.isFinite(b) || !(a < b)) return false;
    keep = (it) => (it.x0 === undefined ? it.x >= a && it.x <= b : it.x0 >= a && it.x1 <= b);
  }
  const next = planned.map((p) => p.items.filter(keep));
  if (!next.some((items) => items.length)) return false;
  planned.forEach((p, i) => { p.items = next[i]; });
  if (keys) xKeys.splice(0, xKeys.length, ...keys);
  return true;
}
