import test from 'node:test';
import assert from 'node:assert/strict';
import { lexLine } from '../src/lex.js';
import { splitCsv } from '../src/csv.js';

const shape = (r) => r.tokens.map((t) => t.t === 'kv' ? `kv ${t.k}=${t.v}` : `${t.t} ${t.v}`);

test('mark line', () => {
  const r = lexLine('  bar x=channel y=sum(tickets) stack');
  assert.equal(r.indent, 2);
  assert.deepEqual(shape(r), ['word bar', 'kv x=channel', 'kv y=sum(tickets)', 'word stack']);
  assert.equal(r.tokens[1].col, 7);
});
test('chart line with escaped quotes, flag and id', () => {
  assert.deepEqual(shape(lexLine('chart "A \\"q\\" b" flip #t1')), ['word chart', 'label A "q" b', 'word flip', 'id t1']);
});
test('header', () => assert.deepEqual(shape(lexLine('@theme dark')), ['at theme', 'word dark']));
test('quoted value', () => {
  const r = lexLine('bar x="Sales region" y=v');
  assert.deepEqual(shape(r), ['word bar', 'kv x=Sales region', 'kv y=v']);
  assert.equal(r.tokens[1].quoted, true);
});
test('comments', () => {
  assert.deepEqual(shape(lexLine('// all')), []);
  assert.deepEqual(shape(lexLine('bar x=a // tail')), ['word bar', 'kv x=a']);
  assert.deepEqual(shape(lexLine('chart "a // b"')), ['word chart', 'label a // b']);
});
test('errors', () => {
  assert.equal(lexLine('\tbar').error, 'tab');
  assert.equal(lexLine('  \tbar').error, 'tab');
  assert.equal(lexLine('chart "open').error, 'quote');
  assert.equal(lexLine('bar x="open').error, 'quote');
});
test('csv', () => {
  assert.deepEqual(splitCsv('a, "b, c" , "say ""hi""",'), ['a', 'b, c', 'say "hi"', '']);
  assert.deepEqual(splitCsv('Email, Open, 120'), ['Email', 'Open', '120']);
  assert.deepEqual(splitCsv(''), ['']);
  assert.deepEqual(splitCsv('"unclosed, x'), ['unclosed, x']);
});
