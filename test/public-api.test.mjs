import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handlePublicApi } from '../worker/public-api.mjs';

test('public API rejects trading, authentication, arbitrary proxies and every write without contacting upstream', async () => {
  let calls = 0;
  const upstream = async () => { calls++; throw new Error('must not fetch'); };
  for (const [path, method] of [['order', 'POST'], ['tickers', 'POST'], ['session', 'GET'], ['news?url=https://evil.test', 'GET'], ['v5/order/create', 'GET'], ['kline?symbol=UNKNOWN&interval=1', 'GET'], ['tickers?type=clearinghouseState&user=0x123', 'GET'], ['kline?symbol=AAPL&interval=15&url=https://evil.test', 'GET']]) {
    const r = await handlePublicApi(new Request(`https://demo.test/api/${path}`, { method }), upstream);
    assert.ok(r.status >= 400, `${method} ${path}`);
  }
  assert.equal(calls, 0);
});

test('real quotes and OHLC come only from the fixed Hyperliquid public info requests, with no forwarded credentials', async () => {
  let calls = 0;
  const upstream = async (url, options) => {
    calls++;
    assert.equal(url, 'https://api.hyperliquid.xyz/info');
    assert.equal(options.method, 'POST');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'manual');
    assert.deepEqual(Object.keys(options.headers).sort(), ['Accept','Content-Type']);
    const body = JSON.parse(options.body);
    if (body.type === 'metaAndAssetCtxs') {
      assert.deepEqual(body, {type:'metaAndAssetCtxs',dex:'xyz'});
      const symbols = ['AAPL','MSFT','NVDA','AMZN','GOOGL','META','TSLA','IBM','SP500','UNLISTED'];
      return Response.json([{universe:symbols.map(s=>({name:'xyz:'+s}))}, symbols.map((_,i)=>({markPx:String(123.45+i),prevDayPx:'100',dayNtlVlm:i === 2 ? 'bad' : String(1_000_000*(i+1)),funding:['0.00005','-0.0001','',null,'Infinity',0][i] ?? (i === 9 ? '0.5' : null)}))]);
    }
    assert.equal(body.type, 'candleSnapshot');
    assert.equal(body.req.coin, 'xyz:MSFT');
    assert.equal(body.req.interval, '15m');
    assert.ok(body.req.endTime > body.req.startTime);
    assert.ok(body.req.endTime - body.req.startTime <= 2000*15*60_000, 'initial window is bounded to 2,000 bars');
    return Response.json([{t:1796580000000,o:'450',h:'455',l:'448',c:'452',v:'120'},{t:1796580900000,o:'452',h:'453',l:'449',c:'450',v:'80'}]);
  };
  const r = await handlePublicApi(new Request('https://demo.test/api/tickers', {headers:{Authorization:'secret-marker',Cookie:'visitor=1'}}), upstream);
  assert.equal(r.status, 200);
  const data = await r.json();
  assert.equal(data.mode, 'live-equity-perps');
  assert.deepEqual(Object.keys(data.prices), ['AAPL','MSFT','NVDA','AMZN','GOOGL','META','TSLA','IBM','SP500']);
  assert.equal(data.volume.AAPL, 1_000_000);
  assert.equal(data.volume.NVDA, undefined, 'invalid volume is dropped, never invented');
  assert.equal(data.volume.SP500, 9_000_000);
  assert.equal(data.prices.AAPL[0], 123.45);
  assert.ok(Math.abs(data.prices.AAPL[1]-23.45)<1e-8);
  assert.deepEqual(data.funding, { AAPL: 0.00005, MSFT: -0.0001, META: 0 });
  const again = await handlePublicApi(new Request('https://demo.test/api/tickers'), upstream);
  assert.equal((await again.json()).at, data.at);
  assert.equal(calls, 1, 'nearby visitors share a short quote cache without renewing quote time');
  const bars = await handlePublicApi(new Request('https://demo.test/api/kline?symbol=MSFT&interval=15'), upstream);
  assert.deepEqual(await bars.json(), [{time:1796580000,open:450,high:455,low:448,close:452,volume:120},{time:1796580900,open:452,high:453,low:449,close:450,volume:80}]);
  const crypto = await handlePublicApi(new Request('https://demo.test/api/kline?symbol=BTCUSDT&interval=1'), upstream);
  assert.equal(crypto.status, 404);
  assert.equal(calls, 2);
});

test('older candle pages and the short poll tail use only bounded, validated parameters', async () => {
  const bodies = [];
  const upstream = async (_url, options) => {
    const body = JSON.parse(options.body); bodies.push(body);
    return Response.json([{t:1796580000000,o:'450',h:'455',l:'448',c:'452',v:'120'},{t:1796580900000,o:'452',h:'453',l:'449',c:'450',v:'80'}]);
  };
  const older = await handlePublicApi(new Request('https://demo.test/api/kline?symbol=SP500&interval=15&end=1796580900'), upstream);
  assert.equal(older.status, 200);
  assert.deepEqual((await older.json()).map(b=>b.time), [1796580000], 'an older page never returns the bar at or after end');
  assert.equal(bodies[0].req.coin, 'xyz:SP500');
  assert.ok(bodies[0].req.endTime < 1796580900000);
  assert.ok(bodies[0].req.endTime - bodies[0].req.startTime < 1000*15*60_000 + 1);
  const tail = await handlePublicApi(new Request('https://demo.test/api/kline?symbol=AAPL&interval=1&recent=1'), upstream);
  assert.equal(tail.status, 200);
  assert.ok(bodies[1].req.endTime - bodies[1].req.startTime <= 3*60_000);
  const watch = await handlePublicApi(new Request('https://demo.test/api/kline?symbol=AAPL&interval=1&recent=watch'), upstream);
  assert.equal(watch.status, 200);
  assert.ok(bodies[2].req.endTime - bodies[2].req.startTime <= 240*60_000, 'watchlist monitor reads about two hours, not the full history');
  for (const q of ['end=abc','end=1','end=1796580900&recent=1','recent=0','recent=2','recent=watch&recent=1','recent=1&recent=1','end=1796580900&end=1796580000','limit=5000']) {
    const r = await handlePublicApi(new Request(`https://demo.test/api/kline?symbol=AAPL&interval=15&${q}`), upstream);
    assert.equal(r.status, 404, q);
  }
  const first = await handlePublicApi(new Request('https://demo.test/api/kline?symbol=AAPL&interval=1&recent=first'), upstream);
  assert.equal(first.status, 200);
  assert.equal(bodies.length, 4);
  assert.ok(bodies[3].req.endTime - bodies[3].req.startTime <= 1000*60_000);
});

test('a failed candle refresh keeps the last real history briefly, while quotes still fail closed', async () => {
  let fail = false, calls = 0;
  const upstream = async (_url, options) => {
    calls++;
    if (fail) return new Response('rate limited', { status: 429 });
    const body = JSON.parse(options.body);
    if (body.type === 'metaAndAssetCtxs') return Response.json([{universe:[{name:'xyz:AAPL'}]},[{markPx:'1',prevDayPx:'1'}]]);
    return Response.json([{t:1796580000000,o:'450',h:'455',l:'448',c:'452',v:'120'}]);
  };
  const realNow = Date.now;
  try {
    let now = realNow();
    Date.now = () => now;
    const first = await handlePublicApi(new Request('https://demo.test/api/kline?symbol=NVDA&interval=15'), upstream);
    assert.equal(first.status, 200);
    fail = true; now += 20_000;
    const stale = await handlePublicApi(new Request('https://demo.test/api/kline?symbol=NVDA&interval=15'), upstream);
    assert.equal(stale.status, 200);
    assert.deepEqual((await stale.json()).map(b => b.close), [452]);
    assert.equal(calls, 2, 'the provider was asked again; only its failure fell back to the earlier real response');
    now += 400_000;
    const expired = await handlePublicApi(new Request('https://demo.test/api/kline?symbol=NVDA&interval=15'), upstream);
    assert.equal(expired.status, 503, 'old history is not served indefinitely');
    const quotes = await handlePublicApi(new Request('https://demo.test/api/tickers'), upstream);
    assert.equal(quotes.status, 503);
  } finally { Date.now = realNow; }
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
  const quotes = await handlePublicApi(new Request('https://demo.test/api/tickers'), async () => Response.json([{universe:[]},[]]));
  assert.equal(quotes.status,503, 'missing real prices must not produce generated fallback');
  const candles = await handlePublicApi(new Request('https://demo.test/api/kline?symbol=MSFT&interval=15'), async () => Response.json([{t:1796580000000,o:'450',h:'440',l:'460',c:'452',v:'120'}]));
  assert.equal(candles.status,503,'invalid upstream OHLC must not become a chart');
});
