import { useChartTime } from '../useChartTime.js';
import { useLanguage } from '../useLanguage.js';
import { tr, onLanguage, uiLocale } from '../i18n.js';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createChart, CrosshairMode, LineStyle } from 'lightweight-charts';
import { Bell, Eye, Plus, X } from 'lucide-react';
import { useData, useUi } from '../store.js';
import { loadHistory, setWatchlist, setWatchSensitivity, setWatchSound, subscribe, WATCH_LIMIT } from '../server.js';
import { baseOf, chime, fmtPct, fmtPrice } from '../format.js';
import { DEFAULT_WATCH_SOUND, WATCH_SOUNDS } from '../demo/watch-sounds.mjs';
import { decimalsOf } from '../splitSl.js';
import { themeColors } from './ChartGrid.jsx';
import { AlertLayer } from './ChartAlerts.jsx';
import { ChartLevels } from './ChartLevels.jsx';

// Watchlist window over the charts and account (the news column stays visible).
// Its mini charts exist only while it is open; this tab monitors the stocks either way.

export const WATCH_COLUMNS = { 1: 1, 2: 2, 3: 3, 4: 2, 5: 3, 6: 3, 7: 4, 8: 4, 9: 3, 10: 5 };
const HOT_MS = 15 * 60_000;
const INTERVALS = [['1', '1m'], ['5', '5m'], ['15', '15m'], ['60', '1h'], ['240', '4h'], ['D', '1D']];
let SENSITIVITY;
let SENSITIVITY_HELP;
onLanguage(() => {
  SENSITIVITY = [['sensitive', tr("Citlivé")], ['normal', tr("Normální")], ['big', tr("Jen velké pohyby")]];
  SENSITIVITY_HELP = {
    sensitive: tr("Upozorní od 1,5 % za 5 min při 2× objemu a 2,5× obvyklém pohybu akcie"),
    normal: tr("Upozorní od 2,5 % za 5 min při 3× objemu a 3× obvyklém pohybu akcie"),
    big: tr("Upozorní od 5 % za 5 min při 4× objemu a 4× obvyklém pohybu akcie"),
  };
});

/** Hot coins (pump/dump in the last 15 min); re-checks every 30 s while any are hot. */
export function useWatchHot() {
  const hot = useData((s) => s.watchlist.hot);
  const [now, setNow] = useState(Date.now());
  const any = Object.keys(hot || {}).length > 0;
  useEffect(() => {
    if (!any) return undefined;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, [any, hot]);
  return Object.fromEntries(Object.entries(hot || {}).filter(([, h]) => now - h.at < HOT_MS));
}

const VISIBLE_BARS = 120;
const EDGE_PX = 28; // right-edge strip that reveals the price axis

const MiniChart = React.memo(function MiniChart({ symbol, interval, theme }) {
  const chartTime = useChartTime();
  const boxRef = useRef(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const wrapRectRef = useRef(null);
  const seriesRef = useRef(null);
  const chartRef = useRef(null);
  const axisShown = useRef(false);
  const axisDrag = useRef(null);
  const [ready, setReady] = useState(false);
  const market = useData((s) => s.marketsBySymbol?.[symbol]);

  useEffect(() => {
    const c = createChart(boxRef.current, {
      autoSize: true,
      layout: { background: { color: 'transparent' }, fontFamily: 'Geist Mono Variable, monospace', fontSize: 10 },
      grid: { vertLines: { visible: false }, horzLines: { visible: false } },
      crosshair: { mode: CrosshairMode.Normal },
      // Hidden by default so narrow cells keep their width; the right edge reveals it on hover.
      rightPriceScale: { visible: false, borderVisible: false, scaleMargins: { top: 0.1, bottom: 0.06 } },
      timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false, rightOffset: 3 },
      localization: { locale: uiLocale },
      // Same gestures as the main charts: drag to move, wheel to zoom, drag an axis to stretch it.
      handleScale: { axisPressedMouseMove: true },
    });
    // The library otherwise assigns a series created with a hidden right axis to the left scale.
    seriesRef.current = c.addCandlestickSeries({ priceScaleId: 'right', borderVisible: false, priceLineVisible: false });
    chartRef.current = c;
    setReady(true);
    return () => {
      axisDrag.current?.abort();
      axisDrag.current = null;
      axisShown.current = false;
      setReady(false);
      c.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
  }, []);

  useEffect(() => {
    const t = themeColors();
    chartRef.current?.applyOptions({
      timeScale: { tickMarkFormatter: chartTime.tick },
      localization: { locale: uiLocale, timeFormatter: chartTime.crosshair },
      layout: { textColor: t.faint },
      crosshair: {
        vertLine: { color: t.faint, labelBackgroundColor: t.line, style: LineStyle.Dotted },
        horzLine: { color: t.faint, labelBackgroundColor: t.line, style: LineStyle.Dotted },
      },
    });
    seriesRef.current?.applyOptions({ upColor: t.long, downColor: t.short, wickUpColor: t.long, wickDownColor: t.short });
  }, [theme, uiLocale, chartTime]);

  useEffect(() => {
    if (!market?.tickSize) return;
    seriesRef.current?.applyOptions({ priceFormat: { type: 'price', precision: decimalsOf(market.tickSize), minMove: Number(market.tickSize) || 0.01 } });
  }, [market?.tickSize]);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    let loaded = false;
    setFailed(false);
    let backfilling = false;
    let hasMore = true;
    let barsList = [];
    const early = new Map();
    let frame = null;
    const pending = new Map();
    const flush = () => {
      frame = null;
      for (const bar of [...pending.values()].sort((a, b) => a.time - b.time)) {
        const last = barsList[barsList.length - 1];
        if (last && bar.time < last.time) continue;
        try { seriesRef.current?.update(bar); } catch { /* older than the last bar */ }
        if (last?.time === bar.time) barsList[barsList.length - 1] = bar;
        else barsList.push(bar);
      }
      pending.clear();
    };
    const loadOlder = () => {
      if (cancelled || !loaded || backfilling || !hasMore) return;
      const oldest = barsList[0]?.time;
      if (!oldest) return;
      backfilling = true;
      loadHistory(symbol, interval, controller.signal, { end: oldest })
        .then((older) => {
          if (cancelled || !Array.isArray(older)) return;
          const firstCur = barsList[0]?.time ?? Infinity;
          const freshOlder = older.filter((b) => b.time < firstCur);
          if (!freshOlder.length) { hasMore = false; return; }
          if (older.length < 200) hasMore = false;
          const c = chartRef.current;
          const prevRange = c?.timeScale().getVisibleLogicalRange();
          barsList = [...freshOlder, ...barsList];
          seriesRef.current?.setData(barsList);
          if (prevRange && c) {
            c.timeScale().setVisibleLogicalRange({
              from: prevRange.from + freshOlder.length,
              to: prevRange.to + freshOlder.length,
            });
          }
        })
        .catch(() => { if (!cancelled) { hasMore = false; setFailed(true); } })
        .finally(() => { backfilling = false; });
    };
    const onRange = (range) => {
      if (range && range.from < 80) loadOlder();
    };
    const ts = chartRef.current?.timeScale();
    ts?.subscribeVisibleLogicalRangeChange(onRange);
    seriesRef.current?.setData([]);
    // A dragged price axis turns auto-scale off; a new timeframe starts fitted again.
    chartRef.current?.priceScale('right').applyOptions({ autoScale: true });
    loadHistory(symbol, interval, controller.signal, { recent: 'first' })
      .then((bars) => {
        if (cancelled || !Array.isArray(bars)) return;
        const merged = new Map(bars.map((b) => [b.time, b]));
        for (const [time, bar] of early) merged.set(time, bar);
        barsList = [...merged.values()].sort((a, b) => a.time - b.time);
        if (bars.length < 200) hasMore = false;
        seriesRef.current?.setData(barsList);
        // Full history stays loaded for scrolling back; the view starts on the latest bars.
        chartRef.current?.timeScale().setVisibleLogicalRange({ from: Math.max(0, barsList.length - VISIBLE_BARS), to: barsList.length + 2 });
        loaded = true;
        if (hasMore) loadOlder();
      })
      .catch(() => { if (!cancelled) setFailed(true); });
    const off = subscribe((m) => {
      if (m.t !== 'kline' || m.symbol !== symbol || m.interval !== interval) return;
      if (!loaded) { early.set(m.bar.time, m.bar); return; }
      pending.set(m.bar.time, m.bar);
      if (frame == null) frame = requestAnimationFrame(flush);
    });
    return () => {
      cancelled = true;
      controller.abort();
      off();
      if (frame != null) cancelAnimationFrame(frame);
      try { ts?.unsubscribeVisibleLogicalRangeChange(onRange); } catch { /* disposed */ }
    };
  }, [symbol, interval, retry]);

  const axisWidth = () => axisShown.current ? chartRef.current?.priceScale('right').width() || 0 : 0;
  const showAxis = (on) => {
    if (axisShown.current === on || !chartRef.current) return;
    axisShown.current = on;
    chartRef.current.applyOptions({ rightPriceScale: { visible: on } });
  };
  const updateAxisHover = (wrap, { clientX, clientY }, fresh = false) => {
    const r = !fresh && wrapRectRef.current ? wrapRectRef.current : (wrapRectRef.current = wrap.getBoundingClientRect());
    const fromRight = r.right - clientX;
    showAxis(clientY >= r.top && clientY < r.bottom && fromRight >= 0 &&
      fromRight <= Math.max(EDGE_PX, axisWidth() + 8));
  };
  const onEdgeEnter = (e) => {
    if (!axisDrag.current && !e.buttons) updateAxisHover(e.currentTarget, e, true);
  };
  const onEdge = (e) => {
    if (!axisDrag.current && !e.buttons) updateAxisHover(e.currentTarget, e, false);
  };
  const startAxisDrag = (e) => {
    const width = axisWidth();
    if (e.pointerType !== 'mouse' || e.button !== 0 || !width || axisDrag.current ||
        !boxRef.current?.contains(e.target)) return;
    const wrap = e.currentTarget;
    const rect = wrap.getBoundingClientRect();
    wrapRectRef.current = rect;
    const y = e.clientY - rect.top;
    if (e.clientX < rect.right - width || y < 0 || y >= chartRef.current.paneSize().height) return;

    // Hiding the axis destroys the chart library's drag target. Keep it through the native mouseup.
    const drag = new AbortController();
    axisDrag.current = drag;
    const finish = (event) => {
      drag.abort();
      axisDrag.current = null;
      if (event) updateAxisHover(wrap, event, true);
      else showAxis(false);
    };
    const { signal } = drag;
    window.addEventListener('mouseup', (event) => {
      if (event.button === 0) finish(event);
    }, { signal });
    window.addEventListener('pointercancel', (event) => {
      if (event.pointerId === e.pointerId) finish();
    }, { signal });
    window.addEventListener('blur', () => finish(), { signal });
  };

  return <div className="chart-body wl-chart-wrap"
    onPointerEnter={onEdgeEnter} onPointerMove={onEdge}
    onPointerDownCapture={startAxisDrag}
    onPointerLeave={() => { wrapRectRef.current = null; if (!axisDrag.current) showAxis(false); }}>
    {failed && <button className="chart-retry" onClick={() => setRetry(n => n + 1)}>{tr("Načíst historii znovu")}</button>}
    <div className="wl-edge" aria-hidden="true" />
    <div className="chart-canvas wl-chart" ref={boxRef} tabIndex={0} role="region" aria-label={tr("Watchlist graf {0}", symbol)}
      aria-description={tr("Psaním vyhledáš akcii, která tuhle nahradí.")}
      onPointerDownCapture={(e) => { if (e.button === 0) e.currentTarget.focus({ preventScroll: true }); }}
      onKeyDown={(e) => {
        // Same as the main charts: type a stock over the chart to put it in this slot.
        if (e.defaultPrevented || e.nativeEvent.isComposing || e.repeat || e.ctrlKey || e.altKey || e.metaKey || !/^[a-z0-9]$/i.test(e.key)) return;
        e.preventDefault();
        useUi.getState().openWatchPicker(symbol, e.key);
      }} />
    {/* Alerts and horizontal lines are shared with the main charts; no trading from here. */}
    {ready && <AlertLayer key={`alerts:${symbol}`} chartRef={chartRef} seriesRef={seriesRef} boxRef={boxRef} symbol={symbol} theme={theme} />}
    {ready && <ChartLevels key={symbol} chartRef={chartRef} seriesRef={seriesRef} boxRef={boxRef} symbol={symbol} trade={false} />}
  </div>;
});

const WatchCell = React.memo(function WatchCell({ symbol, theme, hot, onOpen, onRemove }) {
  useLanguage();
  const price = useData((s) => s.prices[symbol]?.[0]);
  const change = useData((s) => s.prices[symbol]?.[1]);
  const interval = useUi((s) => s.watchIntervals?.[symbol] || s.watchInterval || '5');
  const chooseInterval = useUi((s) => s.setWatchInterval);
  return <div className={`wl-cell ${hot ? `hot ${hot.dir}` : ''}`} data-symbol={symbol}>
    <div className="wl-cell-head">
      <button type="button" className="wl-open" onClick={() => onOpen(symbol)} title={tr("Otevřít v aktivním grafu")}>
        <span className="wl-sym">{baseOf(symbol)}</span>
        <span className="wl-price">{fmtPrice(price)}</span>
        <span className={`wl-change ${change > 0 ? 'up' : change < 0 ? 'down' : ''}`}>{fmtPct(change)}</span>
      </button>
      {hot && <span className={`wl-badge ${hot.dir}`}>{hot.dir === 'up' ? '▲ PUMP' : '▼ DUMP'} {fmtPct(hot.move * 100)}</span>}
      <div className="wl-tf" role="radiogroup" aria-label={`Interval ${baseOf(symbol)}`}>
        {INTERVALS.map(([v, label]) => <button key={v} type="button" role="radio" aria-checked={interval === v}
          className={interval === v ? 'on' : ''} onClick={() => chooseInterval(symbol, v)}>{label}</button>)}
      </div>
      <button type="button" className="wl-remove" onClick={() => onRemove(symbol)} aria-label={tr("Odebrat {0} z watchlistu", baseOf(symbol))} title={tr("Odebrat z watchlistu")}><X size={13} /></button>
    </div>
    <MiniChart symbol={symbol} interval={interval} theme={theme} />
  </div>;
});

/** Chime of watchlist alerts; choosing one plays it. Used in the window and in Settings. */
export function WatchSoundSelect({ className = 'wl-sound' }) {
  const value = useUi((s) => s.watchSound) || DEFAULT_WATCH_SOUND;
  return <label className={className} title={tr("Zvuk upozornění z watchlistu (vybráním si ho přehraješ)")}>
    <Bell size={13} aria-hidden="true" />
    <select aria-label={tr("Zvuk upozornění z watchlistu")} value={value}
      onChange={(e) => { setWatchSound(e.target.value); chime(e.target.value, 'up'); }}>
      {WATCH_SOUNDS.map((s) => <option key={s.id} value={s.id}>{tr(s.name)}</option>)}
    </select>
  </label>;
}

/** Compact top-bar toggle for the phone layout (the desktop top bar has its own Watchlist button). */
export function WatchButton() {
  const open = useUi((s) => s.watchOpen);
  const setOpen = useUi((s) => s.setWatchOpen);
  const count = useData((s) => s.watchlist.symbols.length);
  const hot = Object.values(useWatchHot()).sort((a, b) => b.at - a.at)[0];
  return (
    <button type="button" className={`watch-button ${open ? 'on' : ''}`} aria-label="Watchlist" aria-expanded={open} aria-controls={open ? 'watchlist' : undefined} onClick={() => setOpen(!open)}>
      <Eye size={15} /><span className="watch-label">Watchlist</span>{count > 0 && <span className="watch-count">{count}</span>}
      {hot && <span className={`watch-dot ${hot.dir}`} aria-label={tr("Neobvyklý pohyb")} />}
    </button>
  );
}

export function WatchlistOverlay({ onSelect }) {
  const open = useUi((s) => s.watchOpen);
  const setOpen = useUi((s) => s.setWatchOpen);
  const theme = useUi((s) => s.theme);
  const showOnActive = useUi((s) => s.showOnActive);
  const openWatchPicker = useUi((s) => s.openWatchPicker);
  const { symbols, sensitivity } = useData((s) => s.watchlist);
  const hot = useWatchHot();
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape' || useUi.getState().picker !== null || e.defaultPrevented) return;
      // Esc first closes a chart menu, the line tool or the line editor inside the window.
      if (document.querySelector('.wl-overlay .chart-menu, .wl-overlay .level-tool[aria-pressed=true], dialog[open]')) return;
      setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    rootRef.current?.focus({ preventScroll: true });
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  const openOnChart = useCallback((symbol) => { showOnActive(symbol); onSelect?.(); setOpen(false); }, [showOnActive, onSelect, setOpen]);
  const remove = useCallback((symbol) => setWatchlist(useData.getState().watchlist.symbols.filter((s) => s !== symbol)), []);

  if (!open) return null;
  const cols = WATCH_COLUMNS[symbols.length] || 1;

  return <section id="watchlist" className="wl-overlay" ref={rootRef} tabIndex={-1} role="dialog" aria-modal="false" aria-label="Watchlist">
    <header className="wl-head">
      <Eye size={15} className="wl-icon" />
      <span className="wl-title">Watchlist</span>
      <span className="wl-count">{symbols.length}/{WATCH_LIMIT}</span>
      {symbols.length < WATCH_LIMIT && <button type="button" className="wl-add" onClick={() => openWatchPicker()}><Plus size={13} /> {tr("Přidat akcii")}</button>}
      <div className="wl-spacer" />
      <WatchSoundSelect />
      <div className="wl-seg" role="radiogroup" aria-label={tr("Citlivost upozornění")}>
        {SENSITIVITY.map(([v, label]) => <button key={v} type="button" role="radio" aria-checked={sensitivity === v}
          className={sensitivity === v ? 'on' : ''} title={SENSITIVITY_HELP[v]} onClick={() => setWatchSensitivity(v)}>{label}</button>)}
      </div>
      <button type="button" className="wl-close" onClick={() => setOpen(false)} aria-label={tr("Zavřít watchlist")} title={tr("Zavřít (Esc)")}><X size={15} /></button>
    </header>
    {symbols.length === 0
      ? <div className="wl-empty">
          <p>{tr("Watchlist je zatím prázdný.")}</p>
          <p>{tr("Přidej až {0} akcií tlačítkem", WATCH_LIMIT)} <b>{tr("Přidat akcii")}</b> {tr("nebo hvězdičkou vedle názvu akcie v grafu. Demo je pak hlídá i se zavřeným oknem a při neobvyklém růstu nebo pádu napíše do zpráv.")}</p>
          <button type="button" className="wl-add big" onClick={() => openWatchPicker()}><Plus size={14} /> {tr("Přidat akcii")}</button>
        </div>
      : <div className="wl-grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, '--watch-columns': cols }}>
          {symbols.map((s) => <WatchCell key={s} symbol={s} theme={theme} hot={hot[s]} onOpen={openOnChart} onRemove={remove} />)}
        </div>}
  </section>;
}
