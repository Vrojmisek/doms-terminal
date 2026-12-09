const NEUTRAL = Object.freeze({ direction: null, symbol: null, move: 0, intensity: 0 });

/** Price reaction since THIS headline, never the ticker's 24-hour percentage.
 * One scalar sample per item symbol; ties keep the original symbol order.
 * Quantizing to the visible 0.01% avoids repainting on sub-visible quote changes.
 */
export function newsReaction(item, prices) {
  let winner = null;
  for (const symbol of item.symbols || []) {
    const baseline = item.prices?.[symbol], live = prices[symbol]?.[0];
    if (!Number.isFinite(baseline) || baseline <= 0 || !Number.isFinite(live) || live <= 0) continue;
    const move = (live / baseline - 1) * 100;
    if (!Number.isFinite(move) || winner && Math.abs(move) <= Math.abs(winner.move)) continue;
    winner = { symbol, move };
  }
  if (!winner) return NEUTRAL;
  const move = Math.round(winner.move * 100) / 100;
  // Match the displayed two-decimal percentage: ±0.10% is still neutral.
  if (Math.abs(move) <= 0.1) return NEUTRAL;
  return {
    direction: move > 0 ? 'up' : 'down', symbol: winner.symbol, move,
    intensity: Math.round(Math.min(Math.abs(move) / 3, 1) ** 0.65 * 1000) / 1000,
  };
}
