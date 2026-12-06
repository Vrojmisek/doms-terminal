import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PaperAccount } from '../web/src/demo/paper.mjs';

test('opening, repricing and closing affect only this visitor account, including fees', () => {
  const first = new PaperAccount();
  const other = new PaperAccount();
  first.updatePrices({ BTCUSDT: 100 });
  other.updatePrices({ BTCUSDT: 100 });
  first.order('BTCUSDT', 'Buy', 1000);
  assert.equal(first.snapshot().positions[0].size, 10);
  assert.equal(first.snapshot().wallet.balance, 9999.45);
  assert.equal(first.snapshot().wallet.available, 9799.45);
  first.updatePrices({ BTCUSDT: 110 });
  assert.equal(first.snapshot().wallet.equity, 10099.45);
  first.close('BTCUSDT', 100);
  assert.equal(first.snapshot().positions.length, 0);
  assert.equal(first.snapshot().wallet.balance, 10098.845);
  assert.equal(first.snapshot().closedPnl[0].pnl, 98.845);
  assert.equal(other.snapshot().wallet.balance, 10000);
  assert.deepEqual(other.snapshot().positions, []);
});

test('invalid inputs and insufficient margin leave the entire account unchanged', () => {
  const a = new PaperAccount();
  a.updatePrices({ BTCUSDT: 100 });
  a.setLeverage(1);
  const original = a.snapshot();
  for (const [side, usd] of [['Buy', NaN], ['Buy', -1], ['Sell', Infinity], ['Buy', 20001], ['Buy', 15000], ['Wrong', 100]]) {
    assert.throws(() => a.order('BTCUSDT', side, usd));
    assert.deepEqual(a.snapshot(), original);
  }
  assert.throws(() => a.order('UNKNOWNUSDT', 'Buy', 100));
  assert.deepEqual(a.snapshot(), original);
});

test('opposite trades reduce and then reverse a one-way paper position', () => {
  const a = new PaperAccount();
  a.updatePrices({ BTCUSDT: 100 });
  a.order('BTCUSDT', 'Buy', 1000);
  a.order('BTCUSDT', 'Sell', 400);
  assert.equal(a.snapshot().positions[0].size, 6);
  assert.equal(a.snapshot().closedPnl[0].qty, 4);
  a.order('BTCUSDT', 'Sell', 1000);
  assert.equal(a.snapshot().positions[0].side, 'Sell');
  assert.equal(a.snapshot().positions[0].size, 4);
});

test('partial closes, split stops, and take profit execute locally without covering more than the position', () => {
  const a = new PaperAccount();
  a.updatePrices({ BTCUSDT: 100 });
  a.order('BTCUSDT', 'Buy', 1000);
  a.tpsl('BTCUSDT', { tp: 120 });
  a.split('BTCUSDT', { levels: [{ price: '95', pct: '50' }, { price: '90', pct: '50' }], expectedSide: 'Buy', expectedSize: '10' });
  assert.equal(a.snapshot().orders.length, 2);
  a.updatePrices({ BTCUSDT: 94 });
  assert.equal(a.snapshot().positions[0].size, 5);
  assert.equal(a.snapshot().orders.length, 1);
  assert.equal(a.snapshot().closedPnl[0].reason, 'Částečný stop loss');
  a.close('BTCUSDT', 50);
  assert.equal(a.snapshot().positions[0].size, 2.5);
  assert.equal(Number(a.snapshot().orders[0].qty), 2.5);
  a.updatePrices({ BTCUSDT: 121 });
  assert.equal(a.snapshot().positions.length, 0);
  assert.equal(a.snapshot().orders.length, 0);
  assert.equal(a.snapshot().closedPnl[0].reason, 'Take profit');
});

test('quick stops are idempotent and reject a stale position or invalid trigger', () => {
  const a = new PaperAccount();
  a.updatePrices({ BTCUSDT: 100 });
  a.order('BTCUSDT', 'Sell', 1000);
  a.quickSl('BTCUSDT', 110, 50, 'Sell', '10');
  a.quickSl('BTCUSDT', 110, 50, 'Sell', '10');
  assert.equal(a.snapshot().orders.length, 1);
  assert.equal(Number(a.snapshot().orders[0].qty), 5);
  assert.throws(() => a.quickSl('BTCUSDT', 90, 50, 'Sell', '10'));
  assert.throws(() => a.quickSl('BTCUSDT', 110, 50, 'Sell', '9'));
  a.updatePrices({ BTCUSDT: 111 });
  assert.equal(a.snapshot().positions[0].size, 5);
  a.reset();
  assert.equal(a.snapshot().wallet.balance, 10000);
  assert.equal(a.snapshot().closedPnl.length, 0);
});

test('alerts fire once, and changing leverage validates available margin', () => {
  const a = new PaperAccount();
  a.updatePrices({ BTCUSDT: 100 });
  a.order('BTCUSDT', 'Buy', 15000);
  assert.throws(() => a.setLeverage(1));
  assert.equal(a.snapshot().positions[0].leverage, 5);
  a.alert('add', { symbol: 'BTCUSDT', price: 105 });
  assert.equal(a.updatePrices({ BTCUSDT: 106 }).length, 1);
  assert.equal(a.updatePrices({ BTCUSDT: 107 }).length, 0);
});
