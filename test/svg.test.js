import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { render, esc } from '../src/index.js';
import { EXAMPLE, audit } from './helpers.js';

const DIR = new URL('./golden/', import.meta.url);
const goldens = readdirSync(DIR).filter((f) => f.endsWith('.markplot')).sort();

test('esc', () => {
  const out = esc('<a href="x">&\'\u0000\u0007ok');
  assert.equal(out, '&lt;a href=&quot;x&quot;&gt;&amp;&#39;ok');
});
test('shape of the picture', () => {
  const { svg, diagnostics } = render(EXAMPLE);
  assert.deepEqual(diagnostics, []);
  assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 '));
  assert.ok(svg.includes('role="img"'));
  assert.ok(svg.includes('<title>Support tickets by channel</title>'));
  assert.ok(svg.includes('<desc>Bar chart of tickets by channel, 2 series: Open, Closed.</desc>'));
});
test('same input, same bytes', () => assert.equal(render(EXAMPLE).svg, render(EXAMPLE).svg));
test('themes', () => {
  assert.ok(render(EXAMPLE, { theme: 'dark' }).svg.includes('class="mp mp-dark"'));
  assert.ok(render(`@theme dark\n${EXAMPLE}`).svg.includes('mp-dark'));
  assert.ok(render(EXAMPLE, { theme: 'auto' }).svg.includes('prefers-color-scheme:dark'));
  assert.ok(render(EXAMPLE, { theme: '"><script>' }).svg.includes('mp-light'));
});
test('a broken chart does not take the others down', () => {
  const r = render(readFileSync(new URL('errors.markplot', DIR), 'utf8'));
  assert.deepEqual(r.diagnostics.map((d) => d.code), ['unknown_field']);
  assert.ok(r.svg.includes('No column named &quot;bb&quot;'));
  assert.ok(r.svg.includes('>Fine</text>'));
});
test('nothing but allowed tags and attributes, even for hostile text', () => {
  const evil = ['<script>alert(1)</script>', '" onload="alert(1)', 'javascript:alert(1)', 'url(http://x/y)', '</svg><svg onload=x>', "'><img src=x onerror=y>", '</style><script>', '&#x3c;script&#x3e;', ']]>', '<!--'];
  const sources = goldens.map((f) => readFileSync(new URL(f, DIR), 'utf8'));
  for (const e of evil) {
    const q = e.replaceAll('"', '\\"');
    const cell = `"${e.replaceAll('"', '""')}"`;
    sources.push(`chart "${q}" #${e}\n  data\n    ${cell}, s, v\n    ${cell}, ${cell}, 1\n    b, c, 2\n  bar x=${cell} y=v color=s\n`);
    sources.push(`@theme ${e}\nchart "${q}"\n  data\n    a, v\n    ${cell}, 1\n    ${cell}2, 2\n  line x=a y=v\n  ${e} x=a\n`);
    sources.push(`chart "T" data=${e}\n  bar x=${e} y=${e}\n`);
  }
  for (const src of sources) {
    for (const theme of ['light', 'dark', 'auto', 'host']) assert.deepEqual(audit(render(src, { theme }).svg), [], src.slice(0, 80));
  }
});
test('golden pictures', () => {
  for (const f of goldens) {
    const svg = render(readFileSync(new URL(f, DIR), 'utf8')).svg;
    const out = new URL(f.replace('.markplot', '.svg'), DIR);
    if (process.env.UPDATE_GOLDEN || !existsSync(out)) writeFileSync(out, svg);
    assert.equal(svg, readFileSync(out, 'utf8'), `${f} changed; run UPDATE_GOLDEN=1 npm test if that is intended`);
  }
});
