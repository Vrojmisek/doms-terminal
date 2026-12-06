import quotes from './sample-quotes.json' with { type: 'json' };

export const MARKETS = [
  ['BTC', 95000, '0.1', '0.001'], ['ETH', 3200, '0.01', '0.01'], ['SOL', 180, '0.01', '0.1'],
  ['XRP', 2.4, '0.0001', '1'], ['DOGE', 0.3, '0.00001', '1'], ['AVAX', 35, '0.001', '0.1'],
  ['LINK', 20, '0.001', '0.1'], ['SUI', 3.5, '0.0001', '1'],
].map(([base, sample, tickSize]) => ({ symbol: base + 'USDT', base, quote: 'USDT', sample: quotes[base + 'USDT'] || sample, tickSize, qtyStep: '0.00000001', minQty: '0.00000001', minNotional: 1, symbolType: 'crypto' }));

export const INTERVAL_SECONDS = { 1: 60, 5: 300, 15: 900, 60: 3600, 240: 14400, D: 86400 };

// Small deterministic continuation of a captured public quote, only in labelled sample mode.
export function samplePrice(symbol, at = Date.now()) {
  const index = MARKETS.findIndex((m) => m.symbol === symbol);
  if (index < 0) throw new Error('Neznámý ukázkový pár.');
  let seed = (Math.floor(at / 5000) ^ ((index + 1) * 2654435761)) >>> 0;
  seed = Math.imul(seed ^ (seed >>> 16), 0x45d9f3b);
  seed = Math.imul(seed ^ (seed >>> 16), 0x45d9f3b);
  const noise = ((seed ^ (seed >>> 16)) >>> 0) / 4294967295 - 0.5;
  return MARKETS[index].sample * (1 + noise * 0.0003);
}

export async function sampleBars(symbol, interval, at = Date.now()) {
  const { default: snapshot } = await import('./history.json', { with: { type: 'json' } });
  const step = INTERVAL_SECONDS[interval];
  if (!step) throw new Error('Nepodporovaný interval.');
  const end = Math.floor(at / 1000 / step) * step;
  const recorded = snapshot.bars[`${symbol}:${interval}`];
  if (!recorded?.length) throw new Error('Ukázková historie není dostupná.');
  // Keep the real OHLC shapes. Rebase sample timestamps to the current viewport.
  return recorded.map((bar, i) => ({ ...bar, time: end - (recorded.length - 1 - i) * step }));
}

const SCENARIOS = [
  ['$BTC', 'Ukázkový scénář: $BTC reaguje na fiktivní oznámení o adopci.', 'Vyber BTC, otevři Long nebo Short a sleduj virtuální PnL. Toto není skutečná zpráva.'],
  ['$ETH', 'Ukázkový scénář: komunita $ETH očekává fiktivní aktualizaci sítě.', 'Vyzkoušej obchod za 250 USDT. Pravým tlačítkem v grafu můžeš nastavit virtuální stop loss.'],
  ['$SOL', 'Ukázkový scénář: $SOL se objevuje ve fiktivní burzovní zprávě.', 'Po otevření pozice zkus zavřít 50 % a podívat se na historii obchodů.'],
  ['$DOGE', 'Ukázkový scénář: $DOGE a fiktivní zvýšení tržní aktivity.', 'Částky, poplatky i výsledky v tomto demu jsou simulované. Žádný příkaz neopustí prohlížeč.'],
];

export function scenario(index, prices) {
  const [tag, title, body] = SCENARIOS[index % SCENARIOS.length];
  const symbol = tag.slice(1) + 'USDT';
  const time = Date.now() - index * 60_000;
  return { id: 'scenario-' + crypto.randomUUID(), time, receivedAt: time, title, body,
    source: 'UKÁZKA · FIKTIVNÍ', symbols: [symbol], highlights: [[tag, symbol]],
    prices: { [symbol]: prices[symbol]?.[0] } };
}

export function parseNews(xml, prices) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('Nepodporovaný RSS formát.');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('Neplatný RSS formát.');
  return [...doc.querySelectorAll('item')].slice(0, 20).flatMap((node) => {
    const title = node.querySelector('title')?.textContent?.trim().slice(0, 500);
    const link = node.querySelector('link')?.textContent?.trim();
    const time = Date.parse(node.querySelector('pubDate')?.textContent);
    let url;
    try { url = new URL(link); } catch { return []; }
    if (!title || !Number.isFinite(time) || url.protocol !== 'https:' || url.hostname !== 'www.federalreserve.gov' || url.username || url.password) return [];
    return [{ id: 'fed-' + link, title, link, time, receivedAt: time,
      body: 'Makrozpráva Federal Reserve Board. BTC a ETH jsou ukázkové páry pro reakci na makro, nikoli zmínky ze zdroje.',
      source: 'Federal Reserve Board · RSS', symbols: ['BTCUSDT', 'ETHUSDT'], highlights: [],
      prices: { BTCUSDT: prices.BTCUSDT?.[0], ETHUSDT: prices.ETHUSDT?.[0] } }];
  });
}
