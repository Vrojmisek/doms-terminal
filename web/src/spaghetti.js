import { tr, onLanguage } from './i18n.js';
// Pure relative-strength (Spaghetti) calculations: basket selection, dynamic visible-range
// rebasing, S&P 500 spread mode, and non-overlapping right-edge label placement.
// Public demo: the live terminal's BTC benchmark is the trade[XYZ] S&P 500 index perpetual.

export const MAX_SPAGHETTI_COINS = 10;

export const SPAGHETTI_INTERVALS = [
  ['1', '1m'],
  ['5', '5m'],
  ['15', '15m'],
  ['60', '1h'],
  ['240', '4h'],
  ['D', '1D'],
];

export let SPAGHETTI_BASKETS;
onLanguage(() => {
  SPAGHETTI_BASKETS = [
    ['watchlist', 'Watchlist'],
    ['positions', tr("Pozice")],
    ['majors', 'Mag 7'],
    ['gainers', 'Gainers'],
    ['losers', 'Losers'],
    ['volume', tr("Objem")],
    ['custom', tr("Vlastní")],
  ];
});

export const MAJORS_SYMBOLS = ['AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'TSLA'];

export const BENCHMARK_SYMBOL = 'SP500';
export const BENCHMARK_LABEL = 'S&P 500';

export const BENCHMARK_COLOR = '#9aa1ac';

// High-contrast palette for up to 10 curves on dark graphite/charcoal/slate surfaces.
export const SPAGHETTI_PALETTE = [
  '#2fbf83', // emerald
  '#4ea8de', // sky blue
  '#e8a33d', // amber
  '#c084fc', // violet
  '#f0545c', // coral red
  '#2dd4bf', // teal
  '#fb923c', // orange
  '#f472b6', // pink
  '#a3e635', // lime
  '#60a5fa', // cornflower
];

const MIN_DYNAMIC_TURNOVER_USD = 1_000_000;

function isTradablePerp(market) {
  return Boolean(market?.symbol) && (market.symbolType === 'equity' || market.symbolType === 'index');
}

/** Deterministic color assignment: the S&P 500 keeps a calm neutral slate; others cycle the palette. */
export function colorForSymbol(symbol, index = 0) {
  if (symbol === BENCHMARK_SYMBOL) return BENCHMARK_COLOR;
  return SPAGHETTI_PALETTE[Math.abs(index) % SPAGHETTI_PALETTE.length];
}

/**
 * Resolves the ordered list of demo market symbols to plot for a basket.
 * Always filters to valid markets when `markets` is provided and caps at `MAX_SPAGHETTI_COINS`.
 */
export function resolveBasketSymbols(
  basket,
  {
    watchlist = [],
    positions = [],
    markets = [],
    prices = {},
    custom = [],
    includeBtc = true,
    max = MAX_SPAGHETTI_COINS,
  } = {},
) {
  const validList = markets.filter(isTradablePerp);
  const validSet = validList.length ? new Set(validList.map((m) => m.symbol)) : null;
  const allow = (sym) => typeof sym === 'string' && sym.length > 0 && (!validSet || validSet.has(sym));

  let raw = [];
  if (basket === 'watchlist') {
    raw = [...watchlist];
  } else if (basket === 'positions') {
    raw = positions.filter((p) => Number(p?.size) > 0).map((p) => p.symbol);
  } else if (basket === 'majors') {
    raw = [...MAJORS_SYMBOLS];
  } else if (basket === 'gainers' || basket === 'losers') {
    const liquid = validList.filter((m) => m.symbol !== BENCHMARK_SYMBOL).filter((m) => Number(m.turnover24h || 0) >= MIN_DYNAMIC_TURNOVER_USD);
    const pool = liquid.length >= 4 ? liquid : validList.filter((m) => m.symbol !== BENCHMARK_SYMBOL);
    const changeOf = (m) => {
      const live = prices?.[m.symbol];
      if (Array.isArray(live) && Number.isFinite(live[1])) return live[1];
      return Number(m.change24h ?? 0);
    };
    const sorted = [...pool].sort((a, b) =>
      basket === 'gainers' ? changeOf(b) - changeOf(a) : changeOf(a) - changeOf(b),
    );
    raw = sorted.slice(0, Math.min(4, max)).map((m) => m.symbol);
  } else if (basket === 'volume') {
    const sorted = validList.filter((m) => m.symbol !== BENCHMARK_SYMBOL).sort((a, b) => Number(b.turnover24h || 0) - Number(a.turnover24h || 0));
    raw = sorted.slice(0, Math.min(5, max)).map((m) => m.symbol);
  } else {
    raw = [...custom];
  }

  const out = [];
  const seen = new Set();
  for (const sym of raw) {
    if (!allow(sym) || seen.has(sym)) continue;
    seen.add(sym);
    out.push(sym);
    if (out.length >= max) break;
  }

  if (includeBtc && out.length > 0 && out.length < max && !seen.has(BENCHMARK_SYMBOL) && allow(BENCHMARK_SYMBOL)) {
    out.push(BENCHMARK_SYMBOL);
  }
  return out;
}

/** Binary-search first bar with `bar.time >= targetTime`; falls back to last bar before target if none. */
export function findBaseClose(bars, fromTime) {
  if (!Array.isArray(bars) || !bars.length) return null;
  if (fromTime == null || !Number.isFinite(fromTime)) {
    const c = Number(bars[0]?.close);
    return Number.isFinite(c) && c > 0 ? { close: c, time: bars[0].time } : null;
  }
  let lo = 0;
  let hi = bars.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (bars[mid].time >= fromTime) {
      ans = mid;
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }
  const idx = ans !== -1 ? ans : bars.length - 1;
  const c = Number(bars[idx]?.close);
  return Number.isFinite(c) && c > 0 ? { close: c, time: bars[idx].time } : null;
}

/**
 * Rebases all symbol bar arrays to 0.0% at `fromTime` (the leftmost visible bar).
 * In `vsBtc` mode, subtracts the S&P 500's rebased percentage at each bar timestamp (carry-forward
 * lookup for missing timestamps), flattening the index to 0.0% so relative outperformance stands out.
 */
export function rebaseSeries(barsBySymbol, symbols, { fromTime = null, vsBtc = false, btcBars = null } = {}) {
  const btcSource = btcBars || barsBySymbol?.[BENCHMARK_SYMBOL] || null;
  let btcPctByTime = null;
  let btcSortedTimes = null;

  if (vsBtc && Array.isArray(btcSource) && btcSource.length) {
    const btcBase = findBaseClose(btcSource, fromTime);
    if (btcBase) {
      btcPctByTime = new Map();
      btcSortedTimes = [];
      for (const b of btcSource) {
        const c = Number(b.close);
        if (!Number.isFinite(c) || c <= 0) continue;
        const pct = ((c / btcBase.close) - 1) * 100;
        btcPctByTime.set(b.time, pct);
        btcSortedTimes.push(b.time);
      }
    }
  }

  const lookupBtcPct = (t) => {
    if (!btcPctByTime) return 0;
    const direct = btcPctByTime.get(t);
    if (direct !== undefined) return direct;
    if (!btcSortedTimes?.length) return 0;
    let lo = 0;
    let hi = btcSortedTimes.length - 1;
    let idx = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (btcSortedTimes[mid] <= t) {
        idx = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return idx >= 0 ? btcPctByTime.get(btcSortedTimes[idx]) : btcPctByTime.get(btcSortedTimes[0]);
  };

  const series = {};
  const lastValues = {};
  const baseCloseBySymbol = {};
  let resolvedBaseTime = fromTime;

  if (Array.isArray(btcSource) && btcSource.length) {
    const btcBase = findBaseClose(btcSource, fromTime);
    if (btcBase) baseCloseBySymbol[BENCHMARK_SYMBOL] = btcBase.close;
  }

  for (const sym of symbols) {
    const bars = barsBySymbol?.[sym];
    if (!Array.isArray(bars) || !bars.length) {
      series[sym] = [];
      continue;
    }
    const base = findBaseClose(bars, fromTime);
    if (!base) {
      series[sym] = [];
      continue;
    }
    baseCloseBySymbol[sym] = base.close;
    if (resolvedBaseTime == null) resolvedBaseTime = base.time;

    const pts = [];
    for (const b of bars) {
      const c = Number(b.close);
      if (!Number.isFinite(c) || c <= 0) continue;
      let val = ((c / base.close) - 1) * 100;
      if (vsBtc && btcPctByTime) {
        val = sym === BENCHMARK_SYMBOL ? 0 : val - lookupBtcPct(b.time);
      }
      pts.push({ time: b.time, value: Math.round(val * 1000) / 1000 });
    }
    series[sym] = pts;
    if (pts.length) lastValues[sym] = pts[pts.length - 1].value;
  }

  return { series, lastValues, baseCloseBySymbol, baseTime: resolvedBaseTime };
}

/**
 * Computes non-overlapping vertical positions for right-edge pill labels inside `[topPad, height - bottomPad]`.
 */
export function layoutEndLabels(items, { minGap = 22, topPad = 12, bottomPad = 28, height = 300 } = {}) {
  if (!Array.isArray(items) || !items.length) return [];
  const maxY = Math.max(topPad, height - bottomPad);
  const placed = items
    .filter((it) => Number.isFinite(it.y))
    .map((it) => ({ ...it, y: Math.max(topPad, Math.min(maxY, it.y)) }))
    .sort((a, b) => a.y - b.y);

  if (!placed.length) return [];

  // Push overlapping labels downward.
  for (let i = 1; i < placed.length; i++) {
    if (placed[i].y - placed[i - 1].y < minGap) {
      placed[i].y = placed[i - 1].y + minGap;
    }
  }
  // If pushed past bottom edge, pull back up while preserving spacing.
  if (placed[placed.length - 1].y > maxY) {
    placed[placed.length - 1].y = maxY;
    for (let i = placed.length - 2; i >= 0; i--) {
      if (placed[i + 1].y - placed[i].y < minGap) {
        placed[i].y = Math.max(topPad, placed[i + 1].y - minGap);
      }
    }
  }
  return placed;
}

export function fmtRelPct(v) {
  if (!Number.isFinite(v)) return '–';
  const sign = v > 0 ? '+' : v < 0 ? '−' : '';
  const abs = Math.abs(v);
  const digits = abs >= 100 ? 0 : abs >= 10 ? 1 : 2;
  return `${sign}${abs.toFixed(digits)}%`;
}
