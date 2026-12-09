import React, { useEffect, useRef, useState } from 'react';
import { createChart, CrosshairMode } from 'lightweight-charts';
import { Eye, Plus, X } from 'lucide-react';
import { useData, useUi } from '../store.js';
import { setWatchlist, setWatchSensitivity, subscribe, loadHistory } from '../server.js';
import { baseOf, fmtPct, fmtPrice } from '../format.js';
import { decimalsOf } from '../splitSl.js';
import { themeColors } from './ChartGrid.jsx';
import { WATCH_HOT_MS } from '../demo/watchlist.mjs';

// Watchlist window over the charts and account (the news column stays visible).
// Minicharts exist only while open. The browser monitors selected markets either way.

const WATCH_COLUMNS = { 1: 1, 2: 2, 3: 3, 4: 2, 5: 3, 6: 3, 7: 4, 8: 4 };
const INTERVALS = [['1', '1m'], ['5', '5m'], ['15', '15m'], ['60', '1h']];
const SENSITIVITY = [['sensitive', 'Citlivé'], ['normal', 'Normální'], ['big', 'Jen velké pohyby']];
const SENSITIVITY_HELP = {
  sensitive: 'Upozorní od 1,5 % za 5 min při 2× objemu a 2,5× obvyklém pohybu akcie',
  normal: 'Upozorní od 2,5 % za 5 min při 3× objemu a 3× obvyklém pohybu akcie',
  big: 'Upozorní od 5 % za 5 min při 4× objemu a 4× obvyklém pohybu akcie',
};

/** Hot coins (pump/dump in the last 15 min); re-checks every 30 s while any are hot. */
function useWatchHot() {
  const hot = useData((s) => s.watchHot);
  const [now, setNow] = useState(Date.now());
  const any = Object.keys(hot || {}).length > 0;
  useEffect(() => {
    if (!any) return undefined;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, [any, hot]);
  return Object.fromEntries(Object.entries(hot || {}).filter(([, h]) => now - h.at < WATCH_HOT_MS));
}

export function WatchButton() {
  const open = useUi(s => s.watchOpen);
  const setOpen = useUi(s => s.setWatchOpen);
  const count = useUi(s => s.watchlist.symbols.length);
  const hot = Object.values(useWatchHot()).sort((a, b) => b.at - a.at)[0];
  return (
    <button type="button" className={`watch-button ${open ? 'on' : ''}`} aria-label="Watchlist" aria-expanded={open} aria-controls={open ? 'watchlist' : undefined} onClick={() => setOpen(!open)}>
      <Eye size={15} /><span className="watch-label">Watchlist</span>{count > 0 && <span className="watch-count">{count}</span>}
      {hot && <span className={`watch-dot ${hot.dir}`} aria-label="Neobvyklý pohyb" />}
    </button>
  );
}

function MiniChart({ symbol, interval, theme }) {
  const boxRef = useRef(null);
  const seriesRef = useRef(null);
  const chartRef = useRef(null);
  const market = useData((s) => s.marketsBySymbol?.[symbol]);
  const [status, setStatus] = useState('loading');

  useEffect(() => {
    const c = createChart(boxRef.current, {
      autoSize: true,
      layout: { background: { color: 'transparent' }, fontFamily: 'Geist Mono Variable, monospace', fontSize: 10 },
      grid: { vertLines: { visible: false }, horzLines: { visible: false } },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.1, bottom: 0.06 } },
      timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false, rightOffset: 3 },
      localization: { locale: 'cs-CZ' },
      handleScroll: false,
      handleScale: false,
    });
    seriesRef.current = c.addCandlestickSeries({ borderVisible: false, priceLineVisible: false });
    chartRef.current = c;
    return () => { c.remove(); chartRef.current = null; seriesRef.current = null; };
  }, []);

  useEffect(() => {
    const t = themeColors();
    chartRef.current?.applyOptions({ layout: { textColor: t.faint } });
    seriesRef.current?.applyOptions({ upColor: t.long, downColor: t.short, wickUpColor: t.long, wickDownColor: t.short });
  }, [theme]);

  useEffect(() => {
    if (!market?.tickSize) return;
    seriesRef.current?.applyOptions({ priceFormat: { type: 'price', precision: decimalsOf(market.tickSize), minMove: Number(market.tickSize) || 0.01 } });
  }, [market?.tickSize]);

  useEffect(() => {
    const controller = new AbortController();
    let loaded = false;
    const early = new Map();
    let frame = null;
    const pending = new Map();
    const flush = () => {
      frame = null;
      for (const bar of [...pending.values()].sort((a, b) => a.time - b.time)) {
        try { seriesRef.current?.update(bar); } catch { /* older than the last bar */ }
      }
      pending.clear();
    };
    seriesRef.current?.setData([]);
    setStatus('loading');
    loadHistory(symbol, interval, controller.signal)
      .then((bars) => {
        if (controller.signal.aborted) return;
        const merged = new Map(bars.slice(-120).map((b) => [b.time, b]));
        for (const [time, bar] of early) merged.set(time, bar);
        seriesRef.current?.setData([...merged.values()].sort((a, b) => a.time - b.time));
        chartRef.current?.timeScale().fitContent();
        loaded = true;
        setStatus('ready');
      })
      .catch(() => { if (!controller.signal.aborted) setStatus('error'); });
    const off = subscribe((m) => {
      if (m.t !== 'kline' || m.symbol !== symbol || m.interval !== interval) return;
      if (!loaded) {
        if (early.size >= 120) early.delete(early.keys().next().value);
        early.set(m.bar.time, m.bar);
        return;
      }
      pending.set(m.bar.time, m.bar);
      if (frame == null) frame = requestAnimationFrame(flush);
    });
    return () => { controller.abort(); off(); if (frame != null) cancelAnimationFrame(frame); };
  }, [symbol, interval]);

  return <><div className="wl-chart" ref={boxRef} aria-label={`Svíčkový graf ${symbol}`} />{status !== 'ready' && <span className="wl-chart-status">{status === 'loading' ? 'Načítám graf…' : 'Historie nedostupná'}</span>}</>;
}

function WatchCell({ symbol, interval, theme, hot, onOpen, onRemove }) {
  const price = useData((s) => s.prices[symbol]?.[0]);
  const change = useData((s) => s.prices[symbol]?.[1]);
  const down = useRef(null);
  return <div className={`wl-cell ${hot ? `hot ${hot.dir}` : ''}`} data-symbol={symbol}>
    <div className="wl-cell-head">
      <button type="button" className="wl-open" onClick={() => onOpen(symbol)} title="Otevřít v aktivním grafu">
        <span className="wl-sym">{baseOf(symbol)}</span>
        <span className="wl-price">{fmtPrice(price)}</span>
        <span className={`wl-change ${change > 0 ? 'up' : change < 0 ? 'down' : ''}`}>{fmtPct(change)}</span>
      </button>
      {hot && <span className={`wl-badge ${hot.dir}`}>{hot.dir === 'up' ? '▲' : '▼'} {fmtPct(hot.move * 100)}</span>}
      <button type="button" className="wl-remove" onClick={() => onRemove(symbol)} aria-label={`Odebrat ${baseOf(symbol)} z watchlistu`} title="Odebrat z watchlistu"><X size={13} /></button>
    </div>
    <div
      className="wl-chart-wrap"
      onPointerDown={(e) => { down.current = { x: e.clientX, y: e.clientY }; }}
      onClick={(e) => {
        const d = down.current;
        if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) onOpen(symbol);
      }}
      title="Kliknutím otevřeš v aktivním grafu"
    >
      <MiniChart symbol={symbol} interval={interval} theme={theme} />
    </div>
  </div>;
}

export function WatchlistOverlay({ onSelect }) {
  const open = useUi((s) => s.watchOpen);
  const setOpen = useUi((s) => s.setWatchOpen);
  const interval = useUi((s) => s.watchInterval);
  const setPref = useUi((s) => s.setPref);
  const theme = useUi((s) => s.theme);
  const showOnActive = useUi((s) => s.showOnActive);
  const openWatchPicker = useUi((s) => s.openWatchPicker);
  const { symbols, sensitivity } = useUi((s) => s.watchlist);
  const hot = useWatchHot();
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const trigger = document.activeElement;
    const onKey = (e) => {
      if (e.key !== 'Escape' || useUi.getState().picker !== null || e.defaultPrevented) return;
      setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    rootRef.current?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener('keydown', onKey);
      if (trigger instanceof HTMLElement && trigger.matches('.watch-button')) trigger.focus({ preventScroll: true });
    };
  }, [open, setOpen]);

  if (!open) return null;
  const cols = WATCH_COLUMNS[symbols.length] || 1;
  const openOnChart = (symbol) => { showOnActive(symbol); onSelect?.(); setOpen(false); };
  const remove = (symbol) => setWatchlist(symbols.filter((s) => s !== symbol));

  return <section id="watchlist" className="wl-overlay" ref={rootRef} tabIndex={-1} role="dialog" aria-modal="false" aria-label="Watchlist">
    <header className="wl-head">
      <Eye size={15} className="wl-icon" />
      <span className="wl-title">Watchlist</span>
      <span className="wl-count">{symbols.length}/8</span>
      {symbols.length < 8 && <button type="button" className="wl-add" onClick={openWatchPicker}><Plus size={13} /> Přidat akcii</button>}
      <div className="wl-spacer" />
      <div className="wl-seg" role="radiogroup" aria-label="Citlivost upozornění">
        {SENSITIVITY.map(([v, label]) => <button key={v} type="button" role="radio" aria-checked={sensitivity === v}
          className={sensitivity === v ? 'on' : ''} title={SENSITIVITY_HELP[v]} onClick={() => setWatchSensitivity(v)}>{label}</button>)}
      </div>
      <div className="wl-seg" role="radiogroup" aria-label="Interval grafů">
        {INTERVALS.map(([v, label]) => <button key={v} type="button" role="radio" aria-checked={interval === v}
          className={interval === v ? 'on' : ''} onClick={() => setPref({ watchInterval: v })}>{label}</button>)}
      </div>
      <button type="button" className="wl-close" onClick={() => setOpen(false)} aria-label="Zavřít watchlist" title="Zavřít (Esc)"><X size={15} /></button>
    </header>
    {symbols.length === 0
      ? <div className="wl-empty">
          <p>Watchlist je zatím prázdný.</p>
          <p>Přidej až 8 akcií tlačítkem <b>Přidat akcii</b> nebo hvězdičkou vedle názvu akcie v grafu. Terminál je pak hlídá v otevřené kartě i se zavřeným watchlistem a při neobvyklém růstu nebo pádu napíše do zpráv.</p>
          <button type="button" className="wl-add big" onClick={openWatchPicker}><Plus size={14} /> Přidat akcii</button>
        </div>
      : <div className="wl-grid" style={{ '--watch-columns': cols }}>
          {symbols.map((s) => <WatchCell key={s} symbol={s} interval={interval} theme={theme} hot={hot[s]} onOpen={openOnChart} onRemove={remove} />)}
        </div>}
  </section>;
}
