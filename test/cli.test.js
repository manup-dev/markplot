import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXAMPLE } from './helpers.js';

const BIN = fileURLToPath(new URL('../bin/markplot.js', import.meta.url));
const run = (args, input) => spawnSync(process.execPath, [BIN, ...args], { input, encoding: 'utf8' });
const dir = mkdtempSync(join(tmpdir(), 'markplot-'));

test('render writes a marked svg and will not replace a stranger', () => {
  const src = join(dir, 'a.markplot');
  writeFileSync(src, EXAMPLE);
  assert.equal(run(['render', src]).status, 0);
  const svg = readFileSync(join(dir, 'a.svg'), 'utf8');
  assert.ok(svg.startsWith('<!-- made by markplot -->\n<svg'));
  assert.equal(run(['render', src]).status, 0, 'its own file may be written again');
  writeFileSync(join(dir, 'mine.svg'), '<svg/>');
  const r = run(['render', src, '--out', join(dir, 'mine.svg')]);
  assert.equal(r.status, 2);
  assert.equal(readFileSync(join(dir, 'mine.svg'), 'utf8'), '<svg/>');
});
test('standard input to standard output', () => {
  const r = run(['render', '-', '--theme', 'dark'], EXAMPLE);
  assert.equal(r.status, 0);
  assert.ok(r.stdout.startsWith('<svg') && r.stdout.includes('mp-dark'));
});
test('lint prints file:line:col and exits 1 on an error', () => {
  const bad = join(dir, 'bad.markplot');
  writeFileSync(bad, 'chart "T"\n  data\n    a, b\n    x, 1\n  bar x=a y=bb\n');
  const r = run(['lint', bad]);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /bad\.markplot:5:\d+ error unknown_field No column named "bb"\. Did you mean "b"\?/);
  assert.equal(run(['lint', '-'], EXAMPLE).status, 0);
});
test('usage errors', () => {
  assert.equal(run([]).status, 2);
  assert.equal(run(['render']).status, 2);
  assert.equal(run(['frobnicate', 'x']).status, 2);
  assert.equal(run(['render', join(dir, 'missing.markplot')]).status, 2);
});
test('the README picture is what the CLI draws', () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const r = run(['render', join(root, 'docs/example.markplot'), '--out', join(dir, 'example.svg')]);
  assert.equal(r.status, 0);
  assert.equal(readFileSync(join(dir, 'example.svg'), 'utf8'), readFileSync(join(root, 'docs/example.svg'), 'utf8'));
  const readme = readFileSync(join(root, 'README.md'), 'utf8');
  assert.ok(readme.includes(readFileSync(join(root, 'docs/example.markplot'), 'utf8').trim()), 'README shows the same source as docs/example.markplot');
});
