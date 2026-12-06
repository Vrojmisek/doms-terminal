import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LineStyle } from 'lightweight-charts';
import { GripHorizontal, X } from 'lucide-react';
import { useData } from '../store.js';
import { amendSplitSl, cancelSplitSl, closePosition, setSplitSl, setTpSl } from '../server.js';
import { fmtPct, fmtPrice, fmtUsd } from '../format.js';
import {
  buildDialogLevels,
  computeSlCoverage,
  decimalsOf,
  fmtSharePct,
  getPositionSplitSls,
  roundToTick,
  validateSplitSlDraft,
} from '../splitSl.js';
import { StopLossDialog } from './StopLossDialog.jsx';

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/**
 * Open position drawn on the chart:
 *  - entry line with live PnL, split-SL trigger, coverage badge and close 25/50/75/100 %
 *  - take profit / full stop loss / individual split stop loss lines: move by dragging, remove with ×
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

  const [arm, setArm] = useState(null); // 'tp' | 'sl' while waiting for a click in the chart
  const [drag, setDrag] = useState(null); // { kind: 'tp'|'sl'|'partial', orderId?, price, sent? }
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogError, setDialogError] = useState('');
  const armRef = useRef(null);
  armRef.current = arm;

  const pills = { entry: useRef(null), tp: useRef(null), sl: useRef(null), preview: useRef(null) };
  const splitPills = useRef(new Map()); // orderId -> DOM element
  const previewText = useRef(null);
  const values = useRef({ split: new Map() }); // prices the pills follow, read every frame
  const lines = useRef({}); // native price lines: entry, tp, sl
  const splitLines = useRef(new Map()); // orderId -> native price line

  const splitSls = useMemo(() => getPositionSplitSls(orders, position), [orders, position]);
  const coverage = useMemo(() => computeSlCoverage(position, splitSls, market), [position, splitSls, market]);
  const dialogLevels = useMemo(() => buildDialogLevels(position, splitSls, market), [position, splitSls, market]);

  const long = position?.side === 'Buy';
  const dir = long ? 1 : -1;
  const live = price ?? position?.mark;
  const pnlAt = (p, qty = position?.size || 0) => (position ? (p - position.entry) * qty * dir : 0);
  const pnl = position && Number.isFinite(live) ? pnlAt(live) : position?.pnl;
  const margin = position ? (position.entry * position.size) / (position.leverage || 1) : 0;
  const tpPrice = drag?.kind === 'tp' ? drag.price : position?.tp;
  const slPrice = drag?.kind === 'sl' ? drag.price : position?.sl;
  const hasSplitSls = splitSls.length > 0;
  const splitBusy = Boolean(pending[`${symbol}:splitSl`]);

  const shownSplits = splitSls.map((o) =>
    drag?.kind === 'partial' && drag.orderId === o.orderId ? { ...o, shownPrice: drag.price } : { ...o, shownPrice: o.triggerPrice },
  );

  values.current = {
    entry: position?.entry,
    tp: tpPrice,
    sl: slPrice,
    preview: values.current.preview,
    split: new Map(shownSplits.map((o) => [o.orderId, o.shownPrice])),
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
    },
    [seriesRef, symbol],
  );

  // Coordinate chart tool activation with ChartRuler and right-click Split SL menu events on boxRef.
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return undefined;
    const onToolActivate = (e) => {
      if (e.detail?.tool && e.detail.tool !== 'tpsl') {
        setArm(null);
        setDrag((d) => (d && !d.sent ? null : d));
      }
    };
    const onOpenSplit = (e) => {
      if (e.detail?.symbol && e.detail.symbol !== symbol) return;
      setArm(null);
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
    const positionEl = (el, p, series, h) => {
      if (!el) return;
      const y = p && series ? series.priceToCoordinate(p) : null;
      if (y == null || y < -10 || y > h + 10) {
        if (el.style.visibility !== 'hidden') el.style.visibility = 'hidden';
      } else {
        const transform = `translateY(${Math.round(y)}px) translateY(-50%)`;
        if (el.style.visibility !== 'visible') el.style.visibility = 'visible';
        if (el.style.transform !== transform) el.style.transform = transform;
      }
    };
    const tick = () => {
      const series = seriesRef.current;
      const h = boxRef.current?.clientHeight || 0;
      for (const kind of ['entry', 'tp', 'sl', 'preview']) {
        positionEl(pills[kind].current, values.current[kind], series, h);
      }
      for (const [id, el] of splitPills.current) {
        positionEl(el, values.current.split.get(id), series, h);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [position ? 1 : 0, seriesRef, boxRef]);

  // Placing TP/SL: preview follows the crosshair, a click in the chart sets it.
  useEffect(() => {
    const chart = chartRef.current;
    const series = seriesRef.current;
    if (!chart || !series || !arm) return undefined;
    const onMove = (param) => {
      if (!param.point) return;
      const p = series.coordinateToPrice(param.point.y);
      values.current.preview = p;
      if (previewText.current && p) {
        previewText.current.textContent = `${arm.toUpperCase()} ${fmtPrice(p)} · ${fmtUsd(pnlAt(p))}`;
      }
    };
    const onClick = (param) => {
      if (!param.point) return;
      const p = series.coordinateToPrice(param.point.y);
      if (p > 0) setTpSl(symbol, { [arm]: p });
      setArm(null);
    };
    const onKey = (e) => e.key === 'Escape' && setArm(null);
    chart.subscribeCrosshairMove(onMove);
    chart.subscribeClick(onClick);
    window.addEventListener('keydown', onKey);
    return () => {
      chart.unsubscribeCrosshairMove(onMove);
      chart.unsubscribeClick(onClick);
      window.removeEventListener('keydown', onKey);
      values.current.preview = null;
    };
  }, [arm, chartRef, seriesRef, symbol, position?.entry, position?.size]);

  // After a drag is sent, keep the line where it was dropped until the server answers.
  useEffect(() => {
    if (!drag?.sent) return;
    if (drag.kind === 'partial') {
      if (!pending[`${symbol}:sl:${drag.orderId}`]) setDrag(null);
    } else if (!pending[`${symbol}:tpsl:${drag.kind}`]) {
      setDrag(null);
    }
  }, [drag, pending, symbol]);

  useEffect(() => {
    setArm(null);
    setDrag(null);
    setDialogOpen(false);
    setDialogError('');
  }, [symbol]);

  if (!position) return null;

  const toggleArm = (nextKind) => {
    const next = arm === nextKind ? null : nextKind;
    if (next) {
      boxRef.current?.dispatchEvent(new CustomEvent('chart:tool-activate', { detail: { tool: 'tpsl' } }));
    }
    setArm(next);
  };

  const openSplitDialog = () => {
    setArm(null);
    setDialogError('');
    setDialogOpen(true);
  };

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

  // Plain render function (not a component) so the pill keeps its DOM node between renders.
  const level = (kind, value) => {
    const est = pnlAt(value);
    const busy = Boolean(pending[`${symbol}:tpsl:${kind}`]);
    return (
      <div key={kind} ref={pills[kind]} className={`pos-pill level ${kind} ${busy ? 'busy' : ''}`}>
        <span className="pos-grip" onPointerDown={startDrag(kind)} title="Přetáhni pro posun">
          <GripHorizontal size={13} />
          <b>{kind.toUpperCase()}</b> {fmtPrice(value)}
          <span className={est >= 0 ? 'up' : 'down'}>{fmtUsd(est)}</span>
        </span>
        {kind === 'sl' && (
          <button
            type="button"
            className="split-sl-edit"
            disabled={!canTrade || busy || splitBusy}
            onClick={openSplitDialog}
            title="Upravit úrovně stop lossu"
            aria-label="Spravovat SL"
          >
            {hasSplitSls ? 'Upravit SL' : 'Spravovat SL'}
          </button>
        )}
        <button
          type="button"
          className="pos-x"
          disabled={!canTrade || busy}
          onClick={() => setTpSl(symbol, { [kind]: null })}
          aria-label={`Zrušit ${kind.toUpperCase()}`}
        >
          <X size={12} />
        </button>
      </div>
    );
  };

  return (
    <>
      <div className={`pos-layer ${arm ? 'arming' : ''}`}>
        <div ref={pills.entry} className={`pos-pill entry ${long ? 'long' : 'short'}`}>
          <span className="pos-side">{long ? 'LONG' : 'SHORT'}</span>
          <span className="pos-size">{position.sizeStr}</span>
          <span className={`pos-pnl ${pnl >= 0 ? 'up' : 'down'}`}>
            {fmtUsd(pnl)}
            <small>{margin ? fmtPct((pnl / margin) * 100) : ''}</small>
          </span>
          {!position.tp && (
            <button
              type="button"
              className="pos-btn tp"
              disabled={!canTrade}
              onClick={() => toggleArm('tp')}
              aria-pressed={arm === 'tp'}
            >
              +TP
            </button>
          )}
          {!position.sl && !hasSplitSls && (
            <button
              type="button"
              className="pos-btn sl"
              disabled={!canTrade}
              onClick={() => toggleArm('sl')}
              aria-pressed={arm === 'sl'}
            >
              +SL
            </button>
          )}
          <button
            type="button"
            className="pos-btn sl split-sl-edit"
            disabled={!canTrade || splitBusy}
            onClick={openSplitDialog}
            title="Upravit úrovně stop lossu"
          >
            {hasSplitSls ? 'Upravit SL' : 'Spravovat SL'}
          </button>
          {coverage.incomplete && (
            <span
              className="split-sl-coverage"
              title={`Aktivní SL pokrývá jen ${fmtSharePct(coverage.coveragePct)} % pozice (zbývá nepokryto ${coverage.uncoveredQty.toFixed(market?.qtyStep ? decimalsOf(market.qtyStep) : 4).replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '')})`}
            >
              kryje {Math.round(coverage.coveragePct)} %
            </span>
          )}
          <span className="pos-close">
            {[25, 50, 75, 100].map((pct) => {
              const busy = Boolean(pending[`${symbol}:close:${pct}`]);
              return (
                <button
                  key={pct}
                  type="button"
                  className="pos-btn"
                  disabled={!canTrade || busy}
                  onClick={() => closePosition(symbol, pct)}
                  title={`Zavřít ${pct} % trhem`}
                >
                  {busy ? '…' : `${pct}%`}
                </button>
              );
            })}
          </span>
        </div>
        {tpPrice ? level('tp', tpPrice) : null}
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
            >
              <span className="pos-grip split-sl-grip" onPointerDown={startPartialDrag(o)} title="Přetáhni pro posun části SL">
                <GripHorizontal size={13} />
                <span className="split-sl-label">
                  <b>SL {idx + 1}</b> {fmtPrice(o.shownPrice)} <small>{o.qtyStr} ({fmtSharePct(o.livePct)} %)</small>
                </span>
                <span className={est >= 0 ? 'up' : 'down'}>{fmtUsd(est)}</span>
              </span>
              <button
                type="button"
                className="split-sl-edit"
                disabled={!canTrade || isBusy}
                onClick={openSplitDialog}
                title="Upravit rozdělený stop loss"
                aria-label="Upravit rozdělený stop loss"
              >
                Upravit SL
              </button>
              <button
                type="button"
                className="pos-x split-sl-remove"
                disabled={!canTrade || isBusy}
                onClick={() => cancelSplitSl(symbol, o.orderId)}
                aria-label={`Zrušit část SL ${o.qtyStr} na ${fmtPrice(o.shownPrice)}`}
                title="Zrušit tuto část SL"
              >
                <X size={12} />
              </button>
            </div>
          );
        })}
        {arm && (
          <>
            <div ref={pills.preview} className={`pos-preview ${arm}`}>
              <span ref={previewText}>{arm.toUpperCase()}</span>
            </div>
            <div className="pos-hint">
              Klikni do grafu na cenu {arm === 'tp' ? 'take profitu' : 'stop lossu'} · Esc zruší
            </div>
          </>
        )}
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
