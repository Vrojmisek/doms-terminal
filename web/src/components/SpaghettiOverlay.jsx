import { useChartTime } from '../useChartTime.js';
import { tr, uiLocale } from '../i18n.js';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createChart, CrosshairMode, LineStyle } from 'lightweight-charts';
import { Activity, ExternalLink, Plus, X } from 'lucide-react';
import { useData, useUi } from '../store.js';
import { loadHistory } from '../server.js';
import { baseOf } from '../format.js';
import { themeColors } from './ChartGrid.jsx';
import {
  BENCHMARK_LABEL,
  BENCHMARK_SYMBOL,
  colorForSymbol,
  fmtRelPct,
  layoutEndLabels,
  MAX_SPAGHETTI_COINS,
  rebaseSeries,
  resolveBasketSymbols,
  SPAGHETTI_BASKETS,
  SPAGHETTI_INTERVALS,
} from '../spaghetti.js';

export const SPAGHETTI_CHANNEL = 'doms-terminal-spaghetti';

const INTERVAL_SEC = { '1': 60, '5': 300, '15': 900, '60': 3600, '240': 14400, D: 86400 };
const CLIENT_CACHE_TTL_MS = 60_000;
const INITIAL_VISIBLE_BARS = 120;
const klineCache = new Map(); // "SYM:IV" -> { at, bars }

function readCachedBars(symbol, interval) {
  const key = `${symbol}:${interval}`;
  const hit = klineCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > CLIENT_CACHE_TTL_MS) {
    klineCache.delete(key);
    return null;
  }
  return hit.bars;
}

function writeCachedBars(symbol, interval, bars) {
  const key = `${symbol}:${interval}`;
  klineCache.delete(key);
  klineCache.set(key, { at: Date.now(), bars });
  if (klineCache.size > 80) klineCache.delete(klineCache.keys().next().value);
}

/** Broadcasts a symbol open request from the standalone popout window to the main terminal window. */
function notifyMainOpenSymbol(symbol) {
  try {
    const ch = new BroadcastChannel(SPAGHETTI_CHANNEL);
    ch.postMessage({ type: 'openSymbol', symbol });
    ch.close();
  } catch { /* BroadcastChannel unavailable */ }
}

/**
 * Interactive relative-strength ("Spaghetti") chart view.
 * Renders both inside the in-app overlay (over charts, news visible) and in the standalone popout window.
 */
export function SpaghettiView({ standalone = false, onClose }) {
  const chartTime = useChartTime();
  const basket = useUi((s) => s.spaghettiBasket);
  const interval = useUi((s) => s.spaghettiInterval);
  const vsBtc = useUi((s) => s.spaghettiVsBtc);
  const custom = useUi((s) => s.spaghettiCustom);
  const theme = useUi((s) => s.theme);
  const setPref = useUi((s) => s.setPref);
  const showOnActive = useUi((s) => s.showOnActive);
  const openSpaghettiPicker = useUi((s) => s.openSpaghettiPicker);
  const removeSpaghettiSymbol = useUi((s) => s.removeSpaghettiSymbol);

  const watchlistSymbols = useData((s) => s.watchlist.symbols);
  const positions = useData((s) => s.positions);
  const markets = useData((s) => s.markets);

  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [endLabels, setEndLabels] = useState([]);
  const [lastValues, setLastValues] = useState({});
  const [hoverHud, setHoverHud] = useState(null); // { time, rows: [{ symbol, value, color }] }
  const [baseTime, setBaseTime] = useState(null);

  const chartBoxRef = useRef(null);
  const chartRef = useRef(null);
  const seriesMapRef = useRef(new Map()); // symbol -> ISeriesApi
  const zeroLineRef = useRef(null);
  const rawBarsRef = useRef({}); // symbol -> [{ time, close }]
  const anchorTimesRef = useRef([]); // sorted timestamps of anchor series
  const lastBaseTimeRef = useRef(null);
  const lastValuesRef = useRef({});
  const baseCloseRef = useRef({});
  const colorsRef = useRef({});
  const rebuildingRef = useRef(false);
  const selectedRef = useRef(null);
  const vsBtcRef = useRef(vsBtc);
  const intervalRef = useRef(interval);
  const symbolsRef = useRef([]);

  selectedRef.current = selected;
  vsBtcRef.current = vsBtc;
  intervalRef.current = interval;

  // Snapshot prices once per basket/markets change so dynamic gainers/losers don't thrash every tick.
  const symbols = useMemo(
    () =>
      resolveBasketSymbols(basket, {
        watchlist: watchlistSymbols,
        positions,
        markets,
        prices: useData.getState().prices,
        custom,
        includeBtc: basket !== 'custom',
      }),
    [basket, watchlistSymbols, positions, markets, custom],
  );
  const symbolsKey = symbols.join(',');
  symbolsRef.current = symbols;

  const colorMap = useMemo(() => {
    const map = {};
    let idx = 0;
    for (const sym of symbols) {
      map[sym] = colorForSymbol(sym, sym === BENCHMARK_SYMBOL ? 0 : idx++);
    }
    return map;
  }, [symbolsKey]);
  colorsRef.current = colorMap;

  // Clear highlight if coin left the basket.
  useEffect(() => {
    if (selected && !symbols.includes(selected)) setSelected(null);
  }, [selected, symbols]);

  const openOnChart = useCallback(
    (symbol) => {
      if (!symbol) return;
      if (standalone) {
        notifyMainOpenSymbol(symbol);
      } else {
        showOnActive(symbol);
        onClose?.();
      }
    },
    [standalone, showOnActive, onClose],
  );

  const popout = useCallback(() => {
    window.open(`${import.meta.env.BASE_URL}?view=spaghetti`, 'doms-spaghetti', 'width=1120,height=720');
    onClose?.();
  }, [onClose]);

  const recomputeLabelPositions = useCallback(() => {
    const chart = chartRef.current;
    const box = chartBoxRef.current;
    if (!chart || !box) return;
    const height = box.clientHeight || 300;
    const vals = lastValuesRef.current;
    const syms = symbolsRef.current;
    const raw = [];
    for (const sym of syms) {
      const s = seriesMapRef.current.get(sym);
      const val = vals[sym];
      if (!s || !Number.isFinite(val)) continue;
      const y = s.priceToCoordinate(val);
      if (y == null || !Number.isFinite(y)) continue;
      raw.push({ symbol: sym, y, value: val, color: colorsRef.current[sym] || '#9aa1ac' });
    }
    setEndLabels(layoutEndLabels(raw, { minGap: 22, topPad: 12, bottomPad: 30, height }));
  }, []);

  const applySelectionStyle = useCallback((sel) => {
    const syms = symbolsRef.current;
    for (const sym of syms) {
      const s = seriesMapRef.current.get(sym);
      if (!s) continue;
      const isBench = sym === BENCHMARK_SYMBOL;
      const isSel = sel === sym;
      const isDim = sel != null && sel !== sym;
      const baseColor = colorsRef.current[sym] || '#9aa1ac';
      s.applyOptions({
        color: isDim ? `${baseColor}38` : baseColor,
        lineWidth: isSel ? 3 : isBench ? 1.5 : 2,
        lineStyle: isBench && !isSel ? LineStyle.Dashed : LineStyle.Solid,
        lastValueVisible: false,
        priceLineVisible: false,
      });
    }
  }, []);

  const applyRebase = useCallback(
    (fromTime, { preserveRange = true } = {}) => {
      const chart = chartRef.current;
      if (!chart) return;
      const syms = symbolsRef.current;
      const raw = rawBarsRef.current;
      if (!syms.length) return;

      const savedRange = preserveRange ? chart.timeScale().getVisibleLogicalRange() : null;
      const { series, lastValues: nextLast, baseCloseBySymbol, baseTime: resolvedBase } = rebaseSeries(raw, syms, {
        fromTime,
        vsBtc: vsBtcRef.current,
        btcBars: raw[BENCHMARK_SYMBOL],
      });

      rebuildingRef.current = true;
      try {
        for (const sym of syms) {
          const s = seriesMapRef.current.get(sym);
          if (!s) continue;
          s.setData(series[sym] || []);
        }
        if (savedRange && preserveRange) {
          chart.timeScale().setVisibleLogicalRange(savedRange);
        }
      } finally {
        rebuildingRef.current = false;
      }

      lastBaseTimeRef.current = resolvedBase;
      lastValuesRef.current = nextLast;
      baseCloseRef.current = baseCloseBySymbol;
      setBaseTime(resolvedBase);
      setLastValues(nextLast);
      requestAnimationFrame(recomputeLabelPositions);
    },
    [recomputeLabelPositions],
  );

  // Create lightweight-charts instance once.
  useEffect(() => {
    const box = chartBoxRef.current;
    if (!box) return undefined;
    const t = themeColors();
    const chart = createChart(box, {
      autoSize: true,
      layout: {
        background: { color: 'transparent' },
        textColor: t.faint,
        fontFamily: 'Geist Mono Variable, monospace',
        fontSize: 11,
      },
      // No grid (same as the main charts); a faint dotted crosshair instead of the library's default lines.
      grid: { vertLines: { visible: false }, horzLines: { visible: false } },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: t.faint, labelBackgroundColor: t.line, style: LineStyle.Dotted },
        horzLine: { color: t.faint, labelBackgroundColor: t.line, style: LineStyle.Dotted },
      },
      rightPriceScale: {
        visible: true,
        borderVisible: false,
        minimumWidth: 64,
        scaleMargins: { top: 0.08, bottom: 0.08 },
      },
      timeScale: {
        borderVisible: false,
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 10,
      },
      localization: {
        locale: uiLocale,
        priceFormatter: (v) => fmtRelPct(v),
      },
    });
    chartRef.current = chart;

    let rangeRaf = null;
    const onRange = (range) => {
      if (rebuildingRef.current || !range) return;
      if (rangeRaf) return;
      rangeRaf = requestAnimationFrame(() => {
        rangeRaf = null;
        if (rebuildingRef.current) return;
        const times = anchorTimesRef.current;
        if (!times.length) return;
        const idx = Math.max(0, Math.min(times.length - 1, Math.floor(range.from)));
        const t0 = times[idx];
        if (t0 != null && t0 !== lastBaseTimeRef.current) {
          applyRebase(t0, { preserveRange: true });
        } else {
          recomputeLabelPositions();
        }
      });
    };
    chart.timeScale().subscribeVisibleLogicalRangeChange(onRange);

    const onCrosshair = (param) => {
      if (!param?.time || !param.seriesData?.size) {
        setHoverHud(null);
        return;
      }
      const rows = [];
      for (const sym of symbolsRef.current) {
        const s = seriesMapRef.current.get(sym);
        if (!s) continue;
        const pt = param.seriesData.get(s);
        if (pt && Number.isFinite(pt.value)) {
          rows.push({ symbol: sym, value: pt.value, color: colorsRef.current[sym] || '#9aa1ac' });
        }
      }
      rows.sort((a, b) => b.value - a.value);
      setHoverHud(rows.length ? { time: Number(param.time), rows } : null);
    };
    chart.subscribeCrosshairMove(onCrosshair);

    const ro = new ResizeObserver(() => requestAnimationFrame(recomputeLabelPositions));
    ro.observe(box);

    return () => {
      if (rangeRaf) cancelAnimationFrame(rangeRaf);
      ro.disconnect();
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(onRange);
      chart.unsubscribeCrosshairMove(onCrosshair);
      chart.remove();
      chartRef.current = null;
      seriesMapRef.current.clear();
      zeroLineRef.current = null;
    };
  }, [applyRebase, recomputeLabelPositions]);

  // Keep chart palette, locale and timezone synced to DOM's Terminal settings.
  useEffect(() => {
    const t = themeColors();
    chartRef.current?.applyOptions({
      timeScale: { tickMarkFormatter: chartTime.tick },
      localization: { locale: uiLocale, timeFormatter: chartTime.crosshair },
      layout: { textColor: t.faint },
      grid: { vertLines: { visible: false }, horzLines: { visible: false } },
      crosshair: {
        vertLine: { color: t.faint, labelBackgroundColor: t.line, style: LineStyle.Dotted },
        horzLine: { color: t.faint, labelBackgroundColor: t.line, style: LineStyle.Dotted },
      },
    });
  }, [theme, uiLocale, chartTime]);

  // Update line widths/opacity when selection changes.
  useEffect(() => {
    applySelectionStyle(selected);
  }, [selected, applySelectionStyle]);

  // Fetch kline pages for the current basket + interval and build the chart series.
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return undefined;
    const controller = new AbortController();
    let cancelled = false;

    // Tear down old series cleanly.
    for (const s of seriesMapRef.current.values()) {
      try { chart.removeSeries(s); } catch { /* removed */ }
    }
    seriesMapRef.current.clear();
    zeroLineRef.current = null;
    rawBarsRef.current = {};
    anchorTimesRef.current = [];
    lastBaseTimeRef.current = null;
    lastValuesRef.current = {};
    baseCloseRef.current = {};
    setEndLabels([]);
    setLastValues({});
    setHoverHud(null);
    setLoadError('');

    if (!symbols.length) {
      setLoading(false);
      return undefined;
    }

    // Create one line series per symbol.
    for (const sym of symbols) {
      const isBench = sym === BENCHMARK_SYMBOL;
      const s = chart.addLineSeries({
        color: colorsRef.current[sym] || '#9aa1ac',
        lineWidth: isBench ? 1.5 : 2,
        lineStyle: isBench ? LineStyle.Dashed : LineStyle.Solid,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: true,
        crosshairMarkerRadius: 3,
      });
      seriesMapRef.current.set(sym, s);
    }

    // Attach 0.0% reference baseline on the first series.
    const firstSeries = seriesMapRef.current.get(symbols[0]);
    if (firstSeries) {
      zeroLineRef.current = firstSeries.createPriceLine({
        price: 0,
        color: 'rgba(154, 161, 172, 0.45)',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: '',
      });
      // Re-sync right-edge pill positions whenever lightweight-charts repaints views (price scale zoom/pan).
      firstSeries.attachPrimitive({
        updateAllViews: () => requestAnimationFrame(recomputeLabelPositions),
      });
    }

    applySelectionStyle(selectedRef.current);

    // Need S&P 500 bars too if the index spread is on (even when it isn't in a custom basket).
    const fetchList = symbols.includes(BENCHMARK_SYMBOL) ? [...symbols] : [...symbols, BENCHMARK_SYMBOL];

    setLoading(true);
    Promise.all(
      fetchList.map(async (sym) => {
        const cached = readCachedBars(sym, interval);
        if (cached) return [sym, cached];
        // One quiet retry: the public candle source can briefly refuse a request.
        const bars = await loadHistory(sym, interval, controller.signal)
          .catch((e) => e?.name === 'AbortError' ? [] : new Promise((r) => setTimeout(r, 1500)).then(() => loadHistory(sym, interval, controller.signal)))
          .catch(() => []);
        const clean = Array.isArray(bars) ? bars.map((b) => ({ time: b.time, close: b.close })) : [];
        if (clean.length) writeCachedBars(sym, interval, clean);
        return [sym, clean];
      }),
    )
      .then((entries) => {
        if (cancelled) return;
        const map = {};
        let longest = [];
        for (const [sym, bars] of entries) {
          map[sym] = bars;
          if (symbols.includes(sym) && bars.length > longest.length) longest = bars;
        }
        rawBarsRef.current = map;
        anchorTimesRef.current = longest.map((b) => b.time);

        if (!longest.length) {
          setLoadError(tr("Nepodařilo se načíst svíčky pro vybraný koš."));
          setLoading(false);
          return;
        }

        const startIdx = Math.max(0, longest.length - INITIAL_VISIBLE_BARS);
        const startTime = longest[startIdx].time;
        applyRebase(startTime, { preserveRange: false });

        rebuildingRef.current = true;
        try {
          chart.timeScale().setVisibleLogicalRange({
            from: startIdx,
            to: longest.length + 8,
          });
        } finally {
          rebuildingRef.current = false;
        }
        setLoading(false);
        requestAnimationFrame(recomputeLabelPositions);
      })
      .catch((err) => {
        if (cancelled || err?.name === 'AbortError') return;
        setLoadError(tr("Chyba při načítání historie grafu."));
        setLoading(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [symbolsKey, interval, applyRebase, applySelectionStyle, recomputeLabelPositions]);

  // Re-apply rebase immediately when toggling vsBtc without re-fetching klines.
  useEffect(() => {
    if (!anchorTimesRef.current.length) return;
    applyRebase(lastBaseTimeRef.current, { preserveRange: true });
  }, [vsBtc, applyRebase]);

  // Live price updates from the store's batched prices map (zero extra WS subscriptions).
  useEffect(() => {
    let timer = null;
    const update = () => {
      timer = null;
      const state = useData.getState();
      const now = Date.now();

      const syms = symbolsRef.current;
      const raw = rawBarsRef.current;
      const baseCloses = baseCloseRef.current;
      const ivSec = INTERVAL_SEC[intervalRef.current] || 300;
      if (!syms.length || !Object.keys(baseCloses).length) return;

      const nowBucket = Math.floor(now / 1000 / ivSec) * ivSec;
      const prices = state.prices;

      // Update the index's live close first so the spread uses its fresh %.
      const btcBars = raw[BENCHMARK_SYMBOL];
      const btcLivePrice = prices[BENCHMARK_SYMBOL]?.[0];
      let btcLivePct = 0;
      if (btcBars?.length && Number.isFinite(btcLivePrice) && btcLivePrice > 0) {
        const last = btcBars[btcBars.length - 1];
        if (nowBucket > last.time) btcBars.push({ time: nowBucket, close: btcLivePrice });
        else if (nowBucket === last.time) last.close = btcLivePrice;
        const btcBase = baseCloses[BENCHMARK_SYMBOL] || btcBars[0]?.close;
        if (btcBase > 0) btcLivePct = ((btcLivePrice / btcBase) - 1) * 100;
      }

      let changed = false;
      const nextLast = { ...lastValuesRef.current };

      for (const sym of syms) {
        const bars = raw[sym];
        const s = seriesMapRef.current.get(sym);
        const p = prices[sym]?.[0];
        const baseClose = baseCloses[sym];
        if (!bars?.length || !s || !Number.isFinite(p) || p <= 0 || !baseClose) continue;

        const last = bars[bars.length - 1];
        if (nowBucket > last.time) {
          bars.push({ time: nowBucket, close: p });
          if (anchorTimesRef.current.length && nowBucket > anchorTimesRef.current[anchorTimesRef.current.length - 1]) {
            anchorTimesRef.current.push(nowBucket);
          }
        } else if (nowBucket === last.time) {
          last.close = p;
        }
        const barTime = bars[bars.length - 1].time;
        let val = ((p / baseClose) - 1) * 100;
        if (vsBtcRef.current) val = sym === BENCHMARK_SYMBOL ? 0 : val - btcLivePct;
        val = Math.round(val * 1000) / 1000;
        try {
          s.update({ time: barTime, value: val });
          nextLast[sym] = val;
          changed = true;
        } catch { /* time order guard */ }
      }

      if (changed) {
        lastValuesRef.current = nextLast;
        setLastValues(nextLast);
        requestAnimationFrame(recomputeLabelPositions);
      }
    };
    const unsub = useData.subscribe((state, prev) => {
      if (timer != null) return;
      if (state.prices === prev.prices) return;
      timer = setTimeout(update, 120);
    });
    return () => { clearTimeout(timer); unsub(); };
  }, [recomputeLabelPositions]);

  // Sorted ranking strip (strongest -> weakest for current visible window).
  const ranked = useMemo(() => {
    return [...symbols]
      .map((sym) => ({
        symbol: sym,
        value: lastValues[sym],
        color: colorMap[sym] || '#9aa1ac',
      }))
      .sort((a, b) => (Number.isFinite(b.value) ? b.value : -Infinity) - (Number.isFinite(a.value) ? a.value : -Infinity));
  }, [symbols, lastValues, colorMap]);

  const emptyMessage = basket === 'watchlist'
    ? tr("Watchlist je zatím prázdný. Přidej akcie do watchlistu nebo přepni na Mag 7 / Gainers.")
    : basket === 'positions'
      ? tr("Nemáš teď žádnou otevřenou pozici. Přepni na Watchlist, Mag 7 nebo Gainers.")
      : tr("V koši nejsou žádné akcie. Přidej první přes „+ Akcie“.");

  return (
    <div className={`spag-shell ${standalone ? 'standalone' : ''}`}>
      <header className="wl-head spag-head">
        <Activity size={15} className="wl-icon" />
        <span className="wl-title">{tr("Relativní síla")}</span>

        <div className="wl-seg spag-baskets" role="radiogroup" aria-label={tr("Koš akcií")}>
          {SPAGHETTI_BASKETS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={basket === id}
              className={basket === id ? 'on' : ''}
              onClick={() => setPref({ spaghettiBasket: id })}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="wl-spacer" />

        <div className="wl-seg spag-intervals" role="radiogroup" aria-label={tr("Interval relativní síly")}>
          {SPAGHETTI_INTERVALS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={interval === id}
              className={interval === id ? 'on' : ''}
              onClick={() => setPref({ spaghettiInterval: id })}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          type="button"
          className={`spag-toggle ${vsBtc ? 'on' : ''}`}
          aria-pressed={vsBtc}
          title={tr("Odečte vývoj {0} od všech akcií ({0} = 0 %), takže hned vidíš outperformance vůči indexu", BENCHMARK_LABEL)}
          onClick={() => setPref({ spaghettiVsBtc: !vsBtc })}
        >
          vs {BENCHMARK_LABEL}
        </button>

        {symbols.length < MAX_SPAGHETTI_COINS && (
          <button type="button" className="wl-add spag-add" onClick={() => openSpaghettiPicker(symbols)}>
            <Plus size={13} /> {tr("Akcie")}
          </button>
        )}

        {!standalone && (
          <button
            type="button"
            className="wl-close spag-popout"
            onClick={popout}
            aria-label={tr("Otevřít v samostatném okně")}
            title={tr("Otevřít v samostatném okně (třeba na druhý monitor)")}
          >
            <ExternalLink size={14} />
          </button>
        )}

        {!standalone && (
          <button
            type="button"
            className="wl-close"
            onClick={onClose}
            aria-label={tr("Zavřít relativní sílu")}
            title={tr("Zavřít (Esc)")}
          >
            <X size={15} />
          </button>
        )}
      </header>

      <div className="spag-stage">
        <div className="spag-chart-wrap" style={{ visibility: symbols.length ? 'visible' : 'hidden' }}>
          <div className="spag-hud" aria-live="off">
            <span className="spag-hud-time">
              {hoverHud ? chartTime.hud(hoverHud.time) : baseTime ? tr("Od {0}", chartTime.hud(baseTime)) : ''}
              {vsBtc ? ` · vs ${BENCHMARK_LABEL}` : ''}
            </span>
            {(hoverHud ? hoverHud.rows : ranked.filter((r) => Number.isFinite(r.value))).slice(0, 5).map((r) => (
              <span key={r.symbol} className="spag-hud-item" style={{ color: r.color }}>
                <b>{baseOf(r.symbol)}</b> {fmtRelPct(r.value)}
              </span>
            ))}
            {loading && <span className="spag-loading">{tr("Načítám…")}</span>}
            {loadError && <span className="spag-error">{loadError}</span>}
          </div>

          <div className="spag-chart" ref={chartBoxRef} />

          <div className="spag-labels" aria-label={tr("Aktuální hodnoty na pravém okraji")}>
            {endLabels.map((lb) => {
              const isDim = selected != null && selected !== lb.symbol;
              const isSel = selected === lb.symbol;
              return (
                <button
                  key={lb.symbol}
                  type="button"
                  data-symbol={lb.symbol}
                  className={`spag-end-pill ${isDim ? 'dim' : ''} ${isSel ? 'sel' : ''}`}
                  style={{
                    top: `${lb.y}px`,
                    borderColor: lb.color,
                    backgroundColor: `color-mix(in srgb, ${lb.color} 18%, var(--surface))`,
                  }}
                  title={tr("{0} {1} — klik zvýrazní, dvojklik otevře v grafu", baseOf(lb.symbol), fmtRelPct(lb.value))}
                  onClick={() => setSelected((cur) => (cur === lb.symbol ? null : lb.symbol))}
                  onDoubleClick={() => openOnChart(lb.symbol)}
                >
                  <span className="spag-end-sym" style={{ color: lb.color }}>{baseOf(lb.symbol)}</span>
                  <span className="spag-end-val">{fmtRelPct(lb.value)}</span>
                </button>
              );
            })}
          </div>
        </div>
        {symbols.length === 0 && (
          <div className="wl-empty spag-empty">
            <p>{emptyMessage}</p>
            <div className="spag-empty-actions">
              <button type="button" className="wl-add big" onClick={() => setPref({ spaghettiBasket: 'majors' })}>
                {tr("Zobrazit Mag 7")}
              </button>
              <button type="button" className="wl-add big" onClick={() => setPref({ spaghettiBasket: 'gainers' })}>
                Top Gainers
              </button>
              <button type="button" className="wl-add big" onClick={() => openSpaghettiPicker(symbols)}>
                <Plus size={14} /> {tr("Přidat akcii")}
              </button>
            </div>
          </div>
        )}
      </div>

      {symbols.length > 0 && (
        <footer className="spag-footer">
          <div className="spag-pills" role="list" aria-label={tr("Pořadí relativní síly")}>
            {ranked.map((r) => {
              const isDim = selected != null && selected !== r.symbol;
              const isSel = selected === r.symbol;
              const dir = r.value > 0 ? 'up' : r.value < 0 ? 'down' : '';
              return (
                <div
                  key={r.symbol}
                  role="listitem"
                  data-symbol={r.symbol}
                  className={`spag-pill ${isDim ? 'dim' : ''} ${isSel ? 'sel' : ''}`}
                >
                  <button
                    type="button"
                    className="spag-pill-main"
                    onClick={() => setSelected((cur) => (cur === r.symbol ? null : r.symbol))}
                    onDoubleClick={() => openOnChart(r.symbol)}
                    title={tr("Klik zvýrazní čáru · dvojklik otevře v grafu")}
                  >
                    <span className="spag-swatch" style={{ background: r.color }} />
                    <span className="spag-pill-sym">{baseOf(r.symbol)}</span>
                    <span className={`spag-pill-val ${dir}`}>{fmtRelPct(r.value)}</span>
                  </button>
                  <button
                    type="button"
                    className="spag-pill-x"
                    aria-label={tr("Odebrat {0} ze srovnání", baseOf(r.symbol))}
                    title={tr("Odebrat z grafu")}
                    onClick={() => removeSpaghettiSymbol(r.symbol, symbols)}
                  >
                    <X size={11} />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="spag-footer-right">
            {selected ? (
              <button type="button" className="spag-open-btn" onClick={() => openOnChart(selected)}>
                {tr("Otevřít")} {baseOf(selected)} {tr("v grafu ↗")}
              </button>
            ) : (
              <span className="spag-hint">{tr("Zoom nebo posun přepočítá 0 % od levého okraje · dvojklik otevře graf")}</span>
            )}
          </div>
        </footer>
      )}
    </div>
  );
}

export function SpaghettiOverlay() {
  const open = useUi((s) => s.spaghettiOpen);
  const setOpen = useUi((s) => s.setSpaghettiOpen);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape' || useUi.getState().picker !== null || e.defaultPrevented) return;
      if (document.querySelector('dialog[open]')) return;
      setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    rootRef.current?.focus({ preventScroll: true });
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  if (!open) return null;

  return (
    <section
      className="wl-overlay spag-overlay"
      ref={rootRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="false"
      aria-label={tr("Relativní síla")}
    >
      <SpaghettiView standalone={false} onClose={() => setOpen(false)} />
    </section>
  );
}
