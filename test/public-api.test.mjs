import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handlePublicApi } from '../worker/public-api.mjs';

test('public API rejects trading, authentication, arbitrary proxies and every write without contacting upstream', async () => {
  let calls = 0;
  const upstream = async () => { calls++; throw new Error('must not fetch'); };
  for (const [path, method] of [['order', 'POST'], ['tickers', 'POST'], ['session', 'GET'], ['news?url=https://evil.test', 'GET'], ['v5/order/create', 'GET'], ['kline?symbol=UNKNOWN&interval=1', 'GET']]) {
    const r = await handlePublicApi(new Request(`https://demo.test/api/${path}`, { method }), upstream);
    assert.ok(r.status >= 400, `${method} ${path}`);
  }
  assert.equal(calls, 0);
});

test('equity quotes and candles are explicitly simulated and never contact an exchange', async () => {
  let calls = 0;
  const upstream = async () => { calls++; throw new Error('No external market source'); };
  const r = await handlePublicApi(new Request('https://demo.test/api/tickers'), upstream);
  assert.equal(r.status, 200);
  const data = await r.json();
  assert.equal(data.mode, 'simulated-equities');
  assert.deepEqual(Object.keys(data.prices), ['AAPL','MSFT','NVDA','AMZN','GOOGL','META','TSLA','IBM']);
  const bars = await handlePublicApi(new Request('https://demo.test/api/kline?symbol=AAPL&interval=1'), upstream);
  assert.equal((await bars.json()).length, 240);
  const crypto = await handlePublicApi(new Request('https://demo.test/api/kline?symbol=BTCUSDT&interval=1'), upstream);
  assert.equal(crypto.status, 404);
  assert.equal(calls, 0);
});

test('RSS request uses a fixed URL and strips incoming credentials', async () => {
  let options;
  const r = await handlePublicApi(new Request('https://demo.test/api/news', {headers:{Authorization:'secret-marker',Cookie:'visitor=1'}}), async (url, opts) => {
    assert.equal(url, 'https://www.federalreserve.gov/feeds/press_all.xml'); options = opts;
    return new Response('<rss><channel/></rss>');
  });
  assert.equal(r.status, 200);
  assert.equal(options.credentials, 'omit');
  assert.equal(options.method, 'GET');
  assert.equal(options.redirect, 'manual');
  assert.deepEqual(Object.keys(options.headers), ['Accept']);
});

test('upstream failures return a generic error, never private content', async () => {
  const r = await handlePublicApi(new Request('https://demo.test/api/news'), async () => { throw new Error('private-error-marker'); });
  assert.equal(r.status, 503);
  assert.ok(!(await r.text()).includes('private-error-marker'));
  const bad = await handlePublicApi(new Request('https://demo.test/api/news'), async () => new Response('<!DOCTYPE rss><rss/>'));
  assert.equal(bad.status, 503);
});
