import test from 'node:test';
import assert from 'node:assert/strict';
import { parseNumber, parseDate, typeData } from '../src/data.js';

test('parseNumber', () => {
  const cases = { '120': 120, '$1,200.50': 1200.5, '45%': 45, '1.2k': 1200, '3M': 3e6, '(12)': -12, '-7': -7, '0': 0, '0.5': 0.5,
    '1,234,567': 1234567 };
  for (const [k, v] of Object.entries(cases)) assert.equal(parseNumber(k), v, k);
  for (const bad of ['-', '', '08904', 'abc', '1,2', '12,34', '1.', 'k', '1e5x', '1 2']) assert.equal(parseNumber(bad), null, bad);
});
test('parseDate', () => {
  assert.equal(parseDate('2026'), Date.UTC(2026, 0, 1));
  assert.equal(parseDate('2026-03'), Date.UTC(2026, 2, 1));
  assert.equal(parseDate('2026-03-09'), Date.UTC(2026, 2, 9));
  for (const bad of ['03/09/2026', '2026-13', '2026-02-30', '26', '2026-3-9', '']) assert.equal(parseDate(bad), null, bad);
});
test('typeData decides per column', () => {
  const t = typeData({ header: ['name', 'v', 'when', 'code', 'year', 'mixed'], rows: [
    ['a', '1', '2026-01', '08904', '2021', '1'],
    ['b', '$2', '2026-02', '10001', '2022', 'x'],
    ['c', '', '2026-03', '10002', '2023', '3'],
  ] });
  assert.deepEqual(t.columns.map((c) => c.type), ['category', 'number', 'date', 'category', 'date', 'category']);
  assert.equal(t.columns[4].yearLike, true);
  assert.equal(t.rows[1].v, 2);
  assert.equal(t.rows[2].v, null);
  assert.equal(t.rows[0].code, '08904');
  assert.equal(t.rows[0].year, Date.UTC(2021, 0, 1));
});
test('numbers outside year range stay numbers', () => {
  assert.equal(typeData({ header: ['v'], rows: [['1500'], ['2500']] }).columns[0].type, 'number');
});
