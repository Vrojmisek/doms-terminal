import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupHeadlines } from '../web/src/news-markers.js';
import { computeTodayStats, evaluateDiscipline, startOfLocalDay } from '../web/src/discipline.js';
import { breakEvenPrice } from '../web/src/demo/trade-math.mjs';

test('one marker per candle, newest first, respects the symbol and cleared desk', () => {
  const item = (time, symbol = 'MSFT') => ({ time, receivedAt: time, symbols: [symbol] });
  const groups = groupHeadlines([item(4000), item(61000), item(62000), item(63000, 'IBM'), item(130000)], 'MSFT', 60, 4000);
  assert.deepEqual(groups.map(g => [g.time, g.items.map(i => i.time)]), [[60,[62000,61000]], [120,[130000]]]);
});

test('the giveback reminder is opt-in and uses realised profit since local midnight', () => {
  const now = new Date(2026, 11, 14, 12).getTime();
  const day = startOfLocalDay(now);
  const trades = [{time: day - 1, pnl: 150}, {time: day + 1000, pnl: 30}, {time: day + 2000, pnl: -11}];
  const stats = computeTodayStats(trades, now);
  assert.deepEqual([stats.peak, stats.pnl, stats.giveback], [30, 19, 11]);
  assert.equal(evaluateDiscipline(stats, {}, now).givebackHit, false);
  assert.equal(evaluateDiscipline(stats, {givebackWarn: 11}, now).givebackHit, true);
  assert.equal(computeTodayStats(trades, now + 86400000).giveback, 0);
});

test('BE+ accounts for both fees and rounds in the profitable direction', () => {
  assert.equal(breakEvenPrice({entry: 100, side: 'Buy'}, '0.01', 0.055), 100.12);
  assert.equal(breakEvenPrice({entry: 100, side: 'Sell'}, '0.01', 0.055), 99.89);
});
