import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WATCH_HOT_MS, watchMove } from '../web/src/demo/watchlist.mjs';

const end = 1796815500;
const now = (end + 60) * 1000;
const sample = (growth, volume) => Array.from({ length: 95 }, (_, index) => {
  const offset = index - 94;
  return { time: end + offset * 60, close: 100 + Math.max(0, offset + 5) * growth, volume: offset > -5 ? volume : 100 };
});

test('watchlist needs completed contiguous candles, enough baseline, and abnormal price and volume', () => {
  const bars = sample(0.7, 320);
  const move = watchMove(bars, 'normal', null, now);
  assert.equal(move.dir, 'up');
  assert.ok(Math.abs(move.move - 0.035) < 1e-8);
  assert.equal(watchMove(bars, 'big', null, now), null);
  assert.equal(watchMove(sample(0.7, 100), 'normal', null, now), null);
  assert.equal(watchMove(bars.slice(-10), 'normal', null, now), null);
  assert.equal(watchMove(bars.filter(b => b.time !== end - 120), 'normal', null, now), null);
  assert.equal(watchMove(bars, 'normal', null, now - 60_000), null);
  assert.equal(watchMove(bars, 'normal', null, now + 240_000), null);
  assert.equal(watchMove(sample(-0.7, 320), 'normal', null, now).dir, 'down');
});

test('watchlist deduplicates a candle and suppresses repeat alerts until a material escalation', () => {
  const bars = sample(0.7, 320);
  const previous = watchMove(bars, 'normal', null, now);
  assert.equal(watchMove(bars, 'normal', previous, now), null);
  const earlier = { ...previous, barTime: end - 60 };
  assert.equal(watchMove(bars, 'normal', earlier, now), null);
  assert.equal(watchMove(sample(1.3, 380), 'normal', earlier, now).dir, 'up');
  assert.equal(watchMove(bars, 'normal', { ...earlier, at: now - WATCH_HOT_MS }, now).dir, 'up');
});
