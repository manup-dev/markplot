// Functions that read along x: each value is worked out from the ones before it in its own series.
//   change(col[, n])   this value minus the one n steps back
//   growth(col[, n])   the same, as a percentage
//   running(col)       the total so far
//   rolling(col[, n])  the mean of the last n values (3 when n is left out)
//   share(col)         this value as a percentage of its series' total
//   index(col)         this value against the first one, which is 100
export const WINDOWS = ['change', 'growth', 'running', 'rolling', 'share', 'index'];
// Which of them are percentages, and which measure a difference (so the axis must show zero and values carry a sign).
export const PERCENT = ['growth', 'share'];
export const SIGNED = ['change', 'growth'];

const round1 = (v) => Math.round(v * 10) / 10;

/** items of one layer, already one per series and x. `rank(x)` orders x. Returns the new items. */
export function applyWindow(items, fn, arg, rank) {
  const n = Math.max(1, Math.min(400, Math.round(arg || (fn === 'rolling' ? 3 : 1))));
  const runs = new Map();
  for (const it of items) { if (!runs.has(it.series)) runs.set(it.series, []); runs.get(it.series).push(it); }
  const out = [];
  const put = (it, v) => out.push({ ...it, y0: 0, y1: v, value: v });
  for (const run of runs.values()) {
    run.sort((a, b) => rank(a.x) - rank(b.x));
    if (fn === 'change' || fn === 'growth') {
      for (let i = n; i < run.length; i++) {
        const before = run[i - n].value; const now = run[i].value;
        if (fn === 'growth' && before === 0) continue; // no percentage of nothing
        put(run[i], fn === 'growth' ? round1(((now - before) / Math.abs(before)) * 100) : now - before);
      }
    } else if (fn === 'running') {
      let total = 0;
      for (const it of run) { total += it.value; put(it, total); }
    } else if (fn === 'rolling') {
      let sum = 0;
      for (let i = 0; i < run.length; i++) {
        sum += run[i].value;
        if (i >= n) sum -= run[i - n].value;
        if (i >= n - 1) put(run[i], sum / n);
      }
    } else if (fn === 'share') {
      const total = run.reduce((a, it) => a + it.value, 0);
      if (total !== 0) for (const it of run) put(it, round1((it.value / total) * 100));
    } else if (fn === 'index') {
      const first = run.length ? run[0].value : 0;
      if (first !== 0) for (const it of run) put(it, round1((it.value / first) * 100));
    }
  }
  return out;
}

/** How many values along x a function needs before it draws anything. */
export const windowNeeds = (fn, arg) => (fn === 'change' || fn === 'growth' ? Math.max(1, Math.round(arg || 1)) + 1 : fn === 'rolling' ? Math.max(1, Math.round(arg || 3)) : 1);
