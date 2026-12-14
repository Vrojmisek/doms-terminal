import { test } from 'node:test';
import assert from 'node:assert/strict';

test('a partial exit floors to whole lots and cannot silently close the last lot', () => {
  const a = new PaperAccount();
  a.updatePrices({ AAPL: 100 });
  a.order('AAPL', 'Buy', 0.000003);
  a.close('AAPL', 75);
  assert.equal(a.position('AAPL').size, 1e-8);
  assert.throws(() => a.close('AAPL', 50));
  assert.equal(a.closedPnl.length, 1);
});

test('verified remainder cannot close a new trade, journal remembers stops at exit', () => {
  const a = new PaperAccount();
  a.updatePrices({ AAPL: 100 });
  const before = a.order('AAPL', 'Buy', 1000).positions[0];
  a.tpsl('AAPL', { sl: 95 });
  a.updatePrices({ AAPL: 110 });
  a.quickSl('AAPL', 100.12, 100, 'Buy', '10', { entry: 100, sl: 95, fee: 0.055 });
  assert.throws(() => a.quickSl('AAPL', 100, 100, 'Buy', '10', { entry: 100, sl: 100.12, fee: 0 }));
  a.close('AAPL', 50);
  a.close('AAPL', 100, undefined, before, true);
  assert.deepEqual(a.closedPnl[0].changes.map(c => c.sl), [95, 100.12]);
  a.order('AAPL', 'Buy', 500);
  assert.throws(() => a.close('AAPL', 100, undefined, before, true));
});

test('a chart limit stays pending until the public quote crosses, then fills locally', () => {
  const account = new PaperAccount();
  account.updatePrices({ MSFT: 100 });
  account.limit('MSFT', 'Buy', 950, 95);
  assert.equal(account.snapshot().positions.length, 0);
  assert.equal(account.snapshot().orders[0].price, 95);
  assert.equal(account.snapshot().wallet.available, 9049.4775);
  account.updatePrices({ MSFT: 96 });
  assert.equal(account.snapshot().orders.length, 1);
  account.updatePrices({ MSFT: 94 });
  assert.equal(account.snapshot().orders.length, 0);
  assert.equal(account.snapshot().positions[0].entry, 94);
  assert.equal(account.snapshot().positions[0].size, 10);
});

test('partial take profits and stop losses remain independent and never over-close', () => {
  const account = new PaperAccount();
  account.updatePrices({ MSFT: 100 });
  account.order('MSFT', 'Buy', 1000);
  account.quickSl('MSFT', 90, 100, 'Buy', 10);
  account.quickTp('MSFT', 110, 25, 'Buy', 10);
  account.quickTp('MSFT', 120, 25, 'Buy', 10);
  assert.equal(account.snapshot().orders.filter(o => o.stopType === 'PartialTakeProfit').length, 2);
  account.updatePrices({ MSFT: 111 });
  assert.equal(account.snapshot().positions[0].size, 7.5);
  assert.equal(account.snapshot().positions[0].sl, 90);
  account.updatePrices({ MSFT: 89 });
  assert.equal(account.snapshot().positions.length, 0);
  assert.equal(account.snapshot().orders.length, 0);
  assert.deepEqual(account.snapshot().closedPnl.map(p => p.qty), [7.5, 2.5]);
});
import { PaperAccount } from '../web/src/demo/paper.mjs';

test('opening, repricing and closing affect only this visitor account, including fees', () => {
  const first = new PaperAccount();
  const other = new PaperAccount();
  first.updatePrices({ AAPL: 100 });
  other.updatePrices({ AAPL: 100 });
  first.order('AAPL', 'Buy', 1000);
  assert.equal(first.snapshot().positions[0].size, 10);
  assert.equal(first.snapshot().wallet.balance, 9999.45);
  assert.equal(first.snapshot().wallet.available, 8999.45);
  first.updatePrices({ AAPL: 110 });
  assert.equal(first.snapshot().wallet.equity, 10099.45);
  first.close('AAPL', 100);
  assert.equal(first.snapshot().positions.length, 0);
  assert.equal(first.snapshot().wallet.balance, 10098.845);
  assert.equal(first.snapshot().closedPnl[0].pnl, 98.845);
  assert.equal(other.snapshot().wallet.balance, 10000);
  assert.deepEqual(other.snapshot().positions, []);
});

test('invalid inputs and insufficient margin leave the entire account unchanged', () => {
  const a = new PaperAccount();
  a.updatePrices({ AAPL: 100 });
  a.setLeverage(1);
  const original = a.snapshot();
  for (const [side, usd] of [['Buy', NaN], ['Buy', -1], ['Sell', Infinity], ['Buy', 20001], ['Buy', 15000], ['Wrong', 100]]) {
    assert.throws(() => a.order('AAPL', side, usd));
    assert.deepEqual(a.snapshot(), original);
  }
  assert.throws(() => a.order('UNKNOWN', 'Buy', 100));
  assert.deepEqual(a.snapshot(), original);
});

test('opposite trades reduce and then reverse a one-way paper position', () => {
  const a = new PaperAccount();
  a.updatePrices({ AAPL: 100 });
  a.order('AAPL', 'Buy', 1000);
  a.order('AAPL', 'Sell', 400);
  assert.equal(a.snapshot().positions[0].size, 6);
  assert.equal(a.snapshot().closedPnl[0].qty, 4);
  a.order('AAPL', 'Sell', 1000);
  assert.equal(a.snapshot().positions[0].side, 'Sell');
  assert.equal(a.snapshot().positions[0].size, 4);
});

test('partial closes, split stops, and take profit execute locally without covering more than the position', () => {
  const a = new PaperAccount();
  a.updatePrices({ AAPL: 100 });
  a.order('AAPL', 'Buy', 1000);
  a.tpsl('AAPL', { tp: 120 });
  a.split('AAPL', { levels: [{ price: '95', pct: '50' }, { price: '90', pct: '50' }], expectedSide: 'Buy', expectedSize: '10' });
  assert.equal(a.snapshot().orders.length, 2);
  a.updatePrices({ AAPL: 94 });
  assert.equal(a.snapshot().positions[0].size, 5);
  assert.equal(a.snapshot().orders.length, 1);
  assert.equal(a.snapshot().closedPnl[0].reason, 'Částečný stop loss');
  a.close('AAPL', 50);
  assert.equal(a.snapshot().positions[0].size, 2.5);
  assert.equal(Number(a.snapshot().orders[0].qty), 2.5);
  a.updatePrices({ AAPL: 121 });
  assert.equal(a.snapshot().positions.length, 0);
  assert.equal(a.snapshot().orders.length, 0);
  assert.equal(a.snapshot().closedPnl[0].reason, 'Take profit');
});

test('quick stops are idempotent and reject a stale position or invalid trigger', () => {
  const a = new PaperAccount();
  a.updatePrices({ AAPL: 100 });
  a.order('AAPL', 'Sell', 1000);
  a.quickSl('AAPL', 110, 50, 'Sell', '10');
  a.quickSl('AAPL', 110, 50, 'Sell', '10');
  assert.equal(a.snapshot().orders.length, 1);
  assert.equal(Number(a.snapshot().orders[0].qty), 5);
  assert.throws(() => a.quickSl('AAPL', 90, 50, 'Sell', '10'));
  assert.throws(() => a.quickSl('AAPL', 110, 50, 'Sell', '9'));
  a.updatePrices({ AAPL: 111 });
  assert.equal(a.snapshot().positions[0].size, 5);
  a.reset();
  assert.equal(a.snapshot().wallet.balance, 10000);
  assert.equal(a.snapshot().closedPnl.length, 0);
});

test('alerts fire once, and changing leverage validates available margin', () => {
  const a = new PaperAccount();
  a.updatePrices({ AAPL: 100 });
  a.order('AAPL', 'Buy', 8000);
  a.setLeverage(5);
  assert.equal(a.snapshot().positions[0].leverage, 5);
  assert.equal(a.snapshot().wallet.available, 8395.6);
  a.order('AAPL', 'Buy', 10000);
  assert.throws(() => a.setLeverage(1));
  assert.equal(a.snapshot().positions[0].leverage, 5);
  assert.throws(() => a.setLeverage(50));
  a.alert('add', { symbol: 'AAPL', price: 105 });
  assert.equal(a.updatePrices({ AAPL: 106 }).length, 1);
  assert.equal(a.updatePrices({ AAPL: 107 }).length, 0);
});

test('dragging a pending limit moves it locally, rejects stale or invalid prices, and fills when moved across the quote', () => {
  const account = new PaperAccount();
  account.updatePrices({ MSFT: 100 });
  account.limit('MSFT', 'Buy', 950, 95);
  const id = account.snapshot().orders[0].orderId;
  assert.equal(account.amendLimit(id, 97, 95), 'pending');
  assert.equal(account.snapshot().orders[0].price, 97);
  assert.throws(() => account.amendLimit(id, 96, 95), /změnil/);
  assert.throws(() => account.amendLimit(id, -1, 97), /kladnou/);
  assert.throws(() => account.amendLimit('missing', 96), /není aktivní/);
  assert.equal(account.snapshot().orders[0].price, 97);
  assert.equal(account.amendLimit(id, 101, 97), 'filled');
  assert.equal(account.snapshot().orders.length, 0);
  assert.equal(account.snapshot().positions[0].entry, 100, 'a crossed limit fills at the public quote, never a better invented price');
});
