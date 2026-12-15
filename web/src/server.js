import { toast } from 'sonner';
import { useData, useUi } from './store.js';
import { message as translateMessage } from './translate-message.js';
import { PaperAccount, MAX_ORDER_USD } from './demo/paper.mjs';
import { MARKETS, INTERVAL_SECONDS, SCENARIOS, scenario, parseNews } from './demo/market.mjs';
import { WATCH_PRESETS, watchMove } from './demo/watchlist.mjs';
import { isWatchSound } from './demo/watch-sounds.mjs';
import { beep, chime, fmtPct } from './format.js';

// Public demo adapter. It exposes the live terminal's client API, but every mutation stays in
// this tab's PaperAccount and the network is limited to same-origin GET requests for public data.

const account = new PaperAccount();
const listeners = new Set();
const marketSymbols = new Set(MARKETS.map(m => m.symbol));
export const WATCH_LIMIT = Math.min(10, MARKETS.length);
let charts = [], previewSymbol = null, running = false, generation = 0, controller, priceTimer, candleTimer, newsTimer, freshnessTimer, scenarioTimer;
let scenarioQueue = [];
let lastScenarioIndex = 0;
let moodSamples = [];
function shuffled(indices) {
  for (let i=indices.length-1;i>0;i--) { const j=Math.floor(Math.random()*(i+1)); [indices[i],indices[j]]=[indices[j],indices[i]]; }
  return indices;
}
const emit = (m) => { for (const fn of listeners) fn(m); };
const patchDemo = (patch) => useData.setState((s) => ({ demo: { ...s.demo, ...patch } }));
const setTradeable = (canTrade) => useData.setState(s => (s.settings.canTrade === canTrade ? s : { settings: { ...s.settings, canTrade, hasKeys: canTrade } }));
// Paper mutations finish synchronously. Block exits while the quote is stale.
export const closeBusy = (state) => !state.settings.canTrade;
const sync = () => {
  const { leverage, ...snapshot } = account.snapshot();
  useData.setState((s) => ({ ...snapshot,
    closedPnl: snapshot.closedPnl[0]?.id === s.closedPnl[0]?.id ? s.closedPnl : snapshot.closedPnl,
    reviews: snapshot.closedPnl.length === 500 && snapshot.closedPnl[0]?.id !== s.closedPnl[0]?.id
      ? Object.fromEntries(snapshot.closedPnl.filter(t => s.reviews[t.id]).map(t => [t.id, s.reviews[t.id]])) : s.reviews,
    settings: { ...s.settings, leverage } }));
};
function setPrices(prices) {
  const pending = [...account.limits];
  const hits = account.updatePrices(Object.fromEntries(Object.entries(prices).map(([k, v]) => [k, v[0]])));
  useData.setState({ prices });
  for (const limit of pending) {
    if (!account.limits.includes(limit)) recordOrder({ ...limit, kind: 'open', limitPrice: limit.price }, { ok: true });
  }
  for (const a of hits) toast.info(translateMessage(`Virtuální alert: ${a.symbol} na ${a.price}`));
  sync();
  useData.setState(s=>({news:s.news.map(n=>(n.symbols||[]).some(symbol=>n.prices?.[symbol]==null && prices[symbol])?{...n,prices:Object.fromEntries((n.symbols||[]).map(symbol=>[symbol,n.prices?.[symbol]??prices[symbol]?.[0]]))}:n)}));
  sampleMood(prices);
}
/** Breadth of the demo equities over the last 15 minutes (the live terminal uses the top 50 Bybit perps). */
function sampleMood(prices, now = Date.now()) {
  if (moodSamples.length && now - moodSamples.at(-1).at < 30_000) return;
  moodSamples = [...moodSamples.filter(s => now - s.at <= 15 * 60_000 + 30_000), { at: now, prices: Object.fromEntries(Object.entries(prices).map(([k, v]) => [k, v[0]])) }];
  const first = moodSamples[0];
  const minutes = Math.round((now - first.at) / 60_000);
  if (minutes < 5) return;
  const moves = MARKETS.filter(m => m.symbolType === 'equity').flatMap(({ symbol }) => {
    const from = first.prices[symbol], to = prices[symbol]?.[0];
    return from > 0 && to > 0 ? [(to / from - 1) * 100] : [];
  }).sort((a, b) => a - b);
  if (!moves.length) return;
  const up = moves.filter(v => v > 0).length, down = moves.filter(v => v < 0).length, total = moves.length;
  const mid = Math.floor(total / 2), median = total % 2 ? moves[mid] : (moves[mid - 1] + moves[mid]) / 2;
  const mood = up / total >= 0.7 && median > 0.15 ? 'risk-on' : down / total >= 0.7 && median < -0.15 ? 'risk-off' : 'mixed';
  useData.setState({ mood: { up, down, total, median, minutes, mood } });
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
const intervalOf = (symbol) => {
  const ui = useUi.getState();
  const interval = ui.watchIntervals?.[symbol] || ui.watchInterval || '15';
  return INTERVAL_SECONDS[interval] ? interval : '15';
};
export function connect() {
  if (running) return () => {};
  running = true;
  const gen = ++generation;
  controller = new AbortController();
  const signal = controller.signal;
  moodSamples = [];
  patchDemo({ market:'loading', news:'loading', pricesAt:null });
  useData.setState({ settings:{mode:'paper',leverage:1,maxOrderUsd:MAX_ORDER_USD,canTrade:false,hasKeys:false,sizes:[100,250,500,1000]}, markets:MARKETS, marketsBySymbol:Object.fromEntries(MARKETS.map(m=>[m.symbol,m])), connected:true });
  applyWatchlist(useUi.getState().watchlist);
  const freshness = () => {
    const data=useData.getState();
    const age = data.demo.pricesAt ? Math.abs(Date.now() - data.demo.pricesAt) : null;
    useData.setState({ metrics: { ...data.metrics, quoteAge: Object.fromEntries(MARKETS.map(m => [m.symbol, age])) } });
    if (age == null || age > 10_000) {
      setTradeable(false);
      if (data.demo.pricesAt) patchDemo({market:'stale'});
    }
  };
  const quotes = async () => {
    try {
      const data=await (await get('/api/tickers',signal)).json();
      if (gen!==generation) return;
      if (data.mode!=='live-equity-perps' || !Number.isFinite(data.at) || Math.abs(Date.now()-data.at)>10_000 || MARKETS.some(m=>!Number.isFinite(data.prices?.[m.symbol]?.[0]) || data.prices[m.symbol][0]<=0)) throw new Error('Invalid public quotes');
      setPrices(Object.fromEntries(MARKETS.map(m=>[m.symbol,data.prices[m.symbol]])));
      useData.setState({ funding: Object.fromEntries(MARKETS.flatMap(({ symbol }) => Number.isFinite(data.funding?.[symbol]) ? [[symbol, data.funding[symbol]]] : [])) });
      if (data.volume && typeof data.volume === 'object') {
        const markets = MARKETS.map(m => Number.isFinite(data.volume[m.symbol]) ? { ...m, turnover24h: data.volume[m.symbol] } : m);
        useData.setState({ markets, marketsBySymbol: Object.fromEntries(markets.map(m => [m.symbol, m])) });
      }
      patchDemo({market:'live',pricesAt:data.at});
      setTradeable(true);
      freshness();
    } catch { if (!signal.aborted && gen===generation) { freshness(); if (!useData.getState().demo.pricesAt) patchDemo({market:'unavailable'}); } }
    finally { if (running && gen===generation) priceTimer=setTimeout(quotes,5000); }
  };
  let watchAt = 0;
  const candles = async () => {
    const { watchOpen } = useUi.getState();
    const symbols = useData.getState().watchlist.symbols.filter(symbol => marketSymbols.has(symbol));
    const active = new Map();
    const add = (symbol, interval, monitor = false) => {
      const key = `${symbol}:${interval}`;
      active.set(key, { symbol, interval, monitor: monitor || active.get(key)?.monitor });
    };
    charts.forEach(({ symbol, interval }) => add(symbol, interval));
    if (previewSymbol) add(previewSymbol, '1');
    if (watchOpen) symbols.forEach(symbol => add(symbol, intervalOf(symbol)));
    if (symbols.length && Date.now() >= watchAt) {
      symbols.forEach(symbol => add(symbol, '1', true));
      watchAt = Date.now() + 30_000;
    }
    await Promise.all([...active.values()].map(async c=>{
      try {
        // The unusual-move monitor needs about two hours of one-minute candles; charts only need the tail.
        const data=await loadHistory(c.symbol,c.interval,signal,{ recent: c.monitor ? 'watch' : true });
        if (gen!==generation) return;
        emit({t:'historyStatus',symbol:c.symbol,interval:c.interval,ok:true});
        // Only actual provider OHLC updates: never construct candles from mark-price ticks.
        for (const bar of data.slice(-2)) emit({t:'kline',symbol:c.symbol,interval:c.interval,bar});
        if (c.monitor) publishWatchMove(c.symbol, data);
      } catch { if (!signal.aborted && gen===generation) emit({t:'historyStatus',symbol:c.symbol,interval:c.interval,ok:false}); }
    }));
    if (running && gen===generation) candleTimer=setTimeout(candles,10000);
  };
  scenarioQueue=shuffled(Array.from({length:SCENARIOS.length-3},(_,i)=>i+3));
  lastScenarioIndex=0;
  useData.setState({news:Array.from({length:3},(_,i)=>scenario(i,useData.getState().prices,Date.now()-i*60000))});
  quotes();
  candleTimer=setTimeout(candles,10000);
  freshnessTimer=setInterval(freshness,1000);
  scenarioTimer=setInterval(addScenario,60000);
  const news = async () => {
    try {
      const xml = await (await get('/api/news',signal)).text();
      if (gen !== generation) return;
      const items = parseNews(xml,useData.getState().prices);
      if (!items.length) throw new Error('Empty feed');
      useData.setState((s) => ({news:[...s.news.filter((n) => n.id.startsWith('scenario-') || n.kind === 'watchlist').slice(0, 40),...items]}));
      patchDemo({news:'public',newsAt:Date.now()});
    } catch { if (!signal.aborted && gen === generation) patchDemo({news:'unavailable'}); }
    finally { if (running && gen === generation) newsTimer = setTimeout(news,300000); }
  };
  news();
  return () => {running=false;generation++;controller.abort();clearTimeout(priceTimer);clearTimeout(candleTimer);clearTimeout(newsTimer);clearInterval(freshnessTimer);clearInterval(scenarioTimer);};
}
const optimisticKey = (msg) => msg.t === 'order' ? `${msg.symbol}:${msg.side}:${msg.usd}` : msg.t === 'close' ? `${msg.symbol}:close:${msg.pct}` : null;
function mutate(action, message = 'Virtuální příkaz proveden.', needsQuote = true) {
  try {
    const s = useData.getState();
    if (needsQuote && (!s.settings.canTrade || !s.demo.pricesAt || Math.abs(Date.now() - s.demo.pricesAt) > 10_000)) throw new Error('Živá data nejsou aktuální. Počkej na obnovení připojení.');
    const result = action(); sync();
    if (message) toast.success(translateMessage(message));
    return { ok: true, result };
  } catch (e) { toast.error(translateMessage(e.message)); return { ok: false, msg: e.message }; }
}
/** Same shape as the live terminal's confirmed order outcome, shown in the status bar. */
function recordOrder(order, outcome) {
  const phase = !outcome.ok ? 'rejected' : outcome.result === 'pending' ? 'working'
    : outcome.result === 'cancelled' ? 'cancelled' : 'filled';
  const latestOrder = { ...order, phase, reason: outcome.msg, fillAt: phase === 'filled' ? Date.now() : null };
  useData.setState(s => ({ latestOrder, chartOrders: { ...s.chartOrders, [order.symbol]: latestOrder } }));
  return outcome;
}
export function send(msg) {
  if (msg.t === 'charts') { charts = msg.charts.filter((c) => MARKETS.some((m) => m.symbol === c.symbol) && INTERVAL_SECONDS[c.interval]); return true; }
  if (msg.t === 'leverage') return mutate(() => account.setLeverage(msg.value), 'Virtuální páka upravena.').ok;
  if (msg.t === 'testNews') { addScenario(); return true; }
  if (msg.t === 'preview') { previewSymbol = marketSymbols.has(msg.symbol) ? msg.symbol : null; return true; }
  return false; // No generic pass-through, authentication, account or exchange messages.
}
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
/** Public candles. `end` (unix s) pages back to older bars; `recent` returns only the newest few. */
export async function loadHistory(symbol, interval, signal, { end, recent } = {}) {
  if (!MARKETS.some((m) => m.symbol === symbol) || !INTERVAL_SECONDS[interval]) throw new Error('Nepodporovaný pár nebo interval.');
  const extra = Number.isSafeInteger(end) ? `&end=${end}` : recent === 'first' ? '&recent=first' : recent === 'watch' ? '&recent=watch' : recent ? '&recent=1' : '';
  const data = await (await get(`/api/kline?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}${extra}`,signal)).json();
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
  if (!Array.isArray(data) || (!data.length && extra !== `&end=${end}`)) throw new Error('Veřejná historie není dostupná.');
  return data;
}

// Watchlist: persisted per browser in useUi, mirrored into useData with this tab's alerts like the live server state.
function applyWatchlist({ symbols = [], sensitivity = 'normal' } = {}) {
  const list = [...new Set(symbols.filter(symbol => marketSymbols.has(symbol)))].slice(0, WATCH_LIMIT);
  const preset = Object.hasOwn(WATCH_PRESETS, sensitivity) ? sensitivity : 'normal';
  useUi.setState({ watchlist: { symbols: list, sensitivity: preset } });
  useData.setState(s => ({ watchlist: { symbols: list, sensitivity: preset,
    hot: Object.fromEntries(Object.entries(s.watchlist.hot || {}).filter(([symbol]) => list.includes(symbol))) } }));
}
export function setWatchlist(symbols) {
  applyWatchlist({ ...useData.getState().watchlist, symbols });
}
export function toggleWatch(symbol) {
  const { symbols } = useData.getState().watchlist;
  if (symbols.includes(symbol)) setWatchlist(symbols.filter((s) => s !== symbol));
  else if (symbols.length < WATCH_LIMIT) setWatchlist([...symbols, symbol]);
  else return false;
  return true;
}
export function setWatchSensitivity(sensitivity) {
  if (Object.hasOwn(WATCH_PRESETS, sensitivity)) applyWatchlist({ ...useData.getState().watchlist, sensitivity });
}
/** Swap a watched stock for another in the same slot; it keeps the old stock's timeframe. */
export function replaceWatch(from, to) {
  const { symbols } = useData.getState().watchlist;
  if (from === to || !symbols.includes(from)) return addWatch(to);
  const next = symbols.includes(to)
    ? symbols.filter((s) => s !== to).map((s) => (s === from ? to : s)) // already watched: move it into the slot
    : symbols.map((s) => (s === from ? to : s));
  const ui = useUi.getState();
  const tf = ui.watchIntervals?.[from];
  if (tf && !ui.watchIntervals?.[to]) ui.setWatchInterval(to, tf);
  setWatchlist(next);
  return true;
}
export function addWatch(symbol) {
  const { symbols } = useData.getState().watchlist;
  if (symbols.includes(symbol)) return true;
  return toggleWatch(symbol);
}
export function setNewsSound(enabled) {
  useUi.getState().setSound(Boolean(enabled));
}
export function setWatchSound(watchSound) {
  if (isWatchSound(watchSound)) useUi.getState().setPref({ watchSound });
}
function publishWatchMove(symbol, bars) {
  const { watchlist } = useData.getState();
  if (!watchlist.symbols.includes(symbol)) return;
  const event = watchMove(bars, watchlist.sensitivity, watchlist.hot?.[symbol], Date.now());
  if (!event) return;
  const headline = `${symbol} ${event.dir === 'up' ? 'roste' : 'klesá'} ${fmtPct(event.move * 100)} za 5 minut`;
  const item = {
    id: `wl:${crypto.randomUUID()}`, kind: 'watchlist', dir: event.dir, source: 'Hyperliquid · Watchlist',
    title: headline, symbols: [symbol], time: event.at, receivedAt: event.at, prices: { [symbol]: event.price },
  };
  useData.setState(s => ({ watchlist: { ...s.watchlist, hot: { ...s.watchlist.hot, [symbol]: event } }, news: [item, ...s.news].slice(0, 60) }));
  const { sound, watchSound } = useUi.getState();
  if (sound) chime(watchSound, event.dir);
}
export function addScenario() {
  if (!scenarioQueue.length) {
    scenarioQueue=shuffled(Array.from({length:SCENARIOS.length},(_,i)=>i));
    if (scenarioQueue.at(-1)===lastScenarioIndex) [scenarioQueue[0],scenarioQueue[scenarioQueue.length-1]]=[scenarioQueue.at(-1),scenarioQueue[0]];
  }
  lastScenarioIndex=scenarioQueue.pop();
  const item = scenario(lastScenarioIndex, useData.getState().prices);
  useData.setState((s) => ({ news: [item, ...s.news].slice(0, 60) }));
  if (useUi.getState().sound) beep();
}
export function resetDemo() {
  const prices = useData.getState().prices;
  account.reset();
  account.updatePrices(Object.fromEntries(Object.entries(prices).map(([k, v]) => [k, v[0]])));
  sync();
  useData.setState({ latestOrder: null, reviews: {}, chartOrders: {} });
  toast.success(translateMessage('Nový virtuální účet: 10 000 USD.'));
}
export const order = (symbol, side, usd = useUi.getState().size, newsId = null) => {
  const qtyUsd = Number(usd);
  return recordOrder({ kind: 'open', symbol, side, orderQty: `$${qtyUsd}` }, mutate(() => {
    const item = newsId && useData.getState().news.find(n => n.id === newsId && n.symbols.includes(symbol));
    const origin = item ? { kind: item.kind === 'watchlist' ? 'watchlist' : 'news', newsId, title: item.title, source: item.source, time: item.time, at: item.time, reactionMs: Math.max(0, Date.now() - item.time) } : null;
    account.order(symbol, side, qtyUsd, origin);
  }));
};
export const placeChartLimit = (symbol, side, usd, price) =>
  Promise.resolve(recordOrder({ kind: 'open', symbol, side, orderQty: `$${usd}`, limitPrice: price },
    mutate(() => account.limit(symbol, side, usd, price), 'Virtuální limitní příkaz přijat.')));
export const closePosition = (symbol, pct = 100, remainder = false, expected) => {
  const side = useData.getState().positions.find(p => p.symbol === symbol)?.side === 'Buy' ? 'Sell' : 'Buy';
  return recordOrder({ kind: 'close', symbol, side, orderQty: `${pct} %` }, mutate(() => account.close(symbol, pct, undefined, expected, remainder)));
};
export const setTpSl = (symbol, patch, expected) => Promise.resolve(mutate(() => account.tpsl(symbol, patch, expected)));
export const setSplitSl = (symbol, plan) => Promise.resolve(mutate(() => account.split(symbol, plan)));
export const setQuickSl = (symbol, triggerPrice, pct, position, be) => Promise.resolve(mutate(() => account.quickSl(symbol, triggerPrice, pct, position.side, position.sizeStr, be)));
export const amendSplitSl = (symbol, orderId, triggerPrice) => Promise.resolve(mutate(() => account.amendSl(symbol, orderId, triggerPrice)));
export const cancelSplitSl = (symbol, orderId) => Promise.resolve(mutate(() => account.cancelSl(symbol, orderId), null, false));
export const setQuickTp = (symbol, triggerPrice, pct, position) => Promise.resolve(mutate(() => account.quickTp(symbol, triggerPrice, pct, position.side, position.sizeStr)));
export const amendSplitTp = (symbol, orderId, triggerPrice) => Promise.resolve(mutate(() => account.amendTp(symbol, orderId, triggerPrice)));
export const cancelSplitTp = (symbol, orderId) => Promise.resolve(mutate(() => account.cancelTp(symbol, orderId), null, false));
export const cancelOrder = (o) => {
  if (o.type === 'Limit') return changeChartLimit(o, null);
  if (o.stopType === 'PartialTakeProfit') return cancelSplitTp(o.symbol, o.orderId);
  return cancelSplitSl(o.symbol, o.orderId);
};
/** Drag a resting limit to a new price, or cancel it with `null` (double-click / Delete on its line). */
export const changeChartLimit = (o, price) => Promise.resolve(recordOrder(
  { kind: 'open', symbol: o.symbol, side: o.side, qty: o.qty, limitPrice: price ?? o.price },
  price === null
    ? mutate(() => { account.cancelLimit(o.orderId); return 'cancelled'; }, 'Virtuální limit zrušen.', false)
    : mutate(() => account.amendLimit(o.orderId, price, o.price), 'Virtuální limit přesunut.')));
export const addAlert = (symbol, price) => mutate(() => account.alert('add', { symbol, price }), 'Virtuální alert přidán.');
export const moveAlert = (a, price) => mutate(() => account.alert('move', { symbol: a.symbol, alertId: a.id, price }), null);
export const removeAlert = (a) => mutate(() => account.alert('remove', { symbol: a.symbol, alertId: a.id }), null);
export const clearAlerts = (symbol) => mutate(() => account.alert('clear', { symbol }), null);
