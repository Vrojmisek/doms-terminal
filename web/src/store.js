import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

/** Data pushed by the local server. Components select only the slice they render. */
export const useData = create(() => ({
  connected: false,
  status: {},
  settings: { mode: 'paper', sizes: [100, 250, 500, 1000], leverage: 5, maxOrderUsd: 20000, canTrade: false },
  demo: { market: 'loading', news: 'loading', pricesAt: null },
  markets: [],
  marketsBySymbol: {},
  news: [],
  positions: [],
  orders: [],
  closedPnl: [],
  wallet: null,
  prices: {},
  metrics: {}, // round trips in ms, measured by the server
  localRtt: null, // browser <-> local server
  pending: {}, // "SYMBOL:Side" | "SYMBOL:close" | "order:<id>" -> request id
  session: null, // Local UI readiness only; no authentication endpoint.
  alerts: [], // price alerts { id, symbol, price, dir }
}));

export const LAYOUTS = { 1: 1, '2h': 2, '2v': 2, 4: 4 };

const DEFAULT_CHARTS = [
  { symbol: 'BTCUSDT', interval: '1' },
  { symbol: 'ETHUSDT', interval: '1' },
  { symbol: 'SOLUSDT', interval: '5' },
  { symbol: 'XRPUSDT', interval: '5' },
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
      btcSizes: [100, 250, 500, 1000],
      newsScale: 1, // news text size multiplier
      tradeScale: 1, // coin rows and Long/Short buttons size multiplier
      showAvatars: true,
      showNewsBody: true,
      settingsOpen: false,
      pnlOpen: false, // big PnL window
      volume: 'area', // chart volume: 'off' | 'bars' | 'area'
      volSource: 'bybit',
      sound: false,
      clearedAt: 0, // news received at or before this (server time) are hidden – "clean desk"
      orderType: 'Market', // Paper demo fills immediately at the displayed price.
      slippage: 0.5, // % above (Long) / below (Short) the last price for Limit orders
      layout: '1',
      charts: DEFAULT_CHARTS,
      levels: [],
      addLevel: (level) => set((s) => ({ levels: [...s.levels, level] })),
      updateLevel: (id, patch) => set((s) => ({ levels: s.levels.map((l) => l.id === id ? { ...l, ...patch } : l) })),
      removeLevel: (id) => set((s) => ({ levels: s.levels.filter((l) => l.id !== id) })),
      active: 0,
      favorites: ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'],
      recent: [],
      picker: null, // chart index the coin picker is choosing for, or null
      accountTab: 'positions',

      setTheme: (theme) => set({ theme }),
      setSize: (size) => set({ size }),
      setQuickSize: (index, value) =>
        set((s) => ({
          quickSizes: s.quickSizes.map((v, i) => (i === index ? value : v)),
          // keep the chart buttons on the same slot when its amount is edited
          size: s.size === s.quickSizes[index] ? value : s.size,
        })),
      setBtcSize: (index, value) => set((s) => ({ btcSizes: s.btcSizes.map((v, i) => (i === index ? value : v)) })),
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
      openPicker: (index) => set({ picker: index, active: index }),
      closePicker: () => set({ picker: null }),
    }),
    {
      name: 'doms-public-ui',
      storage: safeStorage,
      version: 1,
      // v0 had the Midnight and OLED themes, which no longer exist.
      migrate: (state) => ({ ...state, theme: 'graphite' }),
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
        clearedAt,
        volume,
        volSource,
        btcSizes,
      }) => ({
        levels,
        btcSizes,
        volume,
        volSource,
        orderType,
        slippage,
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

/** The four quick amounts for a coin: BTC/USDT has its own, every other coin shares one set. */
export const sizesFor = (state, symbol) => (symbol === 'BTCUSDT' ? state.btcSizes : state.quickSizes);
