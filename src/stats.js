// Summary functions over plain arrays of numbers. Pure arithmetic.
const sum = (v) => v.reduce((a, b) => a + b, 0);

export const AGG = {
  sum,
  count: (v) => v.length,
  mean: (v) => sum(v) / v.length,
  min: (v) => v.reduce((a, b) => Math.min(a, b), Infinity),
  max: (v) => v.reduce((a, b) => Math.max(a, b), -Infinity),
  median: (v) => quantile([...v].sort((a, b) => a - b), 0.5),
};

// Linear interpolation between closest ranks; `sorted` is ascending.
export function quantile(sorted, q) {
  if (!sorted.length) return 0;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.min(sorted.length - 1, lo + 1);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

// Tukey box: quartiles, whiskers at the last value within 1.5 box lengths, the rest are outliers.
export function boxStats(values) {
  const s = [...values].sort((a, b) => a - b);
  const q1 = quantile(s, 0.25);
  const med = quantile(s, 0.5);
  const q3 = quantile(s, 0.75);
  const reach = 1.5 * (q3 - q1);
  let lo = q1; let hi = q3;
  const outliers = [];
  for (const v of s) {
    if (v < q1 - reach || v > q3 + reach) { if (outliers.length < 40) outliers.push(v); } else { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  }
  return { q1, med, q3, lo, hi, outliers, n: s.length };
}
