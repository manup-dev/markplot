import test from 'node:test';
import assert from 'node:assert/strict';
import { markplotPlugin, renderFigure, isMarkplotLang, fenceLang, MAX_BLOCKS_PER_DOC, render } from '../src/index.js';
import { EXAMPLE, audit } from './helpers.js';

// A stand-in for markdown-it: just enough of its shape for the plugin to hook.
function fakeMd() {
  const coreRules = [];
  const md = { core: { ruler: { push: (_n, fn) => coreRules.push(fn) } }, renderer: { rules: { fence: (tokens, idx) => `<pre>${tokens[idx].info}</pre>` } } };
  md.render = (fences, env = {}) => { coreRules.forEach((fn) => fn({ env })); return fences.map((f, i) => md.renderer.rules.fence(fences, i, {}, env, null)).join(''); };
  return md;
}
const fence = (info, content) => ({ info, content });

test('language check', () => {
  assert.deepEqual(['markplot', ' markplot v1', 'markplot x', 'Markplot', 'chart', ''].map((i) => isMarkplotLang(fenceLang(i))), [true, true, true, false, false, false]);
});
test('a figure wraps the picture and numbers the block', () => {
  const f = renderFigure(EXAMPLE, { blockIndex: 3 });
  assert.ok(f.html.startsWith('<figure class="mp-fig" data-mp-block="3"><svg '));
  assert.ok(f.html.endsWith('</svg>\n</figure>\n'));
  assert.ok(f.html.includes('class="mp mp-auto"'));
  assert.equal(f.anchors.entries[0].address, 'tickets');
  assert.ok(renderFigure('chart "T"\n  bar x=a y=b\n').html.includes('data-mp-errors="1"'));
  assert.ok(renderFigure(EXAMPLE, { blockIndex: -4, theme: '"><x' }).html.includes('data-mp-block="0"><svg'));
});
test('host theme: colours are variables with light fallbacks', () => {
  const svg = render(EXAMPLE, { theme: 'host' }).svg;
  assert.ok(svg.includes('class="mp mp-host"'));
  assert.ok(!svg.includes('<style') && !svg.includes(' class="mpf-'));
  assert.ok(svg.includes(' fill="#191919" style="fill:var(--mp-ink,#191919)"'));
  assert.ok(svg.includes(' fill="#257de0" style="fill:var(--mp-s0,#257de0)"'));
  assert.deepEqual(audit(svg), []);
});
test('plugin: only markplot fences, counted per render, deferred, capped', () => {
  const md = fakeMd();
  const seen = [];
  markplotPlugin(md, { defer: (env, html) => { seen.push(html); return `[${seen.length}]`; }, theme: 'host' });
  const env = {};
  assert.equal(md.render([fence('js', 'x'), fence('markplot', EXAMPLE), fence('markplot', EXAMPLE)], env), '<pre>js</pre>[1][2]');
  assert.ok(seen[0].includes('data-mp-block="0"') && seen[1].includes('data-mp-block="1"') && seen[0].includes('mp-host'));
  md.render([fence('markplot', EXAMPLE)], env); // a reused env starts from zero again
  assert.ok(seen[2].includes('data-mp-block="0"'));
  md.render([fence('markplot', EXAMPLE)], { mpBase: 100 });
  assert.ok(seen[3].includes('data-mp-block="100"'));
  const many = fakeMd();
  markplotPlugin(many);
  const out = many.render(Array.from({ length: MAX_BLOCKS_PER_DOC + 1 }, () => fence('markplot', 'chart "T"\n')));
  assert.ok(out.endsWith(`<figure class="mp-fig" data-mp-block="${MAX_BLOCKS_PER_DOC}"><p>Too many chart blocks in one document; only the first 50 are drawn.</p></figure>\n`));
});
