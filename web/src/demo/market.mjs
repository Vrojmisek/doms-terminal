// Fictional equity prices for a public software demo, never exchange quotations.
export const MARKETS = [
  ['AAPL', 'Apple', 225], ['MSFT', 'Microsoft', 420], ['NVDA', 'NVIDIA', 140],
  ['AMZN', 'Amazon', 210], ['GOOGL', 'Alphabet', 190], ['META', 'Meta', 610],
  ['TSLA', 'Tesla', 260], ['IBM', 'IBM', 245],
].map(([symbol, name, sample]) => ({ symbol, base: symbol, name, quote: 'USD', sample, tickSize: '0.01', qtyStep: '0.00000001', minQty: '0.00000001', minNotional: 1, symbolType: 'equity' }));
export const INTERVAL_SECONDS = { 1: 60, 5: 300, 15: 900, 60: 3600, 240: 14400, D: 86400 };
function noise(bucket, seed) {
  let x = (bucket ^ seed) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967295 - 0.5;
}
function smooth(t, scale, seed) {
  const bucket = Math.floor(t / scale), f = t / scale - bucket;
  const blend = f * f * (3 - 2 * f);
  return noise(bucket, seed) * (1 - blend) + noise(bucket + 1, seed) * blend;
}
export function samplePrice(symbol, at = Date.now()) {
  const i = MARKETS.findIndex((m) => m.symbol === symbol);
  if (i < 0) throw new Error('Neznámá akcie.');
  const t = at / 1000, seed = (i + 1) * 73471;
  return MARKETS[i].sample * (1 + smooth(t, 5400, seed) * .025 + smooth(t, 900, seed + 3) * .012 + smooth(t, 90, seed + 7) * .003);
}
export async function sampleBars(symbol, interval, at = Date.now()) {
  const step = INTERVAL_SECONDS[interval];
  if (!step || !MARKETS.some((m) => m.symbol === symbol)) throw new Error('Nepodporovaná akcie nebo interval.');
  const end = Math.floor(at / 1000 / step) * step;
  return Array.from({ length: 240 }, (_, i) => {
    const time = end - (239 - i) * step, stop = Math.min(at, (time + step) * 1000);
    const open = samplePrice(symbol, time * 1000), close = samplePrice(symbol, stop);
    const probes = [open, close, ...[.2, .4, .6, .8].map((f) => samplePrice(symbol, time * 1000 + (stop - time * 1000) * f))];
    const wick = .0002 + Math.abs(noise(time, symbol.charCodeAt(0))) * .0012;
    return { time, open, close, high: Math.max(...probes) * (1 + wick), low: Math.min(...probes) * (1 - wick), volume: 10000 + Math.abs(noise(time, 91)) * 120000 };
  });
}
const SCENARIOS = [
  ['AAPL', 'Apple: ukázkový scénář před výsledkovou sezónou', 'Fiktivní příklad firemní zprávy. Vyzkoušej nákup AAPL a sleduj virtuální pozici.'],
  ['MSFT', 'Microsoft: ukázková zpráva o cloudových službách', 'Fiktivní příklad pro práci s MSFT, cenovým grafem a stop lossem.'],
  ['NVDA', 'NVIDIA: ukázkový scénář z technologického sektoru', 'Fiktivní příklad firemní zprávy pro NVDA. Část pozice můžeš uzavřít a zkontrolovat historii.'],
  ['AMZN', 'Amazon: ukázka oznámení z maloobchodního sektoru', 'Fiktivní scénář pro AMZN. Ceny i obchodní výsledky v demu jsou simulované.'],
];
export function scenario(index, prices) {
  const [symbol, title, body] = SCENARIOS[index % SCENARIOS.length];
  const time = Date.now() - index * 60000;
  return { id: 'scenario-' + crypto.randomUUID(), time, receivedAt: time, title, body, source: 'UKÁZKA · FIKTIVNÍ', symbols: [symbol], highlights: [], prices: { [symbol]: prices[symbol]?.[0] } };
}
export function parseNews(xml, prices) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('Nepodporovaný RSS formát.');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('Neplatný RSS formát.');
  return [...doc.querySelectorAll('item')].slice(0, 20).flatMap((node) => {
    const title = node.querySelector('title')?.textContent?.trim().slice(0, 500);
    const link = node.querySelector('link')?.textContent?.trim();
    const time = Date.parse(node.querySelector('pubDate')?.textContent);
    let url; try { url = new URL(link); } catch { return []; }
    if (!title || !Number.isFinite(time) || url.protocol !== 'https:' || url.hostname !== 'www.federalreserve.gov' || url.username || url.password) return [];
    return [{ id: 'fed-' + link, title, link, time, receivedAt: time, body: 'Skutečná makrozpráva Federal Reserve Board. AAPL a MSFT jsou zde ukázkové nástroje, nikoli akcie zmíněné ve zdroji.', source: 'Federal Reserve Board · RSS', symbols: ['AAPL', 'MSFT'], highlights: [], prices: { AAPL: prices.AAPL?.[0], MSFT: prices.MSFT?.[0] } }];
  });
}
