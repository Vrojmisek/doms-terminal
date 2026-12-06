import { writeFile } from 'node:fs/promises';
import { SYMBOLS } from '../worker/public-api.mjs';

const intervals = ['1', '5', '15', '60', '240', 'D'];
const history = { capturedAt: new Date().toISOString(), source: 'Public Bybit market candles', bars: {} };
// Small, bounded collection from unauthenticated market data. Never touches an account.
for (const interval of intervals) {
  const results = await Promise.all(SYMBOLS.map(async (symbol) => {
    const r = await fetch(`https://api.bybit.com/v5/market/kline?category=linear&symbol=${symbol}&interval=${interval}&limit=240`, { signal: AbortSignal.timeout(10000) });
    const data = await r.json();
    if (!r.ok || data.retCode !== 0 || !data.result?.list?.length) throw new Error('Public market snapshot failed: ' + symbol);
    const bars = data.result.list.map((r) => ({ time: Number(r[0]) / 1000, open: Number(r[1]), high: Number(r[2]), low: Number(r[3]), close: Number(r[4]), volume: Number(r[6]) })).sort((a, b) => a.time - b.time);
    return [`${symbol}:${interval}`, bars];
  }));
  Object.assign(history.bars, Object.fromEntries(results));
}
await writeFile(new URL('../web/src/demo/history.json', import.meta.url), JSON.stringify(history));
await writeFile(new URL('../web/src/demo/sample-quotes.json', import.meta.url), JSON.stringify(Object.fromEntries(SYMBOLS.map((symbol) => [symbol, history.bars[symbol + ':1'].at(-1).close]))));
console.log(`Captured ${Object.keys(history.bars).length} public candlestick series; no private data.`);
