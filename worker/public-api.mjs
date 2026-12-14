// Only public market information. No signer, account address or exchange action endpoint.
import { MARKETS, INTERVAL_SECONDS } from '../web/src/demo/market.mjs';
export const SYMBOLS = MARKETS.map((m) => m.symbol);
const INTERVALS = { 1:'1m', 5:'5m', 15:'15m', 60:'1h', 240:'4h', D:'1d' };
// The live terminal loads 3,000 bars and pages back; Hyperliquid keeps the latest 5,000 candles.
const INITIAL_BARS = 2000, OLDER_BARS = 1000;
// Short windows: the chart poll tail, and the watchlist monitor (about two hours of 1-minute candles).
const RECENT_BARS = { 1: 3, watch: 240, first: 1000 };
const HEADERS = { 'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'no-referrer',
  'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'", 'X-Frame-Options':'DENY' };
const json = (body,status=200,ttl=0) => new Response(JSON.stringify(body),{status,headers:{...HEADERS,'Content-Type':'application/json; charset=utf-8','Cache-Control':ttl?`public, max-age=${ttl}`:'no-store'}});
const positive = (v) => Number.isFinite(v) && v > 0;
const cacheByFetch = new WeakMap();
// staleSeconds: if a refresh fails, keep serving the last real response for that long instead of an error.
// Quotes never use it, so a provider outage still pauses virtual trading.
async function cached(upstream,key,seconds,load,staleSeconds=0) {
  let cache=cacheByFetch.get(upstream);
  if (!cache) { cache=new Map(); cacheByFetch.set(upstream,cache); }
  const entry=cache.get(key);
  if (entry?.pending) return entry.pending;
  if (entry?.until>Date.now()) return entry.value;
  const previous=entry?.value!==undefined && entry.until+staleSeconds*1000>Date.now() ? entry : null;
  const pending=load().then(value=>{cache.set(key,{value,until:Date.now()+seconds*1000});return value;},error=>{
    if (previous) { cache.set(key,previous); return previous.value; }
    cache.delete(key);throw error;
  });
  cache.set(key,{pending,value:entry?.value,until:entry?.until});
  return pending;
}
async function boundedBody(response) {
  if (!response.ok || !response.body || Number(response.headers.get('content-length'))>4_000_000) throw new Error('Public source unavailable');
  const reader=response.body.getReader(), chunks=[];
  let size=0;
  try {
    while (true) {
      const {done,value}=await reader.read();
      if (done) break;
      size+=value.byteLength;
      if (size>4_000_000) { await reader.cancel(); throw new Error('Public response too large'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes=new Uint8Array(size);let offset=0;
  for (const chunk of chunks) {bytes.set(chunk,offset);offset+=chunk.length;}
  return new TextDecoder().decode(bytes);
}
async function info(upstream,body) {
  const response=await upstream('https://api.hyperliquid.xyz/info',{
    method:'POST',credentials:'omit',redirect:'manual',headers:{Accept:'application/json','Content-Type':'application/json'},
    body:JSON.stringify(body),signal:AbortSignal.timeout(7000),
  });
  return JSON.parse(await boundedBody(response));
}
export async function handlePublicApi(request,upstream=globalThis.fetch) {
  if (request.method!=='GET') return json({error:'Read-only demo'},405);
  if (request.headers.get('sec-fetch-site')==='cross-site') return json({error:'Forbidden'},403);
  const url=new URL(request.url), path=url.pathname;
  try {
    if (path==='/api/tickers' && !url.search) {
      const data=await cached(upstream,'quotes',5,async()=>{
        const raw=await info(upstream,{type:'metaAndAssetCtxs',dex:'xyz'});
        if (!Array.isArray(raw?.[0]?.universe) || !Array.isArray(raw?.[1])) throw new Error('Invalid quotes');
        const funding={}, volume={};
        const prices=Object.fromEntries(MARKETS.map(m=>{
          const index=raw[0].universe.findIndex(asset=>asset.name===m.exchangeSymbol && !asset.isDelisted);
          const context=raw[1][index], price=Number(context?.markPx), previous=Number(context?.prevDayPx);
          if (!positive(price) || !positive(previous)) throw new Error('Incomplete quotes');
          const value=context.funding;
          const traded=Number(context.dayNtlVlm);
          if (Number.isFinite(traded) && traded>=0) volume[m.symbol]=traded;
          if ((typeof value==='number' || (typeof value==='string' && value.trim())) && Number.isFinite(Number(value))) funding[m.symbol]=Number(value);
          return [m.symbol,[price,(price/previous-1)*100]];
        }));
        return {mode:'live-equity-perps',source:'Hyperliquid · trade[XYZ]',at:Date.now(),prices,funding,volume};
      });
      return json(data,200,5);
    }
    if (path==='/api/kline') {
      // symbol + interval, plus either end=<unix s> (older page for scroll-back) or recent=1|watch|first (fixed window).
      const params=url.searchParams, keys=[...params.keys()];
      const symbol=params.get('symbol'), interval=params.get('interval');
      const end=params.has('end') ? Number(params.get('end')) : null;
      const recent=params.has('recent') && Object.hasOwn(RECENT_BARS,params.get('recent')) ? params.get('recent') : null;
      const extra=keys.filter(k=>k!=='symbol' && k!=='interval');
      const valid=SYMBOLS.includes(symbol) && Object.hasOwn(INTERVALS,interval) && new Set(keys).size===keys.length &&
        (extra.length===0 || (extra.length===1 && ((extra[0]==='end' && Number.isSafeInteger(end) && end>1_500_000_000 && end<4_000_000_000) || (extra[0]==='recent' && recent))));
      if (!valid) return json({error:'Unknown demo resource'},404);
      const step=INTERVAL_SECONDS[interval]*1000;
      const count=end!=null ? OLDER_BARS : recent ? RECENT_BARS[recent] : INITIAL_BARS;
      const key=end!=null ? `${symbol}:${interval}:end:${Math.floor(end*1000/step)}` : `${symbol}:${interval}:${recent?`tail-${recent}`:'full'}`;
      const ttl=end!=null ? 600 : 10;
      const data=await cached(upstream,key,ttl,async()=>{
        const top=end!=null ? Math.floor(end*1000/step)*step-step : Math.floor(Date.now()/step)*step;
        const raw=await info(upstream,{type:'candleSnapshot',req:{coin:MARKETS.find(m=>m.symbol===symbol).exchangeSymbol,interval:INTERVALS[interval],startTime:top-(count-1)*step,endTime:end!=null ? top+step-1 : Date.now()}});
        if (!Array.isArray(raw) || raw.length>5000) throw new Error('Invalid candles');
        if (!raw.length && end==null) throw new Error('Invalid candles');
        const bars=raw.map(c=>({time:Number(c.t)/1000,open:Number(c.o),high:Number(c.h),low:Number(c.l),close:Number(c.c),volume:Number(c.v)}));
        if (bars.some(b=>!Number.isSafeInteger(b.time) || b.time<=0 || ![b.open,b.high,b.low,b.close].every(positive) || !Number.isFinite(b.volume) || b.volume<0 || b.high<Math.max(b.open,b.close,b.low) || b.low>Math.min(b.open,b.close,b.high))) throw new Error('Invalid OHLC');
        const sorted=[...new Map(bars.sort((a,b)=>a.time-b.time).map(b=>[b.time,b])).values()];
        return (end!=null ? sorted.filter(b=>b.time<end) : sorted).slice(-count);
      },end!=null ? 0 : 300);
      return json(data,200,ttl);
    }
    if (path==='/api/news' && !url.search) {
      const response=await upstream('https://www.federalreserve.gov/feeds/press_all.xml',{method:'GET',credentials:'omit',redirect:'manual',headers:{Accept:'application/rss+xml, application/xml'},signal:AbortSignal.timeout(7000),cf:{cacheEverything:true,cacheTtl:300}});
      const body=await boundedBody(response);
      if (!body.includes('<rss') || /<!DOCTYPE|<!ENTITY/i.test(body)) throw new Error('Invalid RSS');
      return new Response(body,{headers:{...HEADERS,'Content-Type':'application/xml; charset=utf-8','Cache-Control':'public, max-age=300'}});
    }
    return json({error:'Unknown demo resource'},404);
  } catch { return json({error:'Veřejný zdroj je dočasně nedostupný. Data se nevymýšlejí; zkus načtení znovu.'},503); }
}
