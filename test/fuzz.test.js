import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { render } from '../src/index.js';
import { audit } from './helpers.js';
import { CHART_TYPES } from '../src/catalog.js';

// A seeded generator, so a failure can be replayed.
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}
const WORDS = ['chart', 'data', 'bar', 'line', 'area', 'point', 'scale', 'x=a', 'y=b', 'y=sum(b)', 'y=count()', 'color=c', 'stack', 'stack=percent', 'dodge', 'flip',
  'cell', 'rule', 'text', 'box', 'pie', 'donut', 'radar', 'histogram', 'heatmap', 'waterfall', 'lollipop', 'sparkline', 'boxplot', 'polar', 'bare', 'inner=0.6', 'inner=9',
  'facet=c', 'facet=a', 'cols=2', 'y2=c', 'size=b', 'label=a', 'x=bin(b)', 'x=bin(b,1e9)', 'x=bin(a,0)', 'y=waterfall(b)', 'total', 'curve=smooth', 'curve=step', 'log', 'y', 'y=7', 'y=-3', 'color=mean(b)', 'bins=3',
  'funnel', 'gauge', 'treemap', 'sankey', 'trend', 'callout', 'stat', 'band', 'x=1..3', 'y=2..1', 'x=..', 'y=running(b)', 'y=rolling(b,2)', 'y=rolling(b,1e9)', 'y=share(b)', 'y=index(b)', '$5, 2%, €3', 'from=a', 'to=c', 'to=a', 'y=change(b)', 'y=growth(b,2)', 'y=growth(b,1e9)', 'x=2026-01', 'x=1', 'color=x',
  '"T"', '#id', '@theme', 'dark', 'data=d', 'domain=0..5', 'domain=5..0', 'zero=false', 'sort=-y', 'a, b, c', '1, 2, 3', 'x, 2026-01, 5', ',,,', '"', '//', '=', 'y=(', 'y=)(',
  '-1e309', 'NaN', 'Infinity', '0', '-0', '1e308', '9999999999999999999999', '\t', '  ', '    ', '\u0000', '‮', '🙂', '<', '&'];
const DIR = new URL('./golden/', import.meta.url);
const goldens = readdirSync(DIR).filter((f) => f.endsWith('.markplot')).map((f) => readFileSync(new URL(f, DIR), 'utf8'));
for (const t of CHART_TYPES) goldens.push(t.source);

function make(r, i) {
  const kind = i % 3;
  if (kind === 0) { let s = ''; const n = Math.floor(r() * 300); for (let k = 0; k < n; k++) s += String.fromCharCode(Math.floor(r() * 300)); return s; }
  if (kind === 1) {
    let s = ''; const n = 1 + Math.floor(r() * 40);
    for (let k = 0; k < n; k++) s += WORDS[Math.floor(r() * WORDS.length)] + (r() < 0.3 ? '\n' + ' '.repeat(Math.floor(r() * 3) * 2) : ' ');
    return s;
  }
  const lines = goldens[Math.floor(r() * goldens.length)].split('\n');
  const edits = 1 + Math.floor(r() * 4);
  for (let k = 0; k < edits; k++) {
    const at = Math.floor(r() * lines.length); const op = r();
    if (op < 0.3) lines.splice(at, 1);
    else if (op < 0.5) lines.splice(at, 0, lines[Math.floor(r() * lines.length)] || '');
    else if (op < 0.7) lines[at] = (lines[at] || '').slice(0, Math.floor(r() * 20));
    else if (op < 0.85) lines[at] = WORDS[Math.floor(r() * WORDS.length)] + ' ' + (lines[at] || '');
    else lines[at] = (lines[at] || '').replace(/\d+/, WORDS[Math.floor(r() * WORDS.length)]);
  }
  return lines.join('\n');
}

test('2,000 seeded inputs: never throws, always a clean picture, never slow', () => {
  const r = rng(20261210);
  let slowest = 0;
  for (let i = 0; i < 2000; i++) {
    const src = make(r, i);
    const t0 = performance.now();
    const out = render(src);
    slowest = Math.max(slowest, performance.now() - t0);
    assert.equal(typeof out.svg, 'string');
    assert.ok(out.svg.startsWith('<svg'), `input ${i}`);
    assert.ok(!out.svg.includes('NaN') || src.includes('NaN'), `NaN in output for input ${i}: ${JSON.stringify(src.slice(0, 120))}`);
    assert.ok(!out.diagnostics.some((d) => d.code === 'internal'), `internal error for input ${i}: ${JSON.stringify(src)}`);
    if (i % 10 === 0) assert.deepEqual(audit(out.svg), [], `input ${i}`);
  }
  assert.ok(slowest < 200, `slowest input took ${slowest.toFixed(0)} ms`);
});
test('odd arguments', () => {
  for (const v of [undefined, null, 0, {}, [], 'chart']) assert.ok(render(v).svg.startsWith('<svg'));
  assert.ok(render('chart "T"', { width: NaN, theme: 7 }).svg.startsWith('<svg'));
});
test('big but legal input stays fast', () => {
  let src = 'chart "Big"\n  data\n    d, s, v\n';
  for (let i = 0; i < 3900; i++) src += `    ${2000 + (i % 400)}-${String((i % 12) + 1).padStart(2, '0')}, s${i % 8}, ${i}\n`;
  src = src.split('\n').slice(0, 1990).join('\n') + '\n  line x=d y=v color=s\n';
  const t0 = performance.now();
  const out = render(src);
  assert.ok(performance.now() - t0 < 500);
  assert.ok(out.svg.includes('<path'));
});
