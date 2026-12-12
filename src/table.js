// What a chart shows, as rows: one row per named thing (a bar, a point, a slice), one column per
// naming field, then one column per measure. This is the text alternative a host prints under the
// picture, so the numbers are readable without the drawing (by a screen reader, a crawler, a feed).
// Values are the drawn ones (after sums, bins and stacks), in the words the picture uses.
import { encodeKey } from './address.js';
import { formatNumber } from './scale.js';

export const TABLE_ROWS = 200;

const measure = (layer) => (layer.window && !layer.delta ? layer.measure.toLowerCase() : layer.delta ? `change in ${layer.yField}${layer.delta === 'growth' ? ' (%)' : ''}` : layer.range && layer.yField ? `${layer.yField} to ${layer.y2Field}` : layer.box ? `median ${layer.yField}` : layer.yField || (layer.stat === 'count' ? 'count' : 'value'));

/** { columns: string[], rows: string[][], more: number } for the plans of one chart (several when faceted). */
export function tableOf(plans) {
  const fields = [];
  const measures = [];
  const rows = new Map();
  let more = 0;
  for (const plan of plans) for (const layer of plan.layers) {
    if (!layer.items.length || layer.mark === 'text') continue;
    const col = measure(layer);
    if (!measures.includes(col)) measures.push(col);
    const seen = new Map();
    for (const it of layer.items) {
      // A scatter's x is a number, not a name: it is part of what the point shows.
      const xf = plan.x && plan.x.field;
      const key = xf && typeof it.x === 'number' && !(xf in (it.key || {})) && !plan.cells ? { ...(it.key || {}), [xf]: formatNumber(it.x) } : it.key || {};
      for (const f of Object.keys(key)) if (!fields.includes(f)) fields.push(f);
      const q = encodeKey(it.key || {});
      const n = (seen.get(q) || 0) + 1;
      seen.set(q, n);
      const id = n > 1 ? `${q}#${n}` : q;
      let row = rows.get(id);
      if (!row) {
        if (rows.size >= TABLE_ROWS) { more++; continue; }
        row = { key, cells: {} };
        rows.set(id, row);
      }
      if (row.cells[col] === undefined) row.cells[col] = it.text == null ? '' : String(it.text);
    }
  }
  if (!rows.size) return null;
  return {
    columns: [...fields, ...measures],
    rows: [...rows.values()].map((r) => [...fields.map((f) => (r.key[f] == null ? '' : String(r.key[f]))), ...measures.map((m) => r.cells[m] ?? '')]),
    more,
  };
}
