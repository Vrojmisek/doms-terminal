import { tr } from '../i18n.js';
import { message } from '../translate-message.js';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LineStyle } from 'lightweight-charts';
import { useData, useUi } from '../store.js';
import { amendSplitSl, amendSplitTp, cancelSplitSl, cancelSplitTp, setSplitSl, setTpSl } from '../server.js';
import { fmtPct, fmtPrice, fmtUsd } from '../format.js';
import {
  buildDialogLevels,
  computeSlCoverage,
  fmtSharePct,
  getPositionSplitSls,
  getPositionSplitTps,
  validateSplitSlDraft,
} from '../splitSl.js';
import { StopLossDialog } from './StopLossDialog.jsx';
import { TradeLineGrip } from './TradeLineGrip.jsx';
import { readPlotMetrics } from '../chart-ruler.js';
import { placePositionLabel } from '../position-labels.js';

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/**
 * Open position drawn on the chart:
 *  - entry label: opens the position controls without placing an order
 *  - take profit / full stop loss / individual split stop loss lines: move by dragging
 * Everything else (TP/SL here, manage SL, cancel, close 25–100 %) is in the chart's right-click menu.
 */
export function PositionLayer({ chartRef, seriesRef, boxRef, symbol, theme }) {
  const hasPosition = useData((s) => s.positions.some((p) => p.symbol === symbol));
  return hasPosition ? <PositionContent {...{ chartRef, seriesRef, boxRef, symbol, theme }} /> : null;
}

function PositionContent({ chartRef, seriesRef, boxRef, symbol, theme }) {
  const position = useData((s) => s.positions.find((p) => p.symbol === symbol));
  const orders = useData((s) => s.orders);
  const market = useData((s) => s.marketsBySymbol?.[symbol] || s.markets.find((m) => m.symbol === symbol));
  const price = useData((s) => s.prices[symbol]?.[0]);
  const pending = useData((s) => s.pending);
  const canTrade = useData((s) => s.connected && s.settings.canTrade);

  const [drag, setDrag] = useState(null); // { kind: 'tp'|'sl'|'partial'|'partialTp', orderId?, price, sent? }
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogError, setDialogError] = useState('');
  const pills = { entry: useRef(null), tp: useRef(null), sl: useRef(null) };
  const splitPills = useRef(new Map()); // orderId -> DOM element (SL)
  const splitTpPills = useRef(new Map()); // orderId -> DOM element (TP)
  const layerRef = useRef(null);
  const entryConnector = useRef(null);
  const syncRef = useRef(null);
  const values = useRef({ split: new Map(), splitTp: new Map() }); // prices the pills follow
  const lines = useRef({}); // native price lines: entry, tp, sl
  const splitLines = useRef(new Map()); // orderId -> native price line (SL)
  const splitTpLines = useRef(new Map()); // orderId -> native price line (TP)

  const splitSls = useMemo(() => getPositionSplitSls(orders, position), [orders, position]);
  const splitTps = useMemo(() => getPositionSplitTps(orders, position), [orders, position]);
  const coverage = computeSlCoverage(position, splitSls, market);
  const covered = coverage.hasFullSl ? 100 : Math.min(100, Math.floor(coverage.coveragePct + 1e-8));
  const dialogLevels = useMemo(() => buildDialogLevels(position, splitSls, market), [position, splitSls, market]);

  const long = position?.side === 'Buy';
  const dir = long ? 1 : -1;
  const live = price ?? position?.mark;
  const pnlAt = (p, qty = position?.size || 0) => (position ? (p - position.entry) * qty * dir : 0);
  const pnl = position && Number.isFinite(live) ? pnlAt(live) : position?.pnl;
  const fx = useUi(s=>s.chartEffects);
  const fillAt = useData(s=>s.chartOrders[symbol]?.fillAt);
  const pulseRef = useRef(null);
  const pnlFx = useRef({ previous: pnl, at: 0 });
  useEffect(() => {
    const f = pnlFx.current;
    const before = f.previous;
    f.previous = pnl;
    if (!fx || !Number.isFinite(before) || !Number.isFinite(pnl) ||
        before.toFixed(2) === pnl.toFixed(2) || performance.now()-f.at < 950 ||
        matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const color = pnl > before ? 'var(--long)' : 'var(--short)';
    pills.entry.current?.querySelector('.pos-pnl')?.animate([
      {backgroundColor:`color-mix(in srgb,${color} 24%,transparent)`},
      {backgroundColor:'transparent'}
    ], {duration:160, easing:'ease-out'});
    f.at = performance.now();
  },[pnl,fx]);
  useEffect(() => {
    if (!fx || !fillAt || Date.now()-fillAt > 1500 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const y = seriesRef.current?.priceToCoordinate(values.current.entry);
    if (!Number.isFinite(y) || !pulseRef.current) return;
    pulseRef.current.style.top = y+'px';
    pulseRef.current.animate([{opacity:0.9,transform:'scaleX(.15)'},{opacity:0,transform:'scaleX(1)'}],
      {duration:180,easing:'ease-out'});
  },[fillAt,fx,seriesRef]);
  const margin = position ? (position.entry * position.size) / (position.leverage || 1) : 0;
  const tpPrice = drag?.kind === 'tp' ? drag.price : position?.tp;
  const slPrice = drag?.kind === 'sl' ? drag.price : position?.sl;
  const splitBusy = Boolean(pending[`${symbol}:splitSl`]);
  const splitTpBusy = Boolean(pending[`${symbol}:splitTp`]);

  const shownSplits = splitSls.map((o) =>
    drag?.kind === 'partial' && drag.orderId === o.orderId ? { ...o, shownPrice: drag.price } : { ...o, shownPrice: o.triggerPrice },
  );
  const shownSplitTps = splitTps.map((o) =>
    drag?.kind === 'partialTp' && drag.orderId === o.orderId ? { ...o, shownPrice: drag.price } : { ...o, shownPrice: o.triggerPrice },
  );

  values.current = {
    entry: position?.entry,
    tp: tpPrice,
    sl: slPrice,
    split: new Map(shownSplits.map((o) => [o.orderId, o.shownPrice])),
    splitTp: new Map(shownSplitTps.map((o) => [o.orderId, o.shownPrice])),
  };

  // Native lines: entry, TP, Full SL (they give the price-axis labels).
  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;
    const colors = { entry: long ? css('--long') : css('--short'), tp: css('--long'), sl: css('--short') };
    const want = { entry: position?.entry, tp: tpPrice, sl: slPrice };
    for (const kind of ['entry', 'tp', 'sl']) {
      const p = want[kind];
      const line = lines.current[kind];
      if (!p) {
        if (line) series.removePriceLine(line);
        delete lines.current[kind];
        continue;
      }
      const opts = {
        price: p,
        color: colors[kind],
        lineWidth: kind === 'entry' ? 2 : 1,
        lineStyle: kind === 'entry' ? LineStyle.Solid : LineStyle.Dashed,
        axisLabelVisible: true,
        title: kind === 'entry' ? '' : kind.toUpperCase(),
      };
      if (line) line.applyOptions(opts);
      else lines.current[kind] = series.createPriceLine(opts);
    }
  }, [seriesRef, position?.entry, tpPrice, slPrice, long, theme]);

  // Native lines for each active PartialStopLoss order.
  const splitKey = shownSplits.map((o) => `${o.orderId}:${o.shownPrice}:${Math.round(o.livePct)}`).join('|');
  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;
    const color = css('--short');
    const keep = new Set();
    for (const o of shownSplits) {
      keep.add(o.orderId);
      const opts = {
        price: o.shownPrice,
        color,
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: `SL ${Math.round(o.livePct)}%`,
      };
      const existing = splitLines.current.get(o.orderId);
      if (existing) existing.applyOptions(opts);
      else splitLines.current.set(o.orderId, series.createPriceLine(opts));
    }
    for (const [id, line] of splitLines.current) {
      if (keep.has(id)) continue;
      try {
        series.removePriceLine(line);
      } catch {
        /* series already gone */
      }
      splitLines.current.delete(id);
    }
  }, [seriesRef, splitKey, theme]); // eslint-disable-line react-hooks/exhaustive-deps

  // Native lines for each active PartialTakeProfit order.
  const splitTpKey = shownSplitTps.map((o) => `${o.orderId}:${o.shownPrice}:${Math.round(o.livePct)}`).join('|');
  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;
    const color = css('--long');
    const keep = new Set();
    for (const o of shownSplitTps) {
      keep.add(o.orderId);
      const opts = {
        price: o.shownPrice,
        color,
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: `TP ${Math.round(o.livePct)}%`,
      };
      const existing = splitTpLines.current.get(o.orderId);
      if (existing) existing.applyOptions(opts);
      else splitTpLines.current.set(o.orderId, series.createPriceLine(opts));
    }
    for (const [id, line] of splitTpLines.current) {
      if (keep.has(id)) continue;
      try {
        series.removePriceLine(line);
      } catch {
        /* series already gone */
      }
      splitTpLines.current.delete(id);
    }
  }, [seriesRef, splitTpKey, theme]); // eslint-disable-line react-hooks/exhaustive-deps

  // Remove all lines when the pane switches coin or unmounts.
  useEffect(
    () => () => {
      const series = seriesRef.current;
      for (const line of Object.values(lines.current)) {
        try {
          series?.removePriceLine(line);
        } catch {
          /* series already gone */
        }
      }
      lines.current = {};
      for (const line of splitLines.current.values()) {
        try {
          series?.removePriceLine(line);
        } catch {
          /* series already gone */
        }
      }
      splitLines.current = new Map();
      for (const line of splitTpLines.current.values()) {
        try {
          series?.removePriceLine(line);
        } catch {
          /* series already gone */
        }
      }
      splitTpLines.current = new Map();
    },
    [seriesRef, symbol],
  );

  // Coordinate chart tool activation with ChartRuler and right-click Split SL menu events on boxRef.
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return undefined;
    const onToolActivate = (e) => {
      if (e.detail?.tool && e.detail.tool !== 'tpsl') setDrag((d) => (d && !d.sent ? null : d));
    };
    const onOpenSplit = (e) => {
      if (e.detail?.symbol && e.detail.symbol !== symbol) return;
      setDialogError('');
      setDialogOpen(true);
    };
    box.addEventListener('chart:tool-activate', onToolActivate);
    box.addEventListener('chart:open-split-sl', onOpenSplit);
    return () => {
      box.removeEventListener('chart:tool-activate', onToolActivate);
      box.removeEventListener('chart:open-split-sl', onOpenSplit);
    };
  }, [boxRef, symbol]);

  // Pills follow their price on chart updates (pan, zoom, autoscale, resize, drag) without idle 60fps polling.
  useEffect(() => {
    if (!position) return undefined;
    const chart = chartRef.current;
    const series = seriesRef.current;
    if (!chart || !series) return undefined;
    let raf = null;
    let lastWidth = -1;
    let sizes = new WeakMap();
    const positionEl = (el, p, h, overrideY) => {
      if (!el) return null;
      const y = p ? series.priceToCoordinate(p) : null;
      if (y == null || y < -10 || y > h + 10) {
        if (el.style.visibility !== 'hidden') el.style.visibility = 'hidden';
        return null;
      }
      const transform = `translateY(${Math.round(overrideY ?? y)}px) translateY(-50%)`;
      if (el.style.visibility !== 'visible') el.style.visibility = 'visible';
      if (el.style.transform !== transform) el.style.transform = transform;
      return y;
    };
    let pendingLayout = false;
    const sizeOf = (el) => {
      if (!el) return { height: 0, left: 0 };
      let size = sizes.get(el);
      if (!size) {
        size = { height: el.offsetHeight, left: el.offsetLeft };
        if (size.height > 0) sizes.set(el, size);
        else pendingLayout = true;
      }
      return size;
    };
    const place = () => {
      raf = null;
      pendingLayout = false;
      const pane = typeof chart.paneSize === 'function' ? chart.paneSize() : null;
      const { width, height: h } = pane?.height > 0 ? pane : readPlotMetrics(chart, boxRef.current);
      if (width > 0 && width !== lastWidth) {
        lastWidth = width;
        layerRef.current?.style.setProperty('--trade-plot-width', `${width}px`);
      }
      const obstacles = [];
      for (const kind of ['tp', 'sl']) {
        const el = pills[kind].current;
        const y = positionEl(el, values.current[kind], h);
        if (y != null) obstacles.push({ y, height: sizeOf(el).height });
      }
      for (const [id, el] of splitPills.current) {
        const y = positionEl(el, values.current.split.get(id), h);
        if (y != null) obstacles.push({ y, height: sizeOf(el).height });
      }
      for (const [id, el] of splitTpPills.current) {
        const y = positionEl(el, values.current.splitTp.get(id), h);
        if (y != null) obstacles.push({ y, height: sizeOf(el).height });
      }
      const entry = pills.entry.current;
      const anchor = series.priceToCoordinate(values.current.entry);
      const placement = placePositionLabel(anchor, sizeOf(entry).height, obstacles, h);
      const visibleAnchor = positionEl(entry, values.current.entry, h, placement?.y);
      const x = sizeOf(entry).left + 10;
      const path = visibleAnchor != null && placement && Math.abs(placement.offset) > 1
        ? `M ${x} ${Math.round(anchor)} V ${Math.round(placement.y)}` : '';
      if (entryConnector.current?.getAttribute('d') !== path) entryConnector.current?.setAttribute('d', path);
      if (pendingLayout) schedule();
    };
    const schedule = () => {
      if (raf == null) raf = requestAnimationFrame(place);
    };
    const primitive = { updateAllViews: schedule };
    const attached = typeof series.attachPrimitive === 'function';
    if (attached) series.attachPrimitive(primitive);
    const ts = chart.timeScale?.();
    ts?.subscribeSizeChange?.(schedule);
    let resizeFollow = null;
    const ro = typeof ResizeObserver === 'function' && boxRef.current
      ? new ResizeObserver(() => {
          sizes = new WeakMap();
          lastWidth = -1;
          schedule();
          // Chart applies resize on the next frame; re-place once more after it settles.
          if (resizeFollow != null) cancelAnimationFrame(resizeFollow);
          resizeFollow = requestAnimationFrame(() => { resizeFollow = null; schedule(); });
        })
      : null;
    if (ro) ro.observe(boxRef.current);
    syncRef.current = schedule;
    schedule();
    return () => {
      syncRef.current = null;
      if (raf != null) cancelAnimationFrame(raf);
      if (resizeFollow != null) cancelAnimationFrame(resizeFollow);
      ro?.disconnect();
      try { ts?.unsubscribeSizeChange?.(schedule); } catch { /* disposed */ }
      if (attached && seriesRef.current === series) {
        try { series.detachPrimitive(primitive); } catch { /* disposed */ }
      }
    };
  }, [position ? 1 : 0, chartRef, seriesRef, boxRef]);

  // Re-place pills whenever position/TP/SL/drag prices change.
  useEffect(() => {
    syncRef.current?.();
  }, [position?.entry, tpPrice, slPrice, splitKey, splitTpKey]);

  // After a drag is sent, keep the line where it was dropped until the server answers.
  useEffect(() => {
    if (!drag?.sent) return;
    if (drag.kind === 'partial') {
      if (!pending[`${symbol}:sl:${drag.orderId}`]) setDrag(null);
    } else if (drag.kind === 'partialTp') {
      if (!pending[`${symbol}:tp:${drag.orderId}`]) setDrag(null);
    } else if (!pending[`${symbol}:tpsl:${drag.kind}`]) {
      setDrag(null);
    }
  }, [drag, pending, symbol]);

  useEffect(() => {
    setDrag(null);
    setDialogOpen(false);
    setDialogError('');
  }, [symbol, position?.side, position?.sizeStr, position?.entry]);

  if (!position) return null;

  const handleDialogOpenChange = (open) => {
    setDialogOpen(open);
    if (!open) setDialogError('');
  };

  const handleSaveSplitSl = async (rows) => {
    setDialogError('');
    const check = validateSplitSlDraft({ rows, position, market, refPrice: live });
    if (!check.ok) {
      setDialogError(check.msg);
      return { ok: false, msg: check.msg };
    }
    const res = await setSplitSl(symbol, {
      levels: check.levels,
      expectedSide: position.side,
      expectedSize: position.sizeStr,
    });
    if (!res?.ok) {
      const msg = message(res?.msg) || tr("Stop loss se nepodařilo uložit. Zkontroluj skutečný stav příkazů.");
      setDialogError(msg);
      return { ok: false, msg };
    }
    return { ok: true };
  };

  const grip = (kind, order, busy) => {
    const orderId = order?.orderId;
    const price = order?.triggerPrice ?? position[kind];
    const expected = { expectedSide: position.side, expectedPrice: price };
    const change = (next) => {
      if (!order) return setTpSl(symbol, { [kind]: next }, expected);
      if (kind === 'partialTp') return next === null ? cancelSplitTp(symbol, orderId) : amendSplitTp(symbol, orderId, next);
      return next === null ? cancelSplitSl(symbol, orderId) : amendSplitSl(symbol, orderId, next);
    };
    return {
      boxRef, chartRef, seriesRef, price, tickSize: market?.tickSize, disabled: !canTrade || busy,
      onPreview: (next) => setDrag(next === null ? null : { kind, orderId, price: next }),
      onMove: (next) => { change(next); setDrag({ kind, orderId, price: next, sent: true }); },
      onCancel: () => change(null),
    };
  };

  // Right-click on a draggable label opens the chart's own menu at that price.
  const forwardMenu = (e) => {
    e.preventDefault();
    e.stopPropagation();
    boxRef.current?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY }));
  };

  const showManagement = (event) => {
    event.stopPropagation();
    boxRef.current?.dispatchEvent(new CustomEvent('chart:manage-position', {
      detail: { trigger: event.currentTarget, price: position.entry },
    }));
  };

  // Plain render function (not a component) so the pill keeps its DOM node between renders.
  const level = (kind, value) => {
    const est = pnlAt(value);
    const busy = Boolean(pending[`${symbol}:tpsl:${kind}`]) || (kind === 'sl' ? splitBusy : splitTpBusy);
    return (
      <div key={kind} ref={pills[kind]} className={`pos-pill level ${kind} ${drag?.kind === kind ? 'dragging' : ''} ${busy ? 'busy' : ''}`} onContextMenu={forwardMenu}>
        <TradeLineGrip {...grip(kind, null, busy)} label={`${kind.toUpperCase()} ${fmtPrice(value)}`}>
          <b>{kind.toUpperCase()}</b> {fmtPrice(value)}
          <span className={est >= 0 ? 'up' : 'down'}>{fmtUsd(est)}</span>
        </TradeLineGrip>
      </div>
    );
  };

  return (
    <>
      <div className="pos-layer" ref={layerRef}>
        <span aria-hidden="true" ref={pulseRef} className={`entry-pulse ${long ? 'long' : 'short'}`} />
        <svg className={`pos-entry-link ${long ? 'long' : 'short'}`} aria-hidden="true"><path ref={entryConnector} /></svg>
        <button type="button" ref={pills.entry} className={`pos-pill entry ${long ? 'long' : 'short'}`}
          title={tr("Spravovat pozici · vstup {0} · SL kryje {1} %", fmtPrice(position.entry), covered)}
          aria-label={tr("Spravovat {0} · {1} · SL kryje {2} %", symbol, position.sizeStr, covered)}
          onClick={showManagement} onContextMenu={forwardMenu}>
          <span className="pos-side">{long ? 'LONG' : 'SHORT'}</span>
          <span className="pos-size">{position.sizeStr}</span>
          <span className={`pos-pnl ${pnl >= 0 ? 'up' : 'down'}`}>
            {fmtUsd(pnl)}
            <small>{margin ? fmtPct((pnl / margin) * 100) : ''}</small>
          </span>
          <span className={`pos-coverage ${covered < 100 ? 'uncovered' : ''}`}>SL {covered}%</span>
        </button>
        {tpPrice ? level('tp', tpPrice) : null}
        {shownSplitTps.map((o, idx) => {
          const isBusy = Boolean(pending[`${symbol}:tp:${o.orderId}`]) || splitTpBusy;
          const isDragging = drag?.kind === 'partialTp' && drag.orderId === o.orderId;
          const est = pnlAt(o.shownPrice, o.qtyNum);
          return (
            <div
              key={o.orderId}
              ref={(el) => (el ? splitTpPills.current.set(o.orderId, el) : splitTpPills.current.delete(o.orderId))}
              className={`pos-pill level tp split-tp-pill ${isBusy ? 'busy' : ''} ${isDragging ? 'dragging' : ''}`}
              data-order-id={o.orderId}
              onContextMenu={forwardMenu}
            >
              <TradeLineGrip {...grip('partialTp', o, isBusy)} className="split-sl-grip" label={`TP ${idx + 1} · ${fmtPrice(o.shownPrice)}`}>
                <span className="split-sl-label">
                  <b>TP {idx + 1}</b> {fmtPrice(o.shownPrice)} <small>{o.qtyStr} ({fmtSharePct(o.livePct)} %)</small>
                </span>
                <span className={est >= 0 ? 'up' : 'down'}>{fmtUsd(est)}</span>
              </TradeLineGrip>
            </div>
          );
        })}
        {slPrice ? level('sl', slPrice) : null}
        {shownSplits.map((o, idx) => {
          const isBusy = Boolean(pending[`${symbol}:sl:${o.orderId}`]) || splitBusy;
          const isDragging = drag?.kind === 'partial' && drag.orderId === o.orderId;
          const est = pnlAt(o.shownPrice, o.qtyNum);
          return (
            <div
              key={o.orderId}
              ref={(el) => (el ? splitPills.current.set(o.orderId, el) : splitPills.current.delete(o.orderId))}
              className={`pos-pill level sl split-sl-pill ${isBusy ? 'busy' : ''} ${isDragging ? 'dragging' : ''}`}
              data-order-id={o.orderId}
              onContextMenu={forwardMenu}
            >
              <TradeLineGrip {...grip('partial', o, isBusy)} className="split-sl-grip" label={`SL ${idx + 1} · ${fmtPrice(o.shownPrice)}`}>
                <span className="split-sl-label">
                  <b>SL {idx + 1}</b> {fmtPrice(o.shownPrice)} <small>{o.qtyStr} ({fmtSharePct(o.livePct)} %)</small>
                </span>
                <span className={est >= 0 ? 'up' : 'down'}>{fmtUsd(est)}</span>
              </TradeLineGrip>
            </div>
          );
        })}
      </div>
      {drag && !drag.sent && live > 0 && (() => {
        const part = [...splitSls, ...splitTps].find(o => o.orderId === drag.orderId);
        return <div className="drag-impact">{fmtPrice(drag.price)} · {fmtPct((drag.price / live - 1) * 100)} {tr("od ceny · odhad PnL")} {fmtUsd(pnlAt(drag.price, part?.qtyNum))}</div>;
      })()}
      <StopLossDialog
        open={dialogOpen}
        onOpenChange={handleDialogOpenChange}
        symbol={symbol}
        side={position.side}
        levels={dialogLevels}
        positionSize={position.sizeStr}
        currentPrice={live}
        busy={splitBusy}
        error={dialogError}
        onSave={handleSaveSplitSl}
      />
    </>
  );
}
