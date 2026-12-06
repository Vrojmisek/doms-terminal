import { toast } from 'sonner';
import { useData, useUi } from './store.js';
import { PaperAccount, MAX_ORDER_USD } from './demo/paper.mjs';
import { MARKETS, INTERVAL_SECONDS, samplePrice, sampleBars, scenario, parseNews } from './demo/market.mjs';

const account = new PaperAccount();
const listeners = new Set();
const bars = new Map();
let charts = [], running = false, generation = 0, controller, priceTimer, newsTimer, freshnessTimer;
let scenarioIndex = 0;
const emit = (m) => { for (const fn of listeners) fn(m); };
const patchDemo = (patch) => useData.setState((s) => ({ demo: { ...s.demo, ...patch } }));
const sync = () => {
  const { leverage, ...snapshot } = account.snapshot();
  useData.setState((s) => ({ ...snapshot, settings: { ...s.settings, leverage } }));
};
function setPrices(prices) {
  const hits = account.updatePrices(Object.fromEntries(Object.entries(prices).map(([k, v]) => [k, v[0]])));
  useData.setState({ prices });
  for (const a of hits) toast.info(`Virtuální alert: ${a.symbol} na ${a.price}`);
  sync();
  for (const c of charts) {
    const step = INTERVAL_SECONDS[c.interval], price = prices[c.symbol]?.[0];
    if (!step || !price) continue;
    const key = `${c.symbol}:${c.interval}`, time = Math.floor(Date.now() / 1000 / step) * step;
    const last = bars.get(key);
    const bar = last?.time === time ? { ...last, high: Math.max(last.high, price), low: Math.min(last.low, price), close: price }
      : { time, open: price, high: price, low: price, close: price, volume: 0 };
    bars.set(key, bar);
    emit({ t: 'kline', symbol: c.symbol, interval: c.interval, bar });
  }
}
async function get(path, signal) {
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  const r = await fetch(base + path, { method: 'GET', credentials: 'omit', signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]), cache: 'no-store' });
  if (!r.ok) throw new Error('Veřejný zdroj není dostupný.');
  return r;
}
export async function checkSession() {
  const session = { authed: true, local: true };
  useData.setState({ session });
  return session;
}
export function connect() {
  if (running) return () => {};
  running = true;
  const gen = ++generation;
  controller = new AbortController();
  const signal = controller.signal;
  const sample = new URLSearchParams(location.search).get('market') === 'sample';
  patchDemo({ market: sample ? 'sample' : 'loading', news: 'loading', pricesAt: null });
  useData.setState({ settings: { mode: 'paper', leverage: 5, maxOrderUsd: MAX_ORDER_USD, canTrade: false, sizes: [100, 250, 500, 1000] },
    markets: MARKETS, marketsBySymbol: Object.fromEntries(MARKETS.map((m) => [m.symbol, m])) });
  const initial = Object.fromEntries(MARKETS.map((m) => [m.symbol, [samplePrice(m.symbol), 0]]));
  setPrices(initial);
  useData.setState({ news: Array.from({ length: 3 }, (_, i) => scenario(i, initial)) });
  const tick = async () => {
    try {
      if (sample || useData.getState().demo.market === 'sample') {
        setPrices(Object.fromEntries(MARKETS.map((m) => [m.symbol, [samplePrice(m.symbol), 0]])));
        patchDemo({ market: 'sample', pricesAt: Date.now() });
      } else {
        const data = await (await get('/api/tickers', signal)).json();
        if (gen !== generation) return;
        if (!data.at || Math.abs(Date.now() - data.at) > 30_000 || MARKETS.some((m) => !Number.isFinite(data.prices?.[m.symbol]?.[0]) || data.prices[m.symbol][0] <= 0)) throw new Error('Ceny nejsou čerstvé.');
        if (useData.getState().demo.market === 'loading') {
          useData.setState((s) => ({ news: s.news.map((n) => ({ ...n, prices: Object.fromEntries(n.symbols.map((symbol) => [symbol, data.prices[symbol]?.[0]])) })) }));
        }
        setPrices(data.prices);
        patchDemo({ market: 'public', pricesAt: Date.now() });
      }
      useData.setState((s) => ({ connected: true, settings: { ...s.settings, canTrade: true } }));
    } catch {
      if (signal.aborted || gen !== generation) return;
      if (useData.getState().demo.market === 'loading') {
        patchDemo({ market: 'sample', pricesAt: Date.now() });
        useData.setState((s) => ({ connected: true, settings: { ...s.settings, canTrade: true } }));
        toast.info('Veřejné ceny nejsou dostupné. Demo používá označené simulované ceny.');
      } else if (Date.now() - useData.getState().demo.pricesAt > 15_000) {
        patchDemo({ market: 'stale' });
        useData.setState((s) => ({ settings: { ...s.settings, canTrade: false } }));
      }
    } finally { if (running && gen === generation) priceTimer = setTimeout(tick, useData.getState().demo.market === 'sample' ? 1000 : 4000); }
  };
  const news = async () => {
    try {
      const xml = await (await get('/api/news', signal)).text();
      if (gen !== generation) return;
      const items = parseNews(xml, useData.getState().prices);
      if (!items.length) throw new Error('Prázdný feed');
      useData.setState((s) => ({ news: [...s.news.filter((n) => n.id.startsWith('scenario-')), ...items] }));
      patchDemo({ news: 'public', newsAt: Date.now() });
    } catch { if (!signal.aborted && gen === generation) patchDemo({ news: 'unavailable' }); }
    finally { if (running && gen === generation) newsTimer = setTimeout(news, 300_000); }
  };
  freshnessTimer = setInterval(() => {
    const s = useData.getState();
    if (s.demo.market === 'public' && Date.now() - s.demo.pricesAt > 15000) {
      patchDemo({ market: 'stale' });
      useData.setState((s) => ({ settings: { ...s.settings, canTrade: false } }));
    }
  }, 1000);
  tick(); news();
  return () => { running = false; generation++; controller.abort(); clearTimeout(priceTimer); clearTimeout(newsTimer); clearInterval(freshnessTimer); };
}
function mutate(action, message = 'Virtuální příkaz proveden.') {
  try {
    const s = useData.getState();
    if (!s.settings.canTrade || !s.demo.pricesAt || Date.now() - s.demo.pricesAt > 15_000) throw new Error('Ceny jsou zastaralé. Počkej na obnovení nebo otevři simulované demo.');
    action(); sync();
    if (message) toast.success(message);
    return { ok: true };
  } catch (e) { toast.error(e.message); return { ok: false, msg: e.message }; }
}
export function send(msg) {
  if (msg.t === 'charts') { charts = msg.charts.filter((c) => MARKETS.some((m) => m.symbol === c.symbol) && INTERVAL_SECONDS[c.interval]); return true; }
  if (msg.t === 'leverage') return mutate(() => account.setLeverage(msg.value), 'Virtuální páka upravena.').ok;
  if (msg.t === 'testNews') { addScenario(); return true; }
  return false; // No generic pass-through, authentication, account or exchange messages.
}
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export async function loadHistory(symbol, interval, signal) {
  if (!MARKETS.some((m) => m.symbol === symbol) || !INTERVAL_SECONDS[interval]) throw new Error('Nepodporovaný pár nebo interval.');
  // Wait for the initial source choice, so generated history is never mixed with public prices.
  while (useData.getState().demo.market === 'loading') {
    await new Promise((resolve) => setTimeout(resolve, 50));
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
  }
  const data = useData.getState().demo.market === 'sample' ? await sampleBars(symbol, interval) : await (await get(`/api/kline?symbol=${symbol}&interval=${interval}`, signal)).json();
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
  const last = data.at(-1);
  if (last) bars.set(`${symbol}:${interval}`, last);
  return data;
}
export function addScenario() {
  const item = scenario(scenarioIndex++ % 4, useData.getState().prices);
  item.time = item.receivedAt = Date.now();
  useUi.setState({ clearedAt: 0 });
  useData.setState((s) => ({ news: [item, ...s.news].slice(0, 60) }));
}
export function resetDemo() {
  const prices = useData.getState().prices;
  account.reset();
  account.updatePrices(Object.fromEntries(Object.entries(prices).map(([k, v]) => [k, v[0]])));
  sync();
  toast.success('Nový virtuální účet: 10 000 USDT.');
}
export function switchMarket(mode) { location.assign(`?market=${mode === 'sample' ? 'sample' : 'public'}`); }
export const order = (symbol, side, usd = useUi.getState().size) => mutate(() => account.order(symbol, side, usd));
export const closePosition = (symbol, pct = 100) => mutate(() => account.close(symbol, pct));
export const setTpSl = (symbol, patch) => mutate(() => account.tpsl(symbol, patch));
export const setSplitSl = (symbol, plan) => Promise.resolve(mutate(() => account.split(symbol, plan)));
export const setQuickSl = (symbol, triggerPrice, pct, position) => Promise.resolve(mutate(() => account.quickSl(symbol, triggerPrice, pct, position.side, position.sizeStr)));
export const amendSplitSl = (symbol, orderId, triggerPrice) => Promise.resolve(mutate(() => account.amendSl(symbol, orderId, triggerPrice)));
export const cancelSplitSl = (symbol, orderId) => Promise.resolve(mutate(() => account.cancelSl(symbol, orderId)));
export const cancelOrder = (o) => cancelSplitSl(o.symbol, o.orderId);
export const addAlert = (symbol, price) => mutate(() => account.alert('add', { symbol, price }), 'Virtuální alert přidán.');
export const moveAlert = (a, price) => mutate(() => account.alert('move', { symbol: a.symbol, alertId: a.id, price }), null);
export const removeAlert = (a) => mutate(() => account.alert('remove', { symbol: a.symbol, alertId: a.id }), null);
export const clearAlerts = (symbol) => mutate(() => account.alert('clear', { symbol }), null);
