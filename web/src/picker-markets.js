import legacyNonCryptoSymbols from './picker-noncrypto-snapshot.json' with { type: 'json' };

const legacyNonCrypto = new Set(legacyNonCryptoSymbols);
const exceptions = new Map([
  ['NVDAUSDT', ['NVIDIA']],
  ['ANTUSDT', ['ANTHROPIC']],
  ['ANTHROPICUSDT', ['ANTHROPIC', 'ANT']],
]);

/** Limit discovery, not trading/account state. Exchange metadata takes precedence. */
export function isPickerMarket(market) {
  if (!market?.symbol) return false;
  if (exceptions.has(market.symbol)) return true;
  // Older running servers omit symbolType. The verified snapshot keeps the new
  // picker usable without restarting a server that may manage live positions.
  if (market.symbolType == null) return !legacyNonCrypto.has(market.symbol);
  const type = String(market.symbolType).toLowerCase();
  return type === '' || type === 'innovation';
}

/** Keep ticker ranking while making the two retained companies findable by name. */
export function searchPickerMarkets(markets, query) {
  const q = query.trim().toUpperCase().replace(/USDT$/, '');
  const visible = markets.filter(isPickerMarket);
  if (!q) return visible;
  const exact = [];
  const prefix = [];
  const contains = [];
  for (const market of visible) {
    const alias = market.base.replace(/^1(0+)(?=[A-Z])/, '');
    const names = [market.base, alias, ...(exceptions.get(market.symbol) || [])];
    if (names.some((name) => name === q)) exact.push(market);
    else if (names.some((name) => name.startsWith(q))) prefix.push(market);
    else if (names.some((name) => name.includes(q))) contains.push(market);
  }
  return exact.concat(prefix, contains);
}
