import { useChartTime } from '../useChartTime.js';
import { tr, onLanguage, uiLocale } from '../i18n.js';
import React, { useEffect, useRef, useState } from 'react';
import { createChart, CrosshairMode, LineStyle, LineType } from 'lightweight-charts';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { Panel, PanelGroup } from 'react-resizable-panels';
import { BarChart2, Check, ChevronDown, Maximize2, Minimize2, Star } from 'lucide-react';
import { ResizeHandle } from './ResizeHandle.jsx';
import { PositionLayer } from './ChartPosition.jsx';
import { AlertLayer } from './ChartAlerts.jsx';
import { ChartLevels } from './ChartLevels.jsx';
import { ChartRuler } from './ChartRuler.jsx';
import { ChartLimitEntry } from './ChartLimitEntry.jsx';
import { ChartLimitOrders } from './ChartLimitOrders.jsx';
import { TradeGroup } from './TradeGroup.jsx';
import { ChartFunding } from './ChartFunding.jsx';
import { useData, useUi } from '../store.js';
import { subscribe, loadHistory, toggleWatch, WATCH_LIMIT } from '../server.js';
import { baseOf, fmtPct, fmtPrice } from '../format.js';
import { roundToTick } from '../splitSl.js';

import { ChartNews } from './ChartNews.jsx';
import { orderFeedback } from '../order-feedback.js';

function ChartOrderStatus({ symbol }) {
  const order = useData(s => s.chartOrders[symbol]);
  const [hidden, setHidden] = useState(null);
  useEffect(() => {
    if (!order || ['sending', 'accepted', 'unknown', 'partial-unknown', 'partial-open'].includes(order.phase)) return;
    const t = setTimeout(() => setHidden(order), 7000);
    return () => clearTimeout(t);
  }, [order]);
  if (!order || order === hidden) return null;
  const { label, detail, tone, name } = orderFeedback(order);
  return <div className={`chart-outcome ${tone}`} role="status" title={detail}>
    <span>{name} · {label}{order.filledQty > 0 ? ` · ${order.filledQty}/${order.orderQty || order.qty}` : ''}</span>
    {order.phase !== 'sending' && <button aria-label={tr("Skrýt stav příkazu")} onClick={() => setHidden(order)}>×</button>}
  </div>;
}

function ChartQuote({ symbol }) {
  const price = useData((s) => s.prices[symbol]?.[0]);
  const change = useData((s) => s.prices[symbol]?.[1]);
  const age = useData(s => s.metrics.quoteAge?.[symbol]);
  const connected = useData(s => s.connected);
  const actual = useData(s => s.positions.find(p => p.symbol === symbol)?.leverage);
  const target = useData(s => Math.min(s.settings.leverage, s.marketsBySymbol?.[symbol]?.maxLeverage ?? Infinity));
  const stale = !connected || age == null || age > 10000;
  const freshness = !connected ? tr("Odpojeno") : age == null ? tr("Čekám na cenu") : tr("Stáří ceny při kontrole {0} s", (age / 1000).toFixed(1));
  const detail = tr("{0} · {1}Cílová páka pro vstup {2}×", freshness, actual ? tr("Páka pozice") + ' ' + actual + '× · ' : tr("Virtuální účet ·") + ' ', target);
  return <>
    <span className={`chart-price${stale ? ' stale' : ''}`} title={detail} aria-label={stale ? `${fmtPrice(price)} · ${freshness}` : undefined}>{fmtPrice(price)}</span>
    <span className={`chart-change ${change > 0 ? 'up' : change < 0 ? 'down' : ''}`}>{fmtPct(change)}</span>
  </>;
}

function WatchStar({ symbol }) {
  const watched = useData((s) => s.watchlist.symbols.includes(symbol));
  const full = useData((s) => s.watchlist.symbols.length >= WATCH_LIMIT);
  const label = watched ? tr("Odebrat z watchlistu") : full ? tr("Watchlist je plný") : tr("Přidat do watchlistu");
  return <button type="button" className={`icon-button watch-star ${watched ? 'on' : ''}`} aria-label={label} title={label}
    aria-pressed={watched} disabled={!watched && full} onClick={() => toggleWatch(symbol)}>
    <Star size={14} fill={watched ? 'currentColor' : 'none'} />
  </button>;
}


// Hyperliquid candle snapshots start at one minute; the live terminal's 1s/5s charts are built from its own trade stream.
const INTERVALS = [
  ['1', '1m'],
  ['5', '5m'],
  ['15', '15m'],
  ['60', '1h'],
  ['240', '4h'],
  ['D', '1D'],
];
const INTERVAL_SEC = { s1: 1, s5: 5, 1: 60, 3: 180, 5: 300, 15: 900, 60: 3600, 240: 14400, D: 86400 };

const decimalsOf = (step) => {
  const s = String(step || '');
  const i = s.indexOf('.');
  return i < 0 ? 0 : s.replace(/0+$/, '').length - i - 1;
};

const alpha = (hex, a) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
};
let VOLUME_MODES;
onLanguage(() => {
  VOLUME_MODES = [
    ['off', tr("Bez volume")],
    ['bars', tr("Sloupce (po svíčkách)")],
    ['area', tr("Plocha (plynulá)")],
  ];
});
// Volume lives in the bottom strip; candles keep the space above it.
const VOL_MARGINS = { top: 0.84, bottom: 0 };
const PRICE_MARGINS = { on: { top: 0.1, bottom: 0.2 }, off: { top: 0.12, bottom: 0.08 } };
// Short-lived previews keep recently visited charts & timeframes instant while fresh bars merge in.
const historyCache = new Map();
// Demo candles are polled every 10 s, so a cached preview older than that is refreshed straight away.
const HISTORY_PREVIEW_MS = 5 * 60_000;
const HISTORY_PREVIEW_LIMIT = 40;
const HISTORY_CACHE_MAX_BARS = 6000;
const BACKFILL_EDGE_BARS = 80;

/** Volume as coloured bars (per candle) or a smooth filled area, in its own hidden scale at the bottom. */
/** Actual trade volume supplied with the venue's candle snapshots (contract units). */
const barVolume = (bar) => bar.volume || 0;
function volumePoint(bar, mode, t, source) {
  const value = barVolume(bar, source);
  if (mode === 'bars') return { time: bar.time, value, color: alpha(bar.close >= bar.open ? t.long : t.short, 0.32) };
  return { time: bar.time, value };
}
function VolumeMenu({ value, onChange, source, onSource }) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button className={`vol-toggle ${value !== 'off' ? 'on' : ''}`} aria-label="Volume" title="Volume">
          <BarChart2 size={13} />
          Vol
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="menu" align="end" sideOffset={6}>
          <DropdownMenu.Label className="menu-label">Volume</DropdownMenu.Label>
          {VOLUME_MODES.map(([v, label]) => (
            <DropdownMenu.Item key={v} className="menu-item" onSelect={() => onChange(v)}>
              {label}
              {value === v && <Check size={14} className="menu-check" />}
            </DropdownMenu.Item>
          ))}
          <DropdownMenu.Separator className="menu-sep" />
          <DropdownMenu.Label className="menu-label">{tr("Objem kontraktů")}</DropdownMenu.Label>
          {[
            ['hyperliquid', 'Hyperliquid · trade[XYZ]'],
          ].map(([v, label]) => (
            <DropdownMenu.Item key={v} className="menu-item" onSelect={() => onSource(v)}>
              {label}
              {source === v && <Check size={14} className="menu-check" />}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function themeColors() {
  const css = getComputedStyle(document.documentElement);
  const v = (name) => css.getPropertyValue(name).trim();
  return {
    surface: v('--surface'),
    text: v('--muted'),
    faint: v('--faint'),
    line: v('--line'),
    long: v('--long'),
    short: v('--short'),
    accent: v('--accent'),
  };
}

export function ChartPane({ index, visible = true }) {
  const chartTime = useChartTime();
  const [expanded, setExpanded] = useState(false);
  const paneRef = useRef(null);
  const expandButtonRef = useRef(null);
  useEffect(() => {
    if (!expanded) return;
    // Keep chart instances and panel sizes intact. Only the selected pane grows;
    // background controls must also leave the keyboard/accessibility navigation.
    const background = [];
    let node = paneRef.current;
    while (node?.parentElement && node !== document.body) {
      for (const sibling of node.parentElement.children) {
        if (sibling !== node && sibling instanceof HTMLElement && !sibling.inert) {
          sibling.inert = true;
          background.push(sibling);
        }
      }
      node = node.parentElement;
    }
    const escape = (event) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      // Menus and editors close first; another Escape returns to the layout.
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) return;
      setExpanded(false);
    };
    window.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('keydown', escape);
      for (const element of background) element.inert = false;
      expandButtonRef.current?.focus({ preventScroll: true });
    };
  }, [expanded]);
  const chart = useUi((s) => s.charts[index]);
  const isActive = useUi((s) => s.active === index);
  const theme = useUi((s) => s.theme);
  const setChart = useUi((s) => s.setChart);
  const setActive = useUi((s) => s.setActive);
  const openPicker = useUi((s) => s.openPicker);
  const volume = useUi((s) => s.volume) || 'area';
  const volSource = useUi((s) => s.volSource) || 'hyperliquid';
  const volSourceRef = useRef(volSource);
  volSourceRef.current = volSource;
  const setPref = useUi((s) => s.setPref);
  const { symbol, interval } = chart;
  const previousSymbol = useRef(symbol);
  useEffect(() => {
    if (previousSymbol.current === symbol) return;
    previousSymbol.current = symbol;
    if (useUi.getState().chartEffects && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      paneRef.current?.querySelector('.symbol-base')?.animate([{color:'var(--accent)'},{color:'var(--text)'}], {duration:180});
    }
  }, [symbol]);

  const market = useData((s) => s.marketsBySymbol?.[symbol]);
  const selectHeadlines = React.useMemo(() => {
    let source, relevant = [];
    return ({ news }) => {
      if (news === source) return relevant;
      source = news;
      const next = news.filter(n => n.symbols?.includes(symbol));
      if (next.length !== relevant.length || next.some((item, i) => item !== relevant[i])) relevant = next;
      return relevant;
    };
  }, [symbol]);
  const news = useData(selectHeadlines);
  const boxRef = useRef(null);
  const chartRef = useRef(null);
  const seriesRef = useRef(null);
  const volRef = useRef(null); // volume series (bars or area), null when off
  const barsRef = useRef([]); // loaded bars, so the volume can be redrawn when its style changes
  const plottedKey = useRef(null);
  const colorsRef = useRef(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [reload, setReload] = useState(0);
  const [ready, setReady] = useState(false); // chart exists -> overlays may use it
  const [limitEntry, setLimitEntry] = useState(null);
  const limitPress = useRef(null);

  useEffect(() => {
    setLimitEntry(null);
    limitPress.current = null;
  }, [symbol, interval]);

  const handleChartKey = (event) => {
    if (event.defaultPrevented || event.nativeEvent.isComposing || event.repeat ||
        event.ctrlKey || event.altKey || event.metaKey || !/^[a-z0-9]$/i.test(event.key)) return;
    event.preventDefault();
    openPicker(index, event.key);
  };

  const handleChartPress = (event) => {
    limitPress.current = null;
    if (event.button !== 0 || event.pointerType !== 'mouse') return;
    event.currentTarget.focus({ preventScroll: true });
    if (!event.ctrlKey || event.altKey || event.metaKey || event.shiftKey ||
        !chartRef.current || plottedKey.current !== `${symbol}:${interval}` ||
        !barsRef.current.length || !market?.tickSize) return;
    const { left, top } = event.currentTarget.getBoundingClientRect();
    const { width, height } = chartRef.current.paneSize();
    const x = event.clientX - left;
    const y = event.clientY - top;
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const price = roundToTick(seriesRef.current.coordinateToPrice(y), market.tickSize);
    if (!(price > 0)) return;
    // Suppress the chart library's mouse gesture when reserving this click for the order form.
    event.preventDefault();
    setActive(index);
    limitPress.current = { price, tickSize: market.tickSize, symbol, interval, x: event.clientX, y: event.clientY };
  };

  const cancelLimitPress = () => { limitPress.current = null; };
  const movedFromPress = (event) => {
    const start = limitPress.current;
    return start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5;
  };
  const handleChartClick = (event) => {
    const entry = limitPress.current;
    const dragged = movedFromPress(event);
    cancelLimitPress();
    if (entry?.symbol === symbol && entry.interval === interval && !dragged && event.ctrlKey &&
        !event.altKey && !event.metaKey && !event.shiftKey && event.button === 0) setLimitEntry(entry);
  };

  useEffect(() => {
    const c = createChart(boxRef.current, {
      autoSize: true,
      layout: { background: { color: 'transparent' }, fontFamily: 'Geist Mono Variable, monospace', fontSize: 11 },
      grid: { vertLines: { visible: false }, horzLines: { visible: false } },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.12, bottom: 0.08 } },
      timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false, rightOffset: 6 },
      localization: { locale: uiLocale },
      handleScale: { axisPressedMouseMove: true },
    });
    seriesRef.current = c.addCandlestickSeries({ borderVisible: false });
    chartRef.current = c;
    setReady(true);
    return () => {
      setReady(false);
      c.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
  }, []);

  // Theme colours come from CSS tokens.
  useEffect(() => {
    const t = themeColors();
    colorsRef.current = t;
    chartRef.current.applyOptions({
      timeScale: { tickMarkFormatter: chartTime.tick },
      localization: { locale: uiLocale, timeFormatter: chartTime.crosshair },
      layout: { textColor: t.text },
      crosshair: {
        vertLine: { color: t.faint, labelBackgroundColor: t.line, style: LineStyle.Dotted },
        horzLine: { color: t.faint, labelBackgroundColor: t.line, style: LineStyle.Dotted },
      },
    });
    seriesRef.current.applyOptions({
      upColor: t.long,
      downColor: t.short,
      wickUpColor: t.long,
      wickDownColor: t.short,
      priceLineColor: t.faint,
    });
  }, [theme, uiLocale, chartTime]);

  useEffect(() => {
    seriesRef.current.applyOptions({
      priceFormat: { type: 'price', precision: decimalsOf(market?.tickSize), minMove: Number(market?.tickSize) || 0.01 },
    });
  }, [market?.tickSize]);

  // Volume: created/removed when the style or theme changes; data comes from barsRef.
  const drawVolume = () => {
    const v = volRef.current;
    if (!v) return;
    const t = colorsRef.current;
    v.setData(barsRef.current.map((b) => volumePoint(b, v.mode, t, volSourceRef.current)));
  };
  useEffect(() => {
    const c = chartRef.current;
    if (volRef.current) {
      c.removeSeries(volRef.current);
      volRef.current = null;
    }
    c.priceScale('right').applyOptions({ scaleMargins: PRICE_MARGINS[volume === 'off' ? 'off' : 'on'] });
    if (volume === 'off') return;
    const t = colorsRef.current;
    const common = { priceScaleId: 'vol', priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false };
    const s =
      volume === 'bars'
        ? c.addHistogramSeries({ ...common, base: 0 })
        : c.addAreaSeries({
            ...common,
            lineType: LineType.Curved,
            lineWidth: 1,
            lineColor: alpha(t.text, 0.45),
            topColor: alpha(t.text, 0.22),
            bottomColor: alpha(t.text, 0.02),
            crosshairMarkerVisible: false,
          });
    c.priceScale('vol').applyOptions({ scaleMargins: VOL_MARGINS, visible: false });
    s.mode = volume;
    volRef.current = s;
    drawVolume();
  }, [volume, theme]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(drawVolume, [volSource]); // eslint-disable-line react-hooks/exhaustive-deps

  // Mobile charts stay mounted while hidden. Follow the newest candle only after
  // auto-size has measured the newly visible pane, rather than a zero-width box.
  useEffect(() => {
    if (!visible) return;
    let frame=requestAnimationFrame(()=>{
      frame=requestAnimationFrame(()=>chartRef.current?.timeScale().scrollToRealTime());
    });
    return ()=>cancelAnimationFrame(frame);
  }, [visible]);

  // History from the public candle API (2,000 bars upfront + seamless scroll-back backfill), then polled candle updates.
  useEffect(() => {
    let cancelled = false;
    let historyLoading = true;
    let backfilling = false;
    let hasMore = true;
    let frame = null;
    const controller = new AbortController();
    const received = new Map();
    const pending = new Map();
    const cacheKey = `${symbol}:${interval}`;
    plottedKey.current = cacheKey;
    const cached = historyCache.get(cacheKey);
    const preview = cached && Date.now() - cached.at < HISTORY_PREVIEW_MS ? cached.bars.slice() : [];
    setLoading(preview.length === 0);
    setLoadError(false);
    barsRef.current = preview;
    seriesRef.current.setData(preview);
    drawVolume();
    const secondsChart = interval.startsWith('s');
    chartRef.current.applyOptions({ timeScale: { secondsVisible: secondsChart, barSpacing: secondsChart ? 5 : 6 } });
    // A previous instrument's price range can hide the new candles. Fit again on a symbol or interval change.
    const fitNewCoin = () => {
      const c = chartRef.current;
      if (!c) return;
      c.priceScale('right').applyOptions({ autoScale: true });
      try {
        c.priceScale('vol').applyOptions({ autoScale: true });
      } catch {
        /* volume off – no such scale */
      }
      c.timeScale().scrollToRealTime();
    };
    fitNewCoin();
    const flush = () => {
      frame = null;
      for (const bar of [...pending.values()].sort((a, b) => a.time - b.time)) {
        const list = barsRef.current;
        const last = list[list.length - 1];
        if (last && bar.time < last.time) continue;
        seriesRef.current.update(bar);
        if (last?.time === bar.time) list[list.length - 1] = bar;
        else list.push(bar);
        const v = volRef.current;
        if (v) v.update(volumePoint(bar, v.mode, colorsRef.current, volSourceRef.current));
      }
      pending.clear();
    };
    const loadOlder = () => {
      if (cancelled || historyLoading || backfilling || !hasMore) return;
      const oldest = barsRef.current[0]?.time;
      if (!oldest) return;
      backfilling = true;
      loadHistory(symbol, interval, controller.signal, { end: oldest })
        .then((older) => {
          if (cancelled || !Array.isArray(older)) return;
          const cur = barsRef.current;
          const firstCurTime = cur[0]?.time ?? Infinity;
          const freshOlder = older.filter((b) => b.time < firstCurTime);
          if (!freshOlder.length) {
            hasMore = false;
            return;
          }
          if (older.length < 200) hasMore = false;
          const c = chartRef.current;
          const prevRange = c?.timeScale().getVisibleLogicalRange();
          const combined = [...freshOlder, ...cur];
          barsRef.current = combined;
          seriesRef.current?.setData(combined);
          drawVolume();
          if (prevRange && c) {
            c.timeScale().setVisibleLogicalRange({
              from: prevRange.from + freshOlder.length,
              to: prevRange.to + freshOlder.length,
            });
          }
        })
        .catch(() => { if (!cancelled) { hasMore = false; setLoadError(true); } })
        .finally(() => {
          backfilling = false;
        });
    };
    const onRangeChange = (range) => {
      if (range && range.from < BACKFILL_EDGE_BARS) loadOlder();
    };
    const ts = chartRef.current?.timeScale();
    if (hasMore) ts?.subscribeVisibleLogicalRangeChange(onRangeChange);
    loadHistory(symbol, interval, controller.signal, { recent: 'first' })
      .then((bars) => {
        if (cancelled) return;
        if (!Array.isArray(bars)) throw new Error('Invalid history response');
        const hadPreview = preview.length > 0;
        const c = chartRef.current;
        const prevRange = hadPreview ? c?.timeScale().getVisibleLogicalRange() : null;
        const firstPrevTime = barsRef.current[0]?.time;
        const merged = new Map(barsRef.current.map((bar) => [bar.time, bar]));
        for (const bar of bars) merged.set(bar.time, bar);
        // Live messages received during the request are newer than its snapshot.
        for (const [time, bar] of received) merged.set(time, bar);
        const combined = [...merged.values()].sort((a, b) => a.time - b.time);
        if (bars.length < 200) hasMore = false;
        historyLoading = false;
        received.clear();
        pending.clear();
        barsRef.current = combined;
        seriesRef.current.setData(combined);
        drawVolume();
        if (hasMore && (combined.length < 2000 || reload > 0)) loadOlder();
        if (hadPreview && prevRange && c) {
          let addedLeft = 0;
          if (firstPrevTime != null) {
            for (const b of combined) {
              if (b.time < firstPrevTime) addedLeft++;
              else break;
            }
          }
          if (addedLeft > 0) {
            c.timeScale().setVisibleLogicalRange({ from: prevRange.from + addedLeft, to: prevRange.to + addedLeft });
          }
        } else {
          fitNewCoin();
        }
      })
      .catch(() => {
        if (!cancelled && !barsRef.current.length) setLoadError(true);
      })
      .finally(() => {
        historyLoading = false;
        received.clear();
        if (!cancelled) setLoading(false);
      });
    const off = subscribe((m) => {
      if (m.t === 'historyStatus' && m.symbol === symbol && m.interval === interval) { if (!barsRef.current.length) setLoadError(!m.ok); return; }
      if (m.t !== 'kline' || m.symbol !== symbol || m.interval !== interval) return;
      if (historyLoading) received.set(m.bar.time, m.bar);
      pending.set(m.bar.time, m.bar);
      if (frame == null) frame = requestAnimationFrame(flush);
    });
    return () => {
      cancelled = true;
      controller.abort();
      if (frame != null) cancelAnimationFrame(frame);
      try { ts?.unsubscribeVisibleLogicalRangeChange(onRangeChange); } catch { /* disposed */ }
      // Include updates waiting for the next paint in the cached preview.
      const merged = new Map(barsRef.current.map((bar) => [bar.time, bar]));
      for (const [time, bar] of pending) merged.set(time, bar);
      if (merged.size) {
        historyCache.delete(cacheKey);
        historyCache.set(cacheKey, { at: Date.now(), bars: [...merged.values()].sort((a, b) => a.time - b.time).slice(-HISTORY_CACHE_MAX_BARS) });
        if (historyCache.size > HISTORY_PREVIEW_LIMIT) historyCache.delete(historyCache.keys().next().value);
      }
      off();
    };
  }, [symbol, interval, reload]);

  return (
    <div ref={paneRef} className={`panel chart-pane ${isActive ? 'active' : ''} ${expanded ? 'expanded' : ''}`} onMouseDown={() => !isActive && setActive(index)}>
      <div className="chart-head">
        <div className="chart-head-main">
        <button className="symbol-button" onClick={() => openPicker(index)} aria-label={tr("Vybrat akcii")}>
          <span className="symbol-base">{baseOf(symbol)}</span>
          <span className="symbol-quote">USD</span>
          <ChevronDown size={14} />
        </button>
        <ChartQuote symbol={symbol} />
        <WatchStar symbol={symbol} />
        <div className="intervals" role="radiogroup" aria-label="Interval">
          {INTERVALS.map(([v, label]) => (
            <button
              key={v}
              role="radio"
              aria-checked={interval === v}
              className={interval === v ? 'on' : ''}
              onClick={() => setChart(index, { interval: v })}
            >
              {label}
            </button>
          ))}
        </div>
        <VolumeMenu value={volume} onChange={(v) => setPref({ volume: v })} source={volSource} onSource={(v) => setPref({ volSource: v })} />
        </div>
        <button
          ref={expandButtonRef}
          className="icon-button chart-expand"
          aria-label={expanded ? tr("Vrátit rozložení grafů") : tr("Zvětšit graf na celou stránku")}
          title={expanded ? tr("Vrátit rozložení grafů (Esc)") : tr("Zvětšit graf na celou stránku")}
          aria-pressed={expanded}
          onClick={() => { setActive(index); setExpanded((value) => !value); }}
        >
          {expanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
        </button>
      </div>
      <div className="chart-quick-actions">
        <TradeGroup symbol={symbol} side="Buy" />
        <TradeGroup symbol={symbol} side="Sell" />
      </div>
      <div className="chart-body">
        <div
          className="chart-canvas"
          ref={boxRef}
          tabIndex={0}
          role="region"
          aria-label={tr("Graf {0}", symbol)}
          aria-description={tr("Psaním vyhledáš akcii. Ctrl a levý klik otevře limitní příkaz.")}
          onKeyDown={handleChartKey}
          onPointerDownCapture={handleChartPress}
          onPointerMoveCapture={(event) => { if (movedFromPress(event)) cancelLimitPress(); }}
          onPointerLeave={cancelLimitPress}
          onPointerCancel={cancelLimitPress}
          onClick={handleChartClick}
        />
        {ready && <ChartNews {...{ chartRef, seriesRef, boxRef, symbol, news, theme }} seconds={INTERVAL_SEC[interval]} />}
        <ChartOrderStatus symbol={symbol} />
        <ChartFunding symbol={symbol} />
        {ready && <AlertLayer key={`alerts:${symbol}`} chartRef={chartRef} seriesRef={seriesRef} boxRef={boxRef} symbol={symbol} theme={theme} />}
        {ready && <PositionLayer key={`position:${symbol}`} chartRef={chartRef} seriesRef={seriesRef} boxRef={boxRef} symbol={symbol} theme={theme} />}
        {ready && <ChartLevels key={symbol} chartRef={chartRef} seriesRef={seriesRef} boxRef={boxRef} symbol={symbol} />}
        {ready && <ChartRuler chartRef={chartRef} seriesRef={seriesRef} boxRef={boxRef} symbol={symbol} interval={interval} />}
        {ready && <ChartLimitOrders key={`limits:${symbol}`} {...{ symbol, chartRef, seriesRef, boxRef, theme }} />}
        {loading && <div className="chart-loading">{barsRef.current.length ? tr("Aktualizuji") : tr("Načítám")} {baseOf(symbol)}…</div>}
        {loadError && <button className="chart-retry" onClick={() => setReload((n) => n + 1)}>{tr("Historie se nenačetla · Zkusit znovu")}</button>}
      </div>
      {limitEntry?.symbol === symbol && limitEntry.interval === interval &&
        <ChartLimitEntry
          entry={limitEntry}
          triggerRef={boxRef}
          onClose={() => setLimitEntry((current) => current === limitEntry ? null : current)}
        />}
    </div>
  );
}

export function ChartGrid() {
  const layout = useUi((s) => s.layout);
  if (layout === '2h' || layout === '2v') {
    const dir = layout === '2h' ? 'horizontal' : 'vertical';
    return (
      <PanelGroup key={layout} direction={dir} autoSaveId={`nt-charts-${layout}`}>
        <Panel minSize={20} order={1}>
          <ChartPane index={0} />
        </Panel>
        <ResizeHandle direction={dir} />
        <Panel minSize={20} order={2}>
          <ChartPane index={1} />
        </Panel>
      </PanelGroup>
    );
  }
  if (layout === '4') {
    return (
      <PanelGroup key="4" direction="vertical" autoSaveId="nt-charts-4">
        {[0, 2].map((row, r) => (
          <React.Fragment key={row}>
            {r === 1 && <ResizeHandle direction="vertical" />}
            <Panel minSize={20} order={r + 1}>
              <PanelGroup direction="horizontal" autoSaveId={`nt-charts-4-row${r}`}>
                <Panel minSize={20} order={1}>
                  <ChartPane index={row} />
                </Panel>
                <ResizeHandle />
                <Panel minSize={20} order={2}>
                  <ChartPane index={row + 1} />
                </Panel>
              </PanelGroup>
            </Panel>
          </React.Fragment>
        ))}
      </PanelGroup>
    );
  }
  return <ChartPane index={0} />;
}
