import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  dateKey,
  estimateCost,
  formatBadge,
  formatCny,
  formatCountdown,
  holidaysFromTimor,
  isPeak,
  nextTransition,
} from '../src/core.js';

const fallback = JSON.parse(readFileSync(new URL('../assets/holiday-fallback.json', import.meta.url), 'utf8'));
const holidays = new Set(Object.values(fallback.years).flat());

function bj(iso) {
  return new Date(iso);
}

test('Beijing peak windows', () => {
  assert.equal(isPeak(bj('2026-12-09T01:00:00Z'), holidays), true); // Wed 09:00
  assert.equal(isPeak(bj('2026-12-09T03:59:00Z'), holidays), true); // Wed 11:59
  assert.equal(isPeak(bj('2026-12-09T04:00:00Z'), holidays), false); // Wed 12:00
  assert.equal(isPeak(bj('2026-12-09T06:00:00Z'), holidays), true); // Wed 14:00
  assert.equal(isPeak(bj('2026-12-09T10:00:00Z'), holidays), false); // Wed 18:00
});

test('weekend and holiday are off-peak; make-up workday is off-peak', () => {
  assert.equal(isPeak(bj('2026-12-12T02:00:00Z'), holidays), false); // Saturday
  assert.equal(isPeak(bj('2026-02-14T02:00:00Z'), holidays), false); // Saturday make-up workday
  assert.equal(isPeak(bj('2026-10-01T02:00:00Z'), holidays), false); // National Day
});

test('next transition at noon and at 18:00', () => {
  const noon = nextTransition(bj('2026-12-09T03:59:00Z'), holidays);
  assert.equal(dateKey(noon), '2026-12-09');
  assert.equal(new Date(noon).toISOString(), '2026-12-09T04:00:00.000Z');

  const evening = nextTransition(bj('2026-12-09T09:59:00Z'), holidays);
  assert.equal(new Date(evening).toISOString(), '2026-12-09T10:00:00.000Z');
});

test('official Flash and Pro prices, peak vs off-peak', () => {
  const usage = { inputTokens: 1_000_000 };
  assert.equal(estimateCost(usage, 'deepseek-v4-flash', 'peak').costCny, 2);
  assert.equal(estimateCost(usage, 'deepseek-v4-flash', 'offpeak').costCny, 1);
  assert.equal(estimateCost(usage, 'deepseek-v4-pro', 'peak').costCny, 9);
  assert.equal(estimateCost(usage, 'deepseek-v4-pro', 'offpeak').costCny, 4.5);
});

test('cache hit and output pricing', () => {
  const usage = { cacheReadTokens: 1_000_000, outputTokens: 1_000_000 };
  assert.equal(estimateCost(usage, 'flash', 'peak').costCny, 8.04);
  assert.equal(estimateCost(usage, 'flash', 'offpeak').costCny, 4.02);
});

test('unknown model records tokens but costs zero', () => {
  const priced = estimateCost({ inputTokens: 1000 }, 'some-other-model', 'peak');
  assert.equal(priced.costCny, 0);
  assert.equal(priced.modelClass, 'unknown');
});

test('holiday parser accepts timor.tech response', () => {
  const set = holidaysFromTimor({ code: 0, holiday: { '01-01': { holiday: true, date: '2026-01-01' }, '01-04': { holiday: false, date: '2026-01-04' } } });
  assert.deepEqual([...set], ['2026-01-01']);
});

test('formatting', () => {
  assert.equal(formatCny(0.0182, 4), '¥0.0182');
  assert.equal(formatCny(2.222, 3), '¥2.222');
  assert.equal(formatCountdown(2 * 60 * 60 * 1000 + 13 * 60 * 1000), '02:13');
  assert.equal(formatBadge({ phase: 'peak', nextTransition: 60 * 1000, now: 0, todayCostCny: 0.0182, totalCostCny: 2.222 }), '● 高峰 00:01 · ¥0.0182 · 总¥2.222');
});
