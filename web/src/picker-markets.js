export const isPickerMarket = (market) => market?.symbolType === 'equity' || market?.symbolType === 'index';
export function searchPickerMarkets(markets, query) {
  const q = query.trim().toUpperCase();
  return markets.filter(isPickerMarket).filter((m) => !q || m.symbol.includes(q) || m.name.toUpperCase().includes(q)).sort((a,b) => Number(b.symbol === q) - Number(a.symbol === q));
}
