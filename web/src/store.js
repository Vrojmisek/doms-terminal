import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { DEFAULT_WATCH_SOUND } from './demo/watch-sounds.mjs';

/** Data pushed by the local server. Components select only the slice they render. */
export const useData = create(() => ({
  connected: false,
  status: {},
  settings: { mode: 'paper', sizes: [100, 250, 500, 1000], leverage: 1, maxOrderUsd: 20000, canTrade: false, hasKeys: false },
  demo: { market: 'loading', news: 'loading', pricesAt: null },
  markets: [],
  marketsBySymbol: {},
  news: [],
  positions: [],
  positionSync: { state: 'ok', checkedAt: null }, // the local account is always authoritative
  orders: [],
  closedPnl: [],
  wallet: null,
  reviews: {},
  chartOrders: {},
  latestOrder: null, // last virtual order outcome for the status bar
  prices: {},
  funding: {},
  watchlist: { symbols: [], sensitivity: 'normal', hot: {} }, // mirrors the persisted UI list plus this tab's alerts
  mood: null, // { up, down, total, median, minutes, mood } of the demo equities
  metrics: {}, // round trips in ms, measured by the server
  localRtt: null, // browser <-> local server
  pending: {}, // "SYMBOL:Side" | "SYMBOL:close" | "order:<id>" -> request id
  session: null, // Local UI readiness only; no authentication endpoint.
  alerts: [], // price alerts { id, symbol, price, dir }
}));

export const LAYOUTS = { 1: 1, '2h': 2, '2v': 2, 4: 4 };

const DEFAULT_CHARTS = [
  { symbol: 'AAPL', interval: '15' },
  { symbol: 'MSFT', interval: '15' },
  { symbol: 'NVDA', interval: '15' },
  { symbol: 'AMZN', interval: '15' },
];

const safeStorage = createJSONStorage(() => {
  try {
    const k = '__nt_probe';
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    return localStorage;
  } catch {
    const mem = new Map();
    return { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) };
  }
});

/** UI preferences, persisted in the browser. */
export const useUi = create(
  persist(
    (set) => ({
      theme: 'graphite',
      size: 250,
      quickSizes: [100, 250, 500, 1000], // the four Long/Short amounts on every news coin
      newsScale: 1, // news text size multiplier
      tradeScale: 1, // coin rows and Long/Short buttons size multiplier
      showAvatars: true,
      showNewsBody: true,
      settingsOpen: false,
      welcomeOpen: true,
      setWelcomeOpen: (welcomeOpen) => set({ welcomeOpen }),
      pnlOpen: false, // big PnL window
      volume: 'bars', // chart volume: 'off' | 'bars' | 'area'
      volSource: 'hyperliquid',
      sound: false,
      clearedAt: 0, // news received at or before this (server time) are hidden – "clean desk"
      orderType: 'Market', // Paper demo fills immediately at the displayed price.
      breakEvenFee: 0,
      chartEffects: true,
      givebackWarn: 0,
      slippage: 0.5, // % above (Long) / below (Short) the last price for Limit orders
      layout: '1',
      charts: DEFAULT_CHARTS,
      levels: [],
      addLevel: (level) => set((s) => ({ levels: [...s.levels, level] })),
      updateLevel: (id, patch) => set((s) => ({ levels: s.levels.map((l) => l.id === id ? { ...l, ...patch } : l) })),
      removeLevel: (id) => set((s) => ({ levels: s.levels.filter((l) => l.id !== id) })),
      active: 0,
      favorites: ['AAPL', 'MSFT', 'NVDA'],
      recent: [],
      picker: null, // chart index the coin picker is choosing for, or null
      pickerSeed: '',
      watchOpen: false, // watchlist window over the charts
      watchInterval: '15', // default timeframe of a newly watched stock
      watchlist: { symbols: [], sensitivity: 'normal' },
      watchSound: DEFAULT_WATCH_SOUND,
      watchIntervals: {}, // symbol -> timeframe chosen in its watchlist cell
      spaghettiOpen: false, // relative-strength (Spaghetti) overlay over the charts
      spaghettiBasket: 'majors', // watchlist | positions | majors | gainers | losers | volume | custom
      spaghettiInterval: '15', // timeframe for the rebased comparison chart
      spaghettiVsBtc: false, // subtract the S&P 500 % so the index sits flat at 0.0%
      spaghettiCustom: ['AAPL', 'MSFT', 'NVDA', 'GOOGL'],
      spaghettiSeedSymbols: null, // transient snapshot used when adding a stock from a preset basket
      showTodayPill: true, // today's closed PnL + win rate pill in the top bar
      dailyLossLimit: 0, // soft daily loss warning in USD (0 = off; never auto-closes)
      lossStreakWarn: 3, // soft warning after N consecutive losing trades today (0 = off)
      cooldownMin: 0, // optional recommended pause in minutes (0 = warning only)
      disciplineDismissedKey: '', // hides current warning banner until a new trade closes
      accountTab: 'positions',

      setTheme: (theme) => set({ theme }),
      setSize: (size) => set({ size }),
      setQuickSize: (index, value) =>
        set((s) => ({
          quickSizes: s.quickSizes.map((v, i) => (i === index ? value : v)),
          // keep the chart buttons on the same slot when its amount is edited
          size: s.size === s.quickSizes[index] ? value : s.size,
        })),
      setSound: (sound) => set({ sound }),
      setPref: (patch) => set(patch),
      setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
      setLayout: (layout) => set((s) => ({ layout, active: Math.min(s.active, LAYOUTS[layout] - 1) })),
      setActive: (active) => set({ active }),
      setAccountTab: (accountTab) => set({ accountTab }),
      setChart: (index, patch) =>
        set((s) => ({
          charts: s.charts.map((c, i) => (i === index ? { ...c, ...patch } : c)),
          recent: patch.symbol ? [patch.symbol, ...s.recent.filter((x) => x !== patch.symbol)].slice(0, 8) : s.recent,
        })),
      showOnActive: (symbol) =>
        set((s) => {
          const index = Math.min(s.active, LAYOUTS[s.layout] - 1);
          return {
            charts: s.charts.map((c, i) => (i === index ? { ...c, symbol } : c)),
            recent: [symbol, ...s.recent.filter((x) => x !== symbol)].slice(0, 8),
          };
        }),
      toggleFavorite: (symbol) =>
        set((s) => ({
          favorites: s.favorites.includes(symbol) ? s.favorites.filter((x) => x !== symbol) : [...s.favorites, symbol],
        })),
      openPicker: (index, seed = '') => set({ picker: index, pickerSeed: seed, active: index }),
      closePicker: () => set({ picker: null, pickerSeed: '', watchReplace: null, spaghettiSeedSymbols: null }),
      // The picker in 'watch' mode adds a stock to the watchlist instead of changing a chart;
      // with `replace` it swaps that watched stock for the chosen one (typing over its chart).
      openWatchPicker: (replace = null, seed = '') => set({ picker: 'watch', pickerSeed: seed, watchReplace: typeof replace === 'string' ? replace : null }),
      openSpaghettiPicker: (currentSymbols = null) =>
        set({
          picker: 'spaghetti',
          pickerSeed: '',
          watchReplace: null,
          spaghettiSeedSymbols: Array.isArray(currentSymbols) ? currentSymbols : null,
        }),
      watchReplace: null,
      setWatchOpen: (watchOpen) => set((s) => ({ watchOpen, spaghettiOpen: watchOpen ? false : s.spaghettiOpen })),
      setSpaghettiOpen: (spaghettiOpen) => set((s) => ({ spaghettiOpen, watchOpen: spaghettiOpen ? false : s.watchOpen })),
      addSpaghettiSymbol: (symbol) =>
        set((s) => {
          const base = s.spaghettiBasket === 'custom'
            ? s.spaghettiCustom
            : (Array.isArray(s.spaghettiSeedSymbols) && s.spaghettiSeedSymbols.length ? s.spaghettiSeedSymbols : s.spaghettiCustom);
          if (base.includes(symbol)) return { spaghettiBasket: 'custom', spaghettiCustom: base };
          const next = [...base, symbol].slice(0, 10);
          return { spaghettiBasket: 'custom', spaghettiCustom: next };
        }),
      removeSpaghettiSymbol: (symbol, currentSymbols = null) =>
        set((s) => {
          const base = s.spaghettiBasket === 'custom'
            ? s.spaghettiCustom
            : (Array.isArray(currentSymbols) && currentSymbols.length ? currentSymbols : s.spaghettiCustom);
          return { spaghettiBasket: 'custom', spaghettiCustom: base.filter((x) => x !== symbol) };
        }),
      setWatchInterval: (symbol, interval) => set((s) => ({ watchIntervals: { ...s.watchIntervals, [symbol]: interval } })),
    }),
    {
      name: 'doms-equity-demo-ui',
      storage: safeStorage,
      version: 3,
      // v1 still had crypto charts; v2 → v3 only adds new preferences with defaults.
      migrate: (state, version) => (version < 2 ? { ...state, charts: DEFAULT_CHARTS, levels: [], volSource: 'hyperliquid' } : state),
      partialize: ({
        levels,
        theme,
        size,
        quickSizes,
        newsScale,
        tradeScale,
        showAvatars,
        showNewsBody,
        sound,
        layout,
        charts,
        active,
        favorites,
        recent,
        accountTab,
        orderType,
        slippage,
        breakEvenFee,
        chartEffects,
        givebackWarn,
        clearedAt,
        volume,
        volSource,
        watchInterval,
        watchlist,
        watchIntervals,
        watchSound,
        spaghettiBasket,
        spaghettiInterval,
        spaghettiVsBtc,
        spaghettiCustom,
        showTodayPill,
        dailyLossLimit,
        lossStreakWarn,
        cooldownMin,
        disciplineDismissedKey,
      }) => ({
        watchInterval,
        watchlist,
        watchIntervals,
        watchSound,
        spaghettiBasket,
        spaghettiInterval,
        spaghettiVsBtc,
        spaghettiCustom,
        showTodayPill,
        dailyLossLimit,
        lossStreakWarn,
        cooldownMin,
        disciplineDismissedKey,
        levels,
        volume,
        volSource,
        orderType,
        slippage,
        breakEvenFee,
        chartEffects,
        givebackWarn,
        clearedAt,
        newsScale,
        tradeScale,
        showAvatars,
        showNewsBody,
        theme,
        size,
        quickSizes,
        sound,
        layout,
        charts,
        active,
        favorites,
        recent,
        accountTab,
      }),
    },
  ),
);

/** Shared quick order amounts for all demo equities. */
export const sizesFor = (state) => state.quickSizes;
