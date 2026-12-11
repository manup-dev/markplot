import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const SRC = new URL('../src/', import.meta.url);
const files = readdirSync(SRC).filter((f) => f.endsWith('.js'));

test('only svg.js writes markup', () => {
  for (const f of files.filter((n) => n !== 'svg.js' && n !== 'markdownit.js')) {
    const text = readFileSync(new URL(f, SRC), 'utf8');
    for (const tag of ['<svg', '<rect', '<path', '<text', '<g ', '<g>', '<circle', '<line', '<style']) assert.ok(!text.includes(tag), `${f} contains ${tag}`);
  }
});
test('nothing reads the clock, the locale or chance', () => {
  for (const f of files) {
    const text = readFileSync(new URL(f, SRC), 'utf8');
    for (const bad of ['Math.random', 'Date.now', 'new Date()', 'toLocale', 'Intl.', 'process.', 'fetch(', 'import(', 'eval(', 'Function(']) assert.ok(!text.includes(bad), `${f} uses ${bad}`);
  }
});
test('no dependencies', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
  for (const f of files) for (const m of readFileSync(new URL(f, SRC), 'utf8').matchAll(/from '([^']+)'/g)) assert.ok(m[1].startsWith('./'), `${f} imports ${m[1]}`);
});
