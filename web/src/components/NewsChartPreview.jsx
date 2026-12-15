import { useChartTime } from '../useChartTime.js';
import { tr, uiLocale } from '../i18n.js';
import React, { createContext, useContext, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { createChart } from 'lightweight-charts';
import { useData, useUi } from '../store.js';
import { send, subscribe, loadHistory } from '../server.js';
import { baseOf, fmtPct, fmtPrice } from '../format.js';

const PreviewContext = createContext(null);
const cache = new Map();
let platformReady;
function preparePlatform() {
  return platformReady ||= (async () => {
    if (!Object.hasOwn(HTMLElement.prototype, 'popover')) await import('@oddbird/popover-polyfill');
    if (!('interestForElement' in HTMLButtonElement.prototype)) await import('interestfor');
  })();
}

export function useNewsPreviewTrigger(symbol, time, price) {
  const preview = useContext(PreviewContext);
  return {
    interestfor: preview?.ready ? preview.id : undefined,
    'aria-describedby': preview?.id,
    'data-preview-symbol': symbol,
    'data-preview-time': time,
    'data-preview-price': price || undefined,
    onPointerDown: () => preview?.close(),
    onClick: () => preview?.close(),
  };
}

function MiniChart({ symbol, time, price }) {
  const chartTime = useChartTime();
  const host = useRef(null);
  const [state, setState] = useState({ loading: true, error: false, last: null });
  const theme = useUi(s => s.theme);
  const connected = useData(s => s.connected);
  const dataStatus = useData(s => s.demo.market);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const root = getComputedStyle(document.documentElement);
    const color = key => root.getPropertyValue(key).trim();
    const chart = createChart(host.current, {
      autoSize: true,
      layout: { background: { color: 'transparent' }, textColor: color('--muted'), fontFamily: 'Geist Mono Variable, monospace', fontSize: 10 },
      grid: { vertLines: { visible: false }, horzLines: { visible: false } },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.18, bottom: 0.12 } },
      timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false, rightOffset: 3,
        tickMarkFormatter: chartTime.tick },
      localization: { locale: uiLocale, timeFormatter: chartTime.crosshair }, handleScroll: false, handleScale: false,
    });
    const market = useData.getState().marketsBySymbol[symbol];
    const tick = Number(market?.tickSize) || 0.01;
    const [digits, exponent = '0'] = String(tick).split('e');
    const precision = Math.max(0, (digits.split('.')[1] || '').length - Number(exponent));
    const series = chart.addCandlestickSeries({
      borderVisible: false, upColor: color('--long'), downColor: color('--short'),
      wickUpColor: color('--long'), wickDownColor: color('--short'),
      priceFormat: { type: 'price', precision, minMove: tick },
    });
    const markerTime = Math.floor(time / 60_000) * 60;
    if (price > 0) series.createPriceLine({ price, color: color('--accent'), lineWidth: 1, lineStyle: 2, axisLabelVisible: false, title: '' });
    let bars = cache.get(symbol)?.bars || [];
    let cancelled = false;
    let frame = null;
    const received = new Map();
    let loadingHistory = true;
    const pending = new Map();
    const controller = new AbortController();
    const fit = () => {
      const last = bars.length - 1;
      const at = bars.findIndex(bar => bar.time >= markerTime);
      const from = Math.max(0, Math.min(last - 50, at < 0 ? last - 50 : at - 10));
      const to = at >= 0 && last - at > 60 ? at + 40 : last + 3;
      if (last >= 0) chart.timeScale().setVisibleLogicalRange({ from, to });
    };
    const draw = () => {
      frame = null;
      series.setData(bars);
      const inRange = markerTime >= bars[0]?.time && markerTime <= bars.at(-1)?.time;
      series.setMarkers(inRange ? [{ time: markerTime, position: 'aboveBar', color: color('--accent'), shape: 'arrowDown', text: tr("Zpráva"), size: 0.7 }] : []);
      setState(s => ({ ...s, last: bars.at(-1)?.close ?? null, inRange }));
    };
    const flush = () => {
      frame = null;
      for (const bar of [...pending.values()].sort((a,b) => a.time-b.time)) series.update(bar);
      pending.clear();
      setState(s => ({ ...s, last: bars.at(-1)?.close ?? null }));
    };
    setState({ loading: true, error: false, last: bars.at(-1)?.close ?? null });
    draw(); fit();
    const off = subscribe(message => {
      if (message.t !== 'kline' || message.symbol !== symbol || message.interval !== '1') return;
      const bar = message.bar;
      if (loadingHistory) received.set(bar.time, bar);
      const last = bars.at(-1);
      if (last && bar.time < last.time) return;
      bars = last?.time === bar.time ? [...bars.slice(0, -1), bar] : [...bars, bar].slice(-1000);
      pending.set(bar.time, bar);
      if (frame == null) frame = requestAnimationFrame(flush);
    });
    // Reuse the public candle stream used by the main charts.
    send({ t: 'preview', symbol });
    const timeout = setTimeout(() => controller.abort(), 12_000);
    loadHistory(symbol, '1', controller.signal, { recent: 'first' })
      .then(history => {
        if (cancelled) return;
        if (!Array.isArray(history) || !history.length) throw Error('empty');
        const merged = new Map(history.map(bar => [bar.time, bar]));
        for (const [at, bar] of received) merged.set(at, bar);
        bars = [...merged.values()].sort((a,b) => a.time-b.time).slice(-1000);
        if (frame != null) cancelAnimationFrame(frame);
        pending.clear(); received.clear(); loadingHistory = false;
        draw(); fit();
        setState(s => ({ ...s, loading: false, error: false }));
      }).catch(() => { if (!cancelled) setState(s => ({ ...s, loading: false, error: true })); })
      .finally(() => { clearTimeout(timeout); loadingHistory = false; received.clear(); });
    return () => {
      cancelled = true;
      clearTimeout(timeout);
      controller.abort(); off();
      if (frame != null) cancelAnimationFrame(frame);
      if (bars.length) {
        cache.delete(symbol); cache.set(symbol, { bars });
        if (cache.size > 12) cache.delete(cache.keys().next().value);
      }
      send({ t: 'preview', symbol: null });
      chart.remove();
    };
  }, [symbol, time, price, theme, connected, retry, uiLocale, chartTime]);
  const move = price > 0 && state.last > 0 ? (state.last / price - 1) * 100 : null;
  return <>
    <div className="news-preview-quote">
      <strong>{fmtPrice(state.last)}</strong>
      <span className={move > 0 ? 'up' : move < 0 ? 'down' : ''}>{move == null ? tr("Od zprávy: –") : tr("Od zprávy {0}", fmtPct(move))}</span>
    </div>
    <div className="news-preview-chart" ref={host} aria-label={tr("Minutový graf {0}", baseOf(symbol))} />
    {state.loading && <div className="news-preview-message">{tr("Načítám minutový graf…")}</div>}
    {state.error && <div className="news-preview-message">{tr("Graf se nepodařilo načíst.")} <button onClick={() => setRetry(n => n + 1)}>{tr("Zkusit znovu")}</button></div>}
    <div className="news-preview-footer">
      <span>{state.inRange === false && !state.loading ? tr("Zpráva mimo historii") : tr("Zpráva {0}", chartTime.clock(time))}</span>
      <span>{!connected || dataStatus !== 'live' ? tr("Čekám na živé ceny") : state.error ? tr("Historie nedostupná") : 'Hyperliquid · 1 min'}</span>
    </div>
  </>;
}

export function NewsPreviewProvider({ children }) {
  const id = useId();
  const panel = useRef(null);
  const source = useRef(null);
  const [ready, setReady] = useState(false);
  const [preview, setPreview] = useState(null);
  const close = () => {
    const el = panel.current;
    if (el?.matches(':popover-open')) el.hidePopover();
    setPreview(null);
  };
  useEffect(() => { let alive = true; preparePlatform().then(() => alive && setReady(true)).catch(() => {}); return () => { alive = false; }; }, []);
  useEffect(() => {
    if (!ready) return;
    const el = panel.current;
    const open = event => {
      const trigger = event.source;
      if (!trigger?.dataset.previewSymbol || trigger.closest('[inert]')) { event.preventDefault(); return; }
      source.current?.style.removeProperty('anchor-name');
      source.current = trigger;
      trigger.style.setProperty('anchor-name', '--news-preview-anchor');
      const rect = trigger.getBoundingClientRect();
      const width = Math.min(400, innerWidth-16);
      el.style.setProperty('--preview-left', `${Math.max(8, Math.min(rect.right+10, innerWidth-width-8))}px`);
      el.style.setProperty('--preview-top', `${Math.max(8, Math.min(rect.top, innerHeight-310))}px`);
      setPreview({ symbol: trigger.dataset.previewSymbol, time: Number(trigger.dataset.previewTime), price: Number(trigger.dataset.previewPrice) });
    };
    const toggle = event => { if (event.newState === 'closed') { setPreview(null); source.current?.style.removeProperty('anchor-name'); } };
    const escape = event => { if (event.key === 'Escape' && el.matches(':popover-open')) { event.stopPropagation(); close(); } };
    const scroll = event => { if (!el.contains(event.target)) close(); };
    el.addEventListener('interest', open);
    el.addEventListener('toggle', toggle);
    window.addEventListener('keydown', escape, true);
    window.addEventListener('blur', close);
    window.addEventListener('resize', close);
    document.addEventListener('scroll', scroll, true);
    document.addEventListener('pointerdown', scroll, true);
    document.addEventListener('visibilitychange', close);
    return () => {
      el.removeEventListener('interest', open); el.removeEventListener('toggle', toggle);
      window.removeEventListener('keydown', escape, true); window.removeEventListener('blur', close);
      window.removeEventListener('resize', close); document.removeEventListener('scroll', scroll, true);
      document.removeEventListener('pointerdown', scroll, true); document.removeEventListener('visibilitychange', close);
      source.current?.style.removeProperty('anchor-name');
    };
  }, [ready]);
  return <PreviewContext.Provider value={{ id, ready, close }}>
    {children}
    {createPortal(<div id={id} ref={panel} popover="hint" role="tooltip" className="news-chart-preview">
      <div className="news-preview-head"><strong>{preview ? `${baseOf(preview.symbol)} / USD` : tr("Náhled grafu")}</strong><span>1 min</span></div>
      {preview && <MiniChart key={`${preview.symbol}:${preview.time}`} {...preview} />}
    </div>, document.body)}
  </PreviewContext.Provider>;
}
