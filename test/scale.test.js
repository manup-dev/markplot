import test from 'node:test';
import assert from 'node:assert/strict';
import { niceTicks, linearScale, bandScale, timeTicks, formatNumber, formatDate } from '../src/scale.js';

test('niceTicks', () => {
  assert.deepEqual(niceTicks(0, 410), [0, 100, 200, 300, 400, 500]);
  assert.deepEqual(niceTicks(0, 1), [0, 0.2, 0.4, 0.6, 0.8, 1]);
  assert.ok(niceTicks(-30, 70).includes(0));
  assert.ok(niceTicks(5, 5).length >= 2);
  assert.deepEqual(niceTicks(0, 0), [0, 1]);
  assert.deepEqual(niceTicks(NaN, 3), [0, 1]);
  assert.deepEqual(niceTicks(0, Infinity), [0, 1]);
  const t = niceTicks(0.001, 0.0042);
  assert.ok(t[0] <= 0.001 && t[t.length - 1] >= 0.0042 && t.length <= 8);
  const big = niceTicks(0, 2.4e9);
  assert.ok(big.length <= 8 && big[big.length - 1] >= 2.4e9);
});
test('linear and band', () => {
  assert.equal(linearScale([0, 10], [0, 100])(5), 50);
  assert.equal(linearScale([3, 3], [0, 100])(3), 50);
  const b = bandScale(['a', 'b'], [0, 100], 0.2);
  assert.equal(b.width, 40);
  assert.equal(b.pos('a'), 5);
  assert.equal(b.pos('b'), 55);
  assert.equal(b.center('b'), 75);
});
test('timeTicks land on calendar boundaries', () => {
  const r = timeTicks(Date.UTC(2025, 0, 15), Date.UTC(2026, 11, 20), 6);
  assert.ok(r.values.length >= 2 && r.values.length <= 8);
  for (const v of r.values) assert.equal(new Date(v).getUTCDate(), 1);
  const y = timeTicks(Date.UTC(2021, 0, 1), Date.UTC(2026, 0, 1), 6, 'year');
  assert.equal(y.unit, 'year');
  assert.deepEqual(y.values.map((v) => new Date(v).getUTCFullYear()), [2021, 2022, 2023, 2024, 2025, 2026]);
  assert.deepEqual(timeTicks(NaN, 1).values, []);
});
test('formats', () => {
  assert.equal(formatNumber(1200, 5000, 100), '1,200');
  assert.equal(formatNumber(12000, 50000, 10000), '12K');
  assert.equal(formatNumber(2500000, 5e6, 5e5), '2.5M');
  assert.equal(formatNumber(0.25, 1, 0.05), '0.25');
  assert.equal(formatNumber(0.2, 1, 0.2), '0.2');
  assert.equal(formatNumber(-400, 500, 100), '-400');
  assert.equal(formatNumber(0, 50000, 10000), '0');
  assert.equal(formatNumber(1234.5), '1,235');
  assert.equal(formatNumber(3.14159), '3.1');
  assert.equal(formatDate(Date.UTC(2026, 2, 9), 'day'), 'Mar 9');
  assert.equal(formatDate(Date.UTC(2026, 2, 1), 'month', true), 'Mar 2026');
  assert.equal(formatDate(Date.UTC(2026, 2, 1), 'year'), '2026');
});
