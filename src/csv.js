// One CSV line to cells. Unquoted cells are trimmed; "" inside quotes is a quote.
export function splitCsv(line) {
  const cells = [];
  let i = 0;
  const n = line.length;
  for (;;) {
    while (i < n && (line[i] === ' ' || line[i] === '\t')) i++;
    let cell = '';
    if (line[i] === '"') {
      i++;
      while (i < n) {
        if (line[i] === '"') {
          if (line[i + 1] === '"') { cell += '"'; i += 2; continue; }
          i++; break;
        }
        cell += line[i++];
      }
      while (i < n && line[i] !== ',') i++;
    } else {
      const start = i;
      while (i < n && line[i] !== ',') i++;
      cell = line.slice(start, i).trim();
    }
    cells.push(cell);
    if (i >= n) break;
    i++; // the comma
    if (i >= n) { cells.push(''); break; }
  }
  return cells;
}
