import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LineStyle } from 'lightweight-charts';
import { GripHorizontal } from 'lucide-react';
import { useData, useUi } from '../store.js';
import { amendSplitSl, amendSplitTp, setSplitSl, setTpSl } from '../server.js';
import { fmtPct, fmtPrice, fmtUsd } from '../format.js';
import {
  buildDialogLevels,
  fmtSharePct,
  getPositionSplitSls,
  getPositionSplitTps,
  roundToTick,
  validateSplitSlDraft,
} from '../splitSl.js';
import { StopLossDialog } from './StopLossDialog.jsx';
import { readPlotMetrics } from '../chart-ruler.js';
import { placePositionLabel } from '../position-labels.js';

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/**
 * Open position drawn on the chart:
 *  - entry label: side, size and live PnL only, transparent to the mouse so the chart stays usable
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
  const entryConnector = useRef(null);
  const values = useRef({ split: new Map(), splitTp: new Map() }); // prices the pills follow, read every frame
  const lines = useRef({}); // native price lines: entry, tp, sl
  const splitLines = useRef(new Map()); // orderId -> native price line (SL)
  const splitTpLines = useRef(new Map()); // orderId -> native price line (TP)

  const splitSls = useMemo(() => getPositionSplitSls(orders, position), [orders, position]);
  const splitTps = useMemo(() => getPositionSplitTps(orders, position), [orders, position]);
  const dialogLevels = useMemo(() => buildDialogLevels(position, splitSls, market), [position, splitSls, market]);

  const long = position?.side === 'Buy';
  const dir = long ? 1 : -1;
  const live = price ?? position?.mark;
  const pnlAt = (p, qty = position?.size || 0) => (position ? (p - position.entry) * qty * dir : 0);
  const pnl = position && Number.isFinite(live) ? pnlAt(live) : position?.pnl;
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

  // Pills follow their price every frame (chart scroll/zoom/autoscale have no single event).
  useEffect(() => {
    if (!position) return undefined;
    let raf;
    const positionEl = (el, p, series, h, overrideY) => {
      if (!el) return;
      const y = p && series ? series.priceToCoordinate(p) : null;
      if (y == null || y < -10 || y > h + 10) {
        if (el.style.visibility !== 'hidden') el.style.visibility = 'hidden';
        return null;
      } else {
        const transform = `translateY(${Math.round(overrideY ?? y)}px) translateY(-50%)`;
        if (el.style.visibility !== 'visible') el.style.visibility = 'visible';
        if (el.style.transform !== transform) el.style.transform = transform;
        return y;
      }
    };
    // Plot height only changes on resize; reading it every frame forced a layout per frame.
    // Pill sizes are cached the same way; offsetHeight/offsetLeft reads were the next forced layout.
    let h = 0;
    let measuredAt = 0;
    let sizes = new WeakMap();
    const measure = () => {
      h = readPlotMetrics(chartRef.current, boxRef.current).height;
      measuredAt = performance.now();
      sizes = new WeakMap();
    };
    const sizeOf = (el) => {
      if (!el) return { height: 0, left: 0 };
      let size = sizes.get(el);
      if (!size) {
        size = { height: el.offsetHeight, left: el.offsetLeft };
        if (size.height > 0) sizes.set(el, size); // not laid out yet: measure again next frame
      }
      return size;
    };
    // The chart applies a resize a frame or two later, so keep re-measuring briefly after one.
    let resizedAt = 0;
    const ro = typeof ResizeObserver === 'function' && boxRef.current
      ? new ResizeObserver(() => { resizedAt = performance.now(); }) : null;
    if (ro) ro.observe(boxRef.current);
    const tick = () => {
      const series = seriesRef.current;
      const now = performance.now();
      if (!h || now - measuredAt > 1000 || now - resizedAt < 300) measure();
      const obstacles = [];
      for (const kind of ['tp', 'sl']) {
        const el = pills[kind].current;
        const y = positionEl(el, values.current[kind], series, h);
        if (y != null) obstacles.push({ y, height: sizeOf(el).height });
      }
      for (const [id, el] of splitPills.current) {
        const y = positionEl(el, values.current.split.get(id), series, h);
        if (y != null) obstacles.push({ y, height: sizeOf(el).height });
      }
      for (const [id, el] of splitTpPills.current) {
        const y = positionEl(el, values.current.splitTp.get(id), series, h);
        if (y != null) obstacles.push({ y, height: sizeOf(el).height });
      }
      const entry = pills.entry.current;
      const anchor = series?.priceToCoordinate(values.current.entry);
      const placement = placePositionLabel(anchor, sizeOf(entry).height, obstacles, h);
      const visibleAnchor = positionEl(entry, values.current.entry, series, h, placement?.y);
      const x = sizeOf(entry).left + 10;
      const path = visibleAnchor != null && placement && Math.abs(placement.offset) > 1
        ? `M ${x} ${Math.round(anchor)} V ${Math.round(placement.y)}` : '';
      if (entryConnector.current?.getAttribute('d') !== path) entryConnector.current?.setAttribute('d', path);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); ro?.disconnect(); };
  }, [position ? 1 : 0, chartRef, seriesRef, boxRef]);

  // Keep the line where it was dropped until the simulator confirms the new level.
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
  }, [symbol]);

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
      const msg = res?.msg || 'Stop loss se nepodařilo uložit. Zkontroluj skutečný stav příkazů.';
      setDialogError(msg);
      return { ok: false, msg };
    }
    return { ok: true };
  };

  const startDrag = (kind) => (e) => {
    if (!canTrade) return;
    e.preventDefault();
    e.stopPropagation();
    const box = boxRef.current.getBoundingClientRect();
    const toPrice = (ev) => seriesRef.current.coordinateToPrice(ev.clientY - box.top);
    let last = kind === 'tp' ? position.tp : position.sl;
    setDrag({ kind, price: last });
    const move = (ev) => {
      if (!seriesRef.current || !boxRef.current) return;
      const p = toPrice(ev);
      if (p > 0) {
        last = market?.tickSize ? roundToTick(p, market.tickSize) : p;
        setDrag({ kind, price: last });
      }
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      const before = kind === 'tp' ? position.tp : position.sl;
      if (last && Math.abs(last - before) / before > 0.0002) {
        setTpSl(symbol, { [kind]: last });
        setDrag({ kind, price: last, sent: true });
      } else setDrag(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const startPartialDrag = (o) => (e) => {
    if (!canTrade || pending[`${symbol}:sl:${o.orderId}`] || splitBusy) return;
    e.preventDefault();
    e.stopPropagation();
    const box = boxRef.current.getBoundingClientRect();
    const toPrice = (ev) => seriesRef.current.coordinateToPrice(ev.clientY - box.top);
    let last = o.triggerPrice;
    setDrag({ kind: 'partial', orderId: o.orderId, price: last });
    const move = (ev) => {
      if (!seriesRef.current || !boxRef.current) return;
      const p = toPrice(ev);
      if (p > 0) {
        last = market?.tickSize ? roundToTick(p, market.tickSize) : p;
        setDrag({ kind: 'partial', orderId: o.orderId, price: last });
      }
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      const before = o.triggerPrice;
      const tick = Number(market?.tickSize) || 0;
      const moved = tick ? Math.abs(last - before) >= tick * 0.5 : Math.abs(last - before) / before > 0.0002;
      if (last > 0 && moved) {
        amendSplitSl(symbol, o.orderId, last);
        setDrag({ kind: 'partial', orderId: o.orderId, price: last, sent: true });
      } else {
        setDrag(null);
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const startPartialTpDrag = (o) => (e) => {
    if (!canTrade || pending[`${symbol}:tp:${o.orderId}`] || splitTpBusy) return;
    e.preventDefault();
    e.stopPropagation();
    const box = boxRef.current.getBoundingClientRect();
    const toPrice = (ev) => seriesRef.current.coordinateToPrice(ev.clientY - box.top);
    let last = o.triggerPrice;
    setDrag({ kind: 'partialTp', orderId: o.orderId, price: last });
    const move = (ev) => {
      if (!seriesRef.current || !boxRef.current) return;
      const p = toPrice(ev);
      if (p > 0) {
        last = market?.tickSize ? roundToTick(p, market.tickSize) : p;
        setDrag({ kind: 'partialTp', orderId: o.orderId, price: last });
      }
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      const before = o.triggerPrice;
      const tick = Number(market?.tickSize) || 0;
      const moved = tick ? Math.abs(last - before) >= tick * 0.5 : Math.abs(last - before) / before > 0.0002;
      if (last > 0 && moved) {
        amendSplitTp(symbol, o.orderId, last);
        setDrag({ kind: 'partialTp', orderId: o.orderId, price: last, sent: true });
      } else {
        setDrag(null);
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  // Right-click on a draggable label opens the chart's own menu at that price.
  const forwardMenu = (e) => {
    e.preventDefault();
    e.stopPropagation();
    boxRef.current?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY }));
  };

  // Plain render function (not a component) so the pill keeps its DOM node between renders.
  const level = (kind, value) => {
    const est = pnlAt(value);
    const busy = Boolean(pending[`${symbol}:tpsl:${kind}`]);
    return (
      <div key={kind} ref={pills[kind]} className={`pos-pill level ${kind} ${busy ? 'busy' : ''}`} onContextMenu={forwardMenu}>
        <span className="pos-grip" onPointerDown={startDrag(kind)} title="Přetáhni pro posun · pravé tlačítko pro další volby">
          <GripHorizontal size={13} />
          <b>{kind.toUpperCase()}</b> {fmtPrice(value)}
          <span className={est >= 0 ? 'up' : 'down'}>{fmtUsd(est)}</span>
        </span>
      </div>
    );
  };

  return (
    <>
      <div className="pos-layer">
        <svg className={`pos-entry-link ${long ? 'long' : 'short'}`} aria-hidden="true"><path ref={entryConnector} /></svg>
        <div ref={pills.entry} className={`pos-pill entry ${long ? 'long' : 'short'}`} title={`Pozice · vstup ${fmtPrice(position.entry)} · pravé tlačítko v grafu pro TP, SL a zavření`}>
          <span className="pos-side">{long ? 'LONG' : 'SHORT'}</span>
          <span className="pos-size">{position.sizeStr}</span>
          <span className={`pos-pnl ${pnl >= 0 ? 'up' : 'down'}`}>
            {fmtUsd(pnl)}
            <small>{margin ? fmtPct((pnl / margin) * 100) : ''}</small>
          </span>
        </div>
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
              <span className="pos-grip split-sl-grip" onPointerDown={startPartialTpDrag(o)} title="Přetáhni pro posun části TP · pravé tlačítko pro další volby">
                <GripHorizontal size={13} />
                <span className="split-sl-label">
                  <b>TP {idx + 1}</b> {fmtPrice(o.shownPrice)} <small>{o.qtyStr} ({fmtSharePct(o.livePct)} %)</small>
                </span>
                <span className={est >= 0 ? 'up' : 'down'}>{fmtUsd(est)}</span>
              </span>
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
              <span className="pos-grip split-sl-grip" onPointerDown={startPartialDrag(o)} title="Přetáhni pro posun části SL">
                <GripHorizontal size={13} />
                <span className="split-sl-label">
                  <b>SL {idx + 1}</b> {fmtPrice(o.shownPrice)} <small>{o.qtyStr} ({fmtSharePct(o.livePct)} %)</small>
                </span>
                <span className={est >= 0 ? 'up' : 'down'}>{fmtUsd(est)}</span>
              </span>
            </div>
          );
        })}
      </div>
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
