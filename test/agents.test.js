import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';
import { render, lint, AI_CONTRACT, CONTRACT_EXAMPLE, MARKS, STATS, DELTAS, SUGAR, SHAPES, NOTES, PALETTES, THEMES, CHART_TYPES, LIMITS } from '../src/index.js';
import { CONTRACT_SHARED } from '../src/contract.js';
import { fences, playgroundLink } from '../bin/cli-lib.js';
import { createHandler } from '../bin/mcp.js';
import { TOOLS } from '../bin/mcp-tools.js';
import { EXAMPLE } from './helpers.js';

const BIN = fileURLToPath(new URL('../bin/markplot.js', import.meta.url));
const run = (args, input) => spawnSync(process.execPath, [BIN, ...args], { input, encoding: 'utf8' });
const dir = mkdtempSync(join(tmpdir(), 'markplot-agents-'));

test('the contract names every word of the language and its examples are clean', () => {
  for (const w of [...MARKS, ...STATS, ...DELTAS, ...Object.keys(SUGAR), ...SHAPES, ...NOTES, ...Object.keys(PALETTES), '@theme', '@palette', 'facet=', 'flip', 'bare', 'scale y']) assert.ok(AI_CONTRACT.includes(w), w);
  assert.ok(AI_CONTRACT.includes(`at most ${LIMITS.series} series`));
  assert.ok(AI_CONTRACT.length < 9000, 'short enough to paste into a prompt');
  for (const src of [CONTRACT_EXAMPLE, CONTRACT_SHARED]) {
    assert.ok(AI_CONTRACT.includes(src));
    assert.deepEqual(lint(src), []);
  }
  // Every one-line sample in the contract that starts with a mark or chart name parses as that line of a chart.
  const words = new Set([...MARKS, ...Object.keys(SUGAR)]);
  const samples = AI_CONTRACT.split('\n').filter((l) => l.startsWith('  ') && words.has(l.trim().split(' ')[0])).flatMap((l) => l.split(/ {3,}/).map((s) => s.trim()).filter((s) => words.has(s.split(' ')[0]) && s.includes('=')));
  assert.ok(samples.length > 20);
  for (const s of samples) {
    const cols = [...s.matchAll(/(?:x|y|y2|color|size|label|from|to)=(?:[a-z]+\()?([a-z]+)/g)].map((m) => m[1]);
    const r = render(`chart "T"\n  data\n    ${cols.join(', ') || 'a'}\n    ${cols.map(() => '1').join(', ') || '1'}\n  ${s}\n`);
    assert.deepEqual(r.diagnostics.filter((d) => /^unknown|^bad_token/.test(d.code) || d.message.startsWith('Unknown')).map((d) => d.message), [], s);
  }
});

test('a palette reorders the series colours and nothing else', () => {
  for (const [name, order] of Object.entries(PALETTES)) assert.deepEqual([...order].sort(), [0, 1, 2, 3, 4, 5, 6, 7], name);
  const plain = render(EXAMPLE).svg;
  assert.equal(render(`@palette default\n${EXAMPLE}`).svg, plain);
  assert.equal(render(EXAMPLE, { palette: 'nope' }).svg, plain);
  const body = (svg) => svg.slice(svg.indexOf('</style>'));
  const sunset = render(`@palette sunset\n${EXAMPLE}`).svg;
  assert.ok(body(plain).includes('mpf-s0') && !body(plain).includes('mpf-s6'));
  assert.ok(body(sunset).includes('mpf-s1') && body(sunset).includes('mpf-s6') && !body(sunset).includes('mpf-s0'));
  assert.equal(body(sunset).replace(/mp([fs])-s1/g, 'mp$1-s0').replace(/mp([fs])-s6/g, 'mp$1-s1'), body(plain));
  assert.equal(render(EXAMPLE, { palette: 'sunset' }).svg, sunset);
  // A host that themes with variables gets the hue's variable, so its own dark colours still match.
  assert.ok(render(`@palette sunset\n${EXAMPLE}`, { theme: 'host' }).svg.includes(`var(--mp-s1,${THEMES.light.s1})`));
  assert.ok(lint('@palette neon\nchart "T"\n').some((d) => d.code === 'bad_value' && d.message.includes('sunset')));
});

test('a function call may hold a space, and a rule takes an id', () => {
  const src = (y) => `chart "T" #c\n  data\n    d, v\n    2026-01-01, 1\n    2026-01-02, 3\n    2026-01-03, 6\n  bar x=d y=${y}\n  rule y=2 "Goal" #target\n`;
  assert.deepEqual(lint(src('change(v, 2)')), []);
  assert.equal(render(src('change(v, 2)')).svg, render(src('change(v,2)')).svg);
  assert.ok(render(src('v')).anchors.entries.some((e) => e.address === 'c/@target'));
  assert.ok(lint(src('sum( v')).some((d) => d.severity === 'error'), 'an unclosed bracket is still an error, not a swallowed line');
});

test('fences are found in markdown with their line numbers', () => {
  const md = `# T\n\n\`\`\`js\nchart "no"\n\`\`\`\n\n\`\`\`markplot\nchart "A"\n\`\`\`\n\n  ~~~~markplot extra\n  chart "B"\n  ~~~\n  x\n  ~~~~\n\`\`\`markplot\nchart "C"`;
  assert.deepEqual(fences(md), [{ body: 'chart "A"\n', line: 8 }, { body: 'chart "B"\n~~~\nx\n', line: 12 }, { body: 'chart "C"\n', line: 17 }]);
  assert.deepEqual(fences('no fences'), []);
});

test('command line: contract, examples, link, and lint over a markdown file', async () => {
  assert.equal(run(['contract']).stdout, `${AI_CONTRACT}\n`);
  assert.equal(run(['examples', 'funnel']).stdout, CHART_TYPES.find((t) => t.name === 'funnel').source);
  assert.equal(run(['examples']).stdout.trim().split('\n').length, CHART_TYPES.length);
  assert.equal(run(['examples', 'nope']).status, 2);

  const md = join(dir, 'doc.md');
  writeFileSync(md, `# Report\n\n\`\`\`markplot\n${EXAMPLE}\`\`\`\n\ntext\n\n\`\`\`markplot\nchart "T"\n  data\n    a, b\n    x, 1\n  bar x=a y=bb\n\`\`\`\n`);
  const r = run(['lint', md]);
  assert.equal(r.status, 1);
  const line = 3 + (EXAMPLE.split('\n').length - 1) + 5 + 5; // the heading and fence, the first block, then down to the bad mark line
  assert.match(r.stdout, new RegExp(`doc\\.md:${line}:\\d+ error unknown_field`));
  assert.equal(run(['lint', join(dir, 'none.md')]).status, 2);
  writeFileSync(join(dir, 'plain.md'), '# nothing here\n');
  assert.equal(run(['lint', join(dir, 'plain.md')]).status, 2);

  const link = run(['link', md]).stdout.trim();
  assert.equal(link, playgroundLink(EXAMPLE));
  assert.ok(link.startsWith('https://manup-dev.github.io/markplot/#v1:'));
  // The playground's own decoder reads the link back.
  const { decodeShare } = await import('../playground/share.js');
  assert.equal(await decodeShare(link.slice(link.indexOf('#'))), EXAMPLE);
  assert.equal(inflateRawSync(Buffer.from(link.split('#v1:')[1], 'base64url')).toString('utf8'), EXAMPLE);
  assert.match(run(['link', md, '--block', '2']).stdout, /#v1:/);
  assert.equal(run(['link', md, '--block', '3']).status, 2);
  assert.equal(run(['render', '-', '--palette', 'sunset'], EXAMPLE).stdout, render(EXAMPLE, { palette: 'sunset' }).svg);
});

test('mcp: the handshake, the five tools, and writes kept inside the root', () => {
  const log = [];
  const h = createHandler({ root: dir, log: (m) => log.push(m) });
  const call = (name, args) => h({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }).result;
  const init = h({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }).result;
  assert.equal(init.serverInfo.name, 'markplot');
  assert.equal(init.protocolVersion, '2025-06-18');
  assert.equal(h({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
  assert.deepEqual(h({ jsonrpc: '2.0', id: 2, method: 'tools/list' }).result.tools.map((t) => t.name), ['get_markplot_grammar', 'markplot_examples', 'lint_markplot', 'markplot_link', 'render_markplot']);
  for (const t of TOOLS) assert.ok(t.description.length > 40 && t.inputSchema.additionalProperties === false, t.name);

  assert.equal(call('get_markplot_grammar', {}).content[0].text, AI_CONTRACT);
  assert.ok(call('markplot_examples', {}).content[0].text.includes('sankey: Sankey'));
  assert.ok(call('markplot_examples', { form: 'sankey' }).content[0].text.includes('sankey from=source to=target'));
  assert.equal(call('markplot_examples', { form: 'nope' }).isError, true);

  const good = call('lint_markplot', { source: EXAMPLE });
  assert.equal(good.structuredContent.ok, true);
  assert.equal(good.structuredContent.charts.length, 1);
  assert.match(good.content[0].text, /Drawn:\n\S+: \S/);
  const bad = call('lint_markplot', { source: 'chart "T"\n  data\n    a, b\n    x, 1\n  bar x=a y=bb\n' });
  assert.equal(bad.structuredContent.ok, false);
  assert.match(bad.content[0].text, /^5:\d+ error unknown_field/);
  assert.equal(call('markplot_link', { source: EXAMPLE }).structuredContent.url, playgroundLink(EXAMPLE));

  assert.ok(call('render_markplot', { source: EXAMPLE, theme: 'dark', palette: 'berry', width: 500 }).content[0].text.startsWith('<svg'));
  assert.equal(call('render_markplot', { source: 'nothing' }).isError, true);
  assert.match(call('render_markplot', { source: EXAMPLE, out: 'charts/a.svg' }).content[0].text, /^Wrote charts\/a\.svg/);
  assert.ok(readFileSync(join(dir, 'charts/a.svg'), 'utf8').startsWith('<!-- made by markplot -->\n<svg'));
  assert.match(call('render_markplot', { source: EXAMPLE, out: 'charts/a.svg' }).content[0].text, /^Wrote/, 'its own file may be written again');
  writeFileSync(join(dir, 'mine.svg'), '<svg/>');
  for (const out of ['mine.svg', '../out.svg', '/tmp/out.svg', 'a.txt', '.hidden.svg']) assert.equal(call('render_markplot', { source: EXAMPLE, out }).isError, true, out);
  assert.equal(readFileSync(join(dir, 'mine.svg'), 'utf8'), '<svg/>');
  assert.ok(!existsSync(join(dir, '../out.svg')));

  for (const args of [{ source: 5 }, {}, { source: EXAMPLE, nope: '1' }, { source: EXAMPLE, theme: 'neon' }, { source: EXAMPLE, width: '5' }, { source: 'x'.repeat(200_001) }]) assert.equal(call(args.theme || args.width ? 'render_markplot' : 'lint_markplot', args).isError, true, JSON.stringify(args).slice(0, 60));
  assert.equal(h({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'nope' } }).error.code, -32602);
  assert.equal(h({ jsonrpc: '2.0', id: 4, method: 'nope' }).error.code, -32601);
  assert.deepEqual(log, []);

  // Over stdio: one JSON message per line in, one per line out, and nothing else on stdout.
  const r = run(['mcp', '--root', dir], '{"jsonrpc":"2.0","id":1,"method":"ping"}\nnot json\n');
  assert.deepEqual(r.stdout.trim().split('\n').map((l) => JSON.parse(l)).map((m) => m.result ? 'ok' : m.error.code), ['ok', -32700]);
});
