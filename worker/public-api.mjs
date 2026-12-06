// An exhaustive read-only allowlist, independent of the private terminal backend.
export const SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'XRPUSDT', 'DOGEUSDT', 'AVAXUSDT', 'LINKUSDT', 'SUIUSDT'];
const INTERVALS = new Set(['1', '5', '15', '60', '240', 'D']);
const HEADERS = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'", 'X-Frame-Options': 'DENY' };
const json = (body, status = 200, ttl = 0) => new Response(JSON.stringify(body), { status,
  headers: { ...HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': ttl ? `public, max-age=${ttl}` : 'no-store' } });

async function boundedBody(response) {
  if (!response.ok) throw new Error('upstream unavailable');
  if (Number(response.headers.get('content-length')) > 4_000_000) throw new Error('too large');
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 4_000_000) { await reader.cancel(); throw new Error('too large'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(bytes);
}

export async function handlePublicApi(request, upstream = globalThis.fetch) {
  if (request.method !== 'GET') return json({ error: 'Read-only demo' }, 405);
  if (request.headers.get('sec-fetch-site') === 'cross-site') return json({ error: 'Forbidden' }, 403);
  const url = new URL(request.url);
  const path = url.pathname;
  let target, ttl = 5;
  if (path === '/api/news' && !url.search) {
    target = 'https://www.federalreserve.gov/feeds/press_all.xml';
    ttl = 300;
  } else if (path === '/api/tickers' && !url.search) {
    target = 'https://api.bybit.com/v5/market/tickers?category=linear';
  } else if (path === '/api/kline' && [...url.searchParams.keys()].length === 2 && SYMBOLS.includes(url.searchParams.get('symbol')) && INTERVALS.has(url.searchParams.get('interval'))) {
    target = `https://api.bybit.com/v5/market/kline?category=linear&symbol=${url.searchParams.get('symbol')}&interval=${url.searchParams.get('interval')}&limit=240`;
    ttl = 15;
  } else return json({ error: 'Unknown demo resource' }, 404);
  try {
    // Never forward incoming cookies, headers, request bodies or environment variables.
    const r = await upstream(target, { method: 'GET', credentials: 'omit', redirect: 'manual',
      headers: { Accept: path === '/api/news' ? 'application/rss+xml, application/xml' : 'application/json' },
      signal: AbortSignal.timeout(7000), cf: { cacheEverything: true, cacheTtl: ttl } });
    const body = await boundedBody(r);
    if (path === '/api/news') {
      if (!body.includes('<rss') || /<!DOCTYPE|<!ENTITY/i.test(body)) throw new Error('invalid feed');
      return new Response(body, { headers: { ...HEADERS, 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300' } });
    }
    const data = JSON.parse(body);
    if (data.retCode !== 0 || !Array.isArray(data.result?.list)) throw new Error('invalid data');
    if (path === '/api/tickers') {
      const prices = Object.fromEntries(data.result.list.filter((t) => SYMBOLS.includes(t.symbol) && Number(t.lastPrice) > 0)
        .map((t) => [t.symbol, [Number(t.lastPrice), Number(t.price24hPcnt) * 100]]));
      if (Object.keys(prices).length !== SYMBOLS.length) throw new Error('incomplete prices');
      return json({ prices, at: Number(data.time) }, 200, ttl);
    }
    const bars = data.result.list.map((r) => ({ time: Number(r[0]) / 1000, open: Number(r[1]), high: Number(r[2]), low: Number(r[3]), close: Number(r[4]), volume: Number(r[6]) })).sort((a, b) => a.time - b.time);
    if (!bars.length || bars.some((b) => ![b.time, b.open, b.high, b.low, b.close, b.volume].every(Number.isFinite))) throw new Error('invalid candles');
    return json(bars, 200, ttl);
  } catch { return json({ error: 'Veřejný zdroj je dočasně nedostupný. Použij simulované ceny nebo zkus načtení znovu.' }, 503); }
}
