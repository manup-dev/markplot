// Hard limits and the one shape every problem report takes.
export const LIMITS = Object.freeze({
  lines: 2000, lineLength: 2000, rows: 5000, columns: 40,
  charts: 20, series: 8, marks: 4000, diagnostics: 50, layers: 12, facets: 12,
});

export function diag(line, column, code, severity, message) {
  return { line, column, code, severity, message };
}

const RANK = { error: 0, warn: 1, noted: 2 };

// Stable order, duplicates removed, capped.
export function sortDiags(list) {
  const seen = new Set();
  const out = [];
  for (const d of list) {
    const k = `${d.line}:${d.column}:${d.code}:${d.message}`;
    if (!seen.has(k)) { seen.add(k); out.push(d); }
  }
  out.sort((a, b) => a.line - b.line || a.column - b.column || RANK[a.severity] - RANK[b.severity] || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
  return out.slice(0, LIMITS.diagnostics);
}
