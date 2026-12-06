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

test('data access constructs a fixed GET and never forwards visitor credentials', async () => {
  const calls = [];
  const { SYMBOLS } = await import('../worker/public-api.mjs');
  const r = await handlePublicApi(new Request('https://demo.test/api/tickers', { headers: { Cookie: 'private=visitor', Authorization: 'secret-marker' } }), async (url, options) => {
    calls.push({ url, options });
    return Response.json({ retCode: 0, time: Date.now(), result: { list: [...SYMBOLS.map((symbol) => ({ symbol, lastPrice: '100', price24hPcnt: '.1' })), { symbol: 'OTHERUSDT', lastPrice: '5' }] } });
  });
  assert.equal(r.status, 200);
  assert.equal(calls[0].url, 'https://api.bybit.com/v5/market/tickers?category=linear');
  assert.equal(calls[0].options.method, 'GET');
  assert.equal(calls[0].options.credentials, 'omit');
  assert.equal(calls[0].options.redirect, 'manual');
  assert.deepEqual(Object.keys(calls[0].options.headers), ['Accept']);
  assert.equal(Object.keys((await r.json()).prices).length, 8);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
});

test('upstream failures return a generic error, never private content', async () => {
  const r = await handlePublicApi(new Request('https://demo.test/api/news'), async () => { throw new Error('private-error-marker'); });
  assert.equal(r.status, 503);
  assert.ok(!(await r.text()).includes('private-error-marker'));
  const bad = await handlePublicApi(new Request('https://demo.test/api/news'), async () => new Response('<!DOCTYPE rss><rss/>'));
  assert.equal(bad.status, 503);
});
