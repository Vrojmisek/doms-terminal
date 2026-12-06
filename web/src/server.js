import { toast } from 'sonner';
import { useData, useUi } from './store.js';
import { PaperAccount, MAX_ORDER_USD } from './demo/paper.mjs';
import { MARKETS, INTERVAL_SECONDS, SCENARIOS, scenario, parseNews } from './demo/market.mjs';

const account = new PaperAccount();
const listeners = new Set();
let charts = [], running = false, generation = 0, controller, priceTimer, candleTimer, newsTimer, freshnessTimer, scenarioTimer;
let scenarioQueue = [];
let lastScenarioIndex = 0;
function shuffled(indices) {
  for (let i=indices.length-1;i>0;i--) { const j=Math.floor(Math.random()*(i+1)); [indices[i],indices[j]]=[indices[j],indices[i]]; }
  return indices;
}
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
  useData.setState(s=>({news:s.news.map(n=>(n.symbols||[]).some(symbol=>n.prices?.[symbol]==null && prices[symbol])?{...n,prices:Object.fromEntries((n.symbols||[]).map(symbol=>[symbol,n.prices?.[symbol]??prices[symbol]?.[0]]))}:n)}));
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
  patchDemo({ market:'loading', news:'loading', pricesAt:null });
  useData.setState({ settings:{mode:'paper',leverage:1,maxOrderUsd:MAX_ORDER_USD,canTrade:false,sizes:[100,250,500,1000]}, markets:MARKETS, marketsBySymbol:Object.fromEntries(MARKETS.map(m=>[m.symbol,m])), connected:true });
  const freshness = () => {
    const data=useData.getState();
    if (!data.demo.pricesAt || Date.now()-data.demo.pricesAt>15000) {
      useData.setState(s=>({settings:{...s.settings,canTrade:false}}));
      if (data.demo.pricesAt) patchDemo({market:'stale'});
    }
  };
  const quotes = async () => {
    try {
      const data=await (await get('/api/tickers',signal)).json();
      if (gen!==generation) return;
      if (data.mode!=='live-equity-perps' || !Number.isFinite(data.at) || Math.abs(Date.now()-data.at)>15000 || MARKETS.some(m=>!Number.isFinite(data.prices?.[m.symbol]?.[0]) || data.prices[m.symbol][0]<=0)) throw new Error('Invalid public quotes');
      setPrices(Object.fromEntries(MARKETS.map(m=>[m.symbol,data.prices[m.symbol]])));
      patchDemo({market:'live',pricesAt:data.at});
      useData.setState(s=>({settings:{...s.settings,canTrade:true}}));
    } catch { if (!signal.aborted && gen===generation) { freshness(); if (!useData.getState().demo.pricesAt) patchDemo({market:'unavailable'}); } }
    finally { if (running && gen===generation) priceTimer=setTimeout(quotes,5000); }
  };
  const candles = async () => {
    const active=[...new Map(charts.map(c=>[c.symbol+':'+c.interval,c])).values()];
    await Promise.all(active.map(async c=>{
      try {
        const data=await loadHistory(c.symbol,c.interval,signal);
        if (gen!==generation) return;
        emit({t:'historyStatus',symbol:c.symbol,interval:c.interval,ok:true});
        // Only actual provider OHLC updates: never construct candles from mark-price ticks.
        for (const bar of data.slice(-2)) emit({t:'kline',symbol:c.symbol,interval:c.interval,bar});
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
      useData.setState((s) => ({news:[...s.news.filter((n) => n.id.startsWith('scenario-')),...items]}));
      patchDemo({news:'public',newsAt:Date.now()});
    } catch { if (!signal.aborted && gen === generation) patchDemo({news:'unavailable'}); }
    finally { if (running && gen === generation) newsTimer = setTimeout(news,300000); }
  };
  news();
  return () => {running=false;generation++;controller.abort();clearTimeout(priceTimer);clearTimeout(candleTimer);clearTimeout(newsTimer);clearInterval(freshnessTimer);clearInterval(scenarioTimer);};
}
function mutate(action, message = 'Virtuální příkaz proveden.') {
  try {
    const s = useData.getState();
    if (!s.settings.canTrade || !s.demo.pricesAt || Date.now() - s.demo.pricesAt > 15_000) throw new Error('Živá data nejsou aktuální. Počkej na obnovení připojení.');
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
  const data = await (await get(`/api/kline?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}`,signal)).json();
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
  if (!Array.isArray(data) || !data.length) throw new Error('Veřejná historie není dostupná.');
  return data;
}
export function addScenario() {
  if (!scenarioQueue.length) {
    scenarioQueue=shuffled(Array.from({length:SCENARIOS.length},(_,i)=>i));
    if (scenarioQueue.at(-1)===lastScenarioIndex) [scenarioQueue[0],scenarioQueue[scenarioQueue.length-1]]=[scenarioQueue.at(-1),scenarioQueue[0]];
  }
  lastScenarioIndex=scenarioQueue.pop();
  const item = scenario(lastScenarioIndex, useData.getState().prices);
  useUi.setState({ clearedAt: 0 });
  useData.setState((s) => ({ news: [item, ...s.news].slice(0, 60) }));
}
export function resetDemo() {
  const prices = useData.getState().prices;
  account.reset();
  account.updatePrices(Object.fromEntries(Object.entries(prices).map(([k, v]) => [k, v[0]])));
  sync();
  toast.success('Nový virtuální účet: 10 000 USD.');
}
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
