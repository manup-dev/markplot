// Addresses: a name for a chart, a layer, a series or a single mark, made from the data and never from
// position, order on screen or colour. This is the contract hosts pin comments to (anchors: 1).
//   chart            tickets
//   layer            tickets/bar            (a second bar mark is bar-2)
//   series           tickets/bar?status=Open
//   mark             tickets/bar?channel=Chat&status=Open
//   range            revenue/line?month=2026-03..2026-06
//   reference line   revenue/@target       (trend lines and callouts are named the same way)
import { formatNumber, withUnit } from './scale.js';
import { slug } from './parse.js';

const SAFE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_.~';
const HEX = '0123456789ABCDEF';
const bytes = new TextEncoder();

// Percent-encoding that cannot throw, whatever the text.
export function enc(text) {
  let out = '';
  for (const ch of String(text)) {
    if (SAFE.includes(ch)) { out += ch; continue; }
    for (const b of bytes.encode(ch)) out += `%${HEX[b >> 4]}${HEX[b & 15]}`;
  }
  return out;
}

// Keys in sorted order, so the same mark always spells the same address.
export function encodeKey(key) {
  return Object.keys(key).sort().map((k) => `${enc(k)}=${enc(key[k])}`).join('&');
}

export function parseAddress(address) {
  const s = String(address);
  const q = s.indexOf('?');
  const path = q < 0 ? s : s.slice(0, q);
  const slash = path.indexOf('/');
  const out = { chart: slash < 0 ? path : path.slice(0, slash), layer: slash < 0 ? null : path.slice(slash + 1), query: q < 0 ? '' : s.slice(q + 1), keys: {} };
  if (out.query) for (const pair of out.query.split('&')) {
    const eq = pair.indexOf('=');
    try { out.keys[decodeURIComponent(eq < 0 ? pair : pair.slice(0, eq))] = eq < 0 ? '' : decodeURIComponent(pair.slice(eq + 1)); } catch (e) { out.bad = true; }
  }
  return out;
}

// Names every layer, series, mark and reference line in a plan. `facet` is {field: value} for one panel.
export function assignAddresses(plan, facet = null) {
  const counts = {};
  const fq = facet ? encodeKey(facet) : '';
  for (const layer of plan.layers) {
    const n = (counts[layer.mark] = (counts[layer.mark] || 0) + 1);
    layer.name = n === 1 ? layer.mark : `${layer.mark}-${n}`;
    const base = `${plan.id}/${layer.name}`;
    layer.addr = fq ? `${base}?${fq}` : base;
    const what = layer.window && !layer.delta ? layer.measure : layer.yField;
    layer.label = (layer.said ? layer.said : what ? `${what} (${layer.mark})` : layer.mark) + (facet ? `, ${Object.values(facet).join(', ')}` : '');
    layer.seriesAddr = null;
    if (layer.colorField) {
      layer.seriesAddr = new Map();
      for (const it of layer.items) {
        if (layer.seriesAddr.has(it.series) || !plan.series[it.series]) continue;
        const name = plan.series[it.series].name;
        layer.seriesAddr.set(it.series, { address: `${base}?${encodeKey({ ...(facet || {}), [layer.colorField]: name })}`, label: name + (facet ? `, ${Object.values(facet).join(', ')}` : '') });
      }
    }
    const seen = new Map();
    const taken = new Set(layer.seriesAddr ? [...layer.seriesAddr.values()].map((s) => s.address) : []);
    taken.add(layer.addr);
    for (const it of layer.items) {
      const key = it.key || {};
      const q = encodeKey(key);
      const times = (seen.get(q) || 0) + 1;
      seen.set(q, times);
      let addr = q ? `${base}?${q}` : base;
      // Two rows with the same key, or a row with no naming column: fall back to a count. The map says so.
      if (times > 1 || taken.has(addr)) { addr = `${base}?${q ? `${q}&` : ''}~=${times}`; it.ordinal = true; }
      it.addr = addr;
      const names = Object.values(key).join(', ');
      const num = (v) => withUnit(formatNumber(v), it.pre === undefined ? layer.pre : it.pre, it.suf === undefined ? layer.suf : it.suf);
      it.text = it.box ? `median ${num(it.box.med)}` : layer.range ? `${num(it.y0)} to ${num(it.y1)}`
        : layer.delta ? withUnit(`${it.value > 0 ? '+' : ''}${formatNumber(it.value)}`, layer.pre, layer.suf) : num(it.value);
      it.say = `${names || layer.label}: ${it.text}${it.note ? ` (${it.note})` : ''}`;
    }
  }
  const used = new Set();
  for (const ref of [...(plan.refs || []), ...(plan.notes || [])]) {
    const stem = ref.stem || slug(ref.label) || 'rule';
    let id = stem;
    for (let k = 2; used.has(id); k++) id = `${stem}-${k}`;
    used.add(id);
    ref.addr = `${plan.id}/@${id}`;
  }
  return plan;
}
