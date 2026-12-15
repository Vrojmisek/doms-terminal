import { tr } from '../i18n.js';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LineStyle } from 'lightweight-charts';
import { isActivePlainLimit } from '../demo/limit-orders.mjs';
import { useData } from '../store.js';
import { changeChartLimit } from '../server.js';
import { fmtPct, fmtUsd } from '../format.js';
import { fmtTickPrice } from '../splitSl.js';
import { placePositionLabel } from '../position-labels.js';
import { TradeLineGrip } from './TradeLineGrip.jsx';

export function ChartLimitOrders({ symbol, chartRef, seriesRef, boxRef, theme }) {
  const orders = useData((s) => s.orders);
  const connected = useData((s) => s.connected);
  const canTrade = useData((s) => s.settings.canTrade);
  const pending = useData((s) => s.pending);
  const tickSize = useData((s) => s.marketsBySymbol?.[symbol]?.tickSize);
  const active = useMemo(() => connected ? orders.filter((o) => o.symbol === symbol && isActivePlainLimit(o)) : [],
    [connected, orders, symbol]);
  const hasOrders = active.length > 0;
  const [preview, setPreview] = useState(null);
  const live = useData(s => preview ? s.prices[symbol]?.[0] : null);
  const position = useData(s => preview ? s.positions.find(p => p.symbol === symbol) : null);
  const prices = useRef(new Map());
  const lines = useRef(new Map());
  const pills = useRef(new Map());
  const layer = useRef(null);
  const sync = useRef(null);

  prices.current = new Map(active.map((order) => [order.orderId, preview?.id === order.orderId ? preview.price : order.price]));

  useEffect(() => {
    if (!hasOrders) return;
    const series = seriesRef.current;
    const chart = chartRef.current;
    let frame = null;
    const place = () => {
      frame = null;
      const { width, height } = chart.paneSize();
      layer.current?.style.setProperty('--trade-plot-width', `${width}px`);
      const obstacles = [];
      for (const [id, pill] of pills.current) {
        const price = prices.current.get(id);
        const y = price == null ? null : series.priceToCoordinate(price);
        if (y == null || y < 0 || y >= height) {
          pill.style.visibility = 'hidden';
          continue;
        }
        const placement = placePositionLabel(y, 26, obstacles, height);
        if (!placement) continue;
        const { y: labelY } = placement;
        obstacles.push({ y: labelY, height: 26 });
        pill.style.transform = `translateY(${labelY}px) translateY(-50%)`;
        pill.style.setProperty('--trade-hit-offset', `${y - labelY}px`);
        pill.style.visibility = 'visible';
      }
    };
    const schedule = () => { if (frame === null) frame = requestAnimationFrame(place); };
    const primitive = { updateAllViews: schedule };
    series.attachPrimitive(primitive);
    sync.current = schedule;
    schedule();
    return () => {
      sync.current = null;
      if (frame !== null) cancelAnimationFrame(frame);
      if (seriesRef.current === series) series.detachPrimitive(primitive);
    };
  }, [hasOrders, chartRef, seriesRef]);

  useEffect(() => {
    const series = seriesRef.current;
    const colors = getComputedStyle(document.documentElement);
    for (const order of active) {
      const id = order.orderId;
      const opts = {
        title: order.side === 'Buy' ? 'Long limit' : 'Short limit',
        price: prices.current.get(id),
        color: colors.getPropertyValue(order.side === 'Buy' ? '--long' : '--short').trim(),
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
      };
      const line = lines.current.get(id);
      if (line) line.applyOptions(opts);
      else lines.current.set(id, series.createPriceLine(opts));
    }
    for (const [id, line] of lines.current) {
      if (prices.current.has(id)) continue;
      series.removePriceLine(line);
      lines.current.delete(id);
    }
    sync.current?.();
  }, [active, preview, seriesRef, theme]);

  useEffect(() => {
    const series = seriesRef.current;
    return () => {
      if (seriesRef.current === series) {
        for (const line of lines.current.values()) series.removePriceLine(line);
      }
      lines.current.clear();
    };
  }, [seriesRef]);

  if (!hasOrders) return null;
  return (
    <div className="pos-layer pending-limit-layer" ref={layer}>
      {preview && live > 0 && (() => {
        const o = active.find(o => o.orderId === preview.id);
        if (!o) return null;
        const qty = Number(o.leavesQty);
        const estimate = o.reduceOnly && position
          ? tr("odhad PnL") + ' ' + fmtUsd((preview.price - position.entry) * qty * (position.side === 'Buy' ? 1 : -1))
          : tr("hodnota") + ' ' + fmtUsd(preview.price * qty);
        return <div className="drag-impact">{fmtTickPrice(preview.price, tickSize)} · {fmtPct((preview.price / live - 1) * 100)} {tr("od ceny ·")} {estimate}</div>;
      })()}
      {active.map((order) => {
        const id = order.orderId;
        const busy = Boolean(pending[`order:${id}`]);
        const long = order.side === 'Buy';
        const name = order.reduceOnly ? tr("Limit zavření") : long ? 'Long limit' : 'Short limit';
        const value = fmtTickPrice(prices.current.get(id), tickSize);
        const showPreview = (price) => setPreview(price === null ? null : { id, price });
        return (
          <div
            key={id}
            ref={(el) => { if (el) pills.current.set(id, el); else pills.current.delete(id); }}
            className={`pos-pill level pending-limit-pill ${preview?.id === order.orderId ? 'dragging' : ''} ${long ? 'tp' : 'sl'} ${busy ? 'busy' : ''}`}
            data-order-id={id}
            onContextMenu={(event) => {
              event.preventDefault();
              event.stopPropagation();
              boxRef.current?.dispatchEvent(new MouseEvent('contextmenu', {
                bubbles: true, cancelable: true, clientX: event.clientX, clientY: event.clientY,
              }));
            }}
          >
            <TradeLineGrip
              {...{ chartRef, seriesRef, boxRef, tickSize }} price={order.price} label={`${name} ${value}`}
              disabled={!canTrade || !tickSize || busy} onPreview={showPreview}
              onMove={async (price) => {
                showPreview(price);
                try { await changeChartLimit(order, price); }
                finally { setPreview((current) => current?.id === id ? null : current); }
              }}
              onCancel={() => changeChartLimit(order, null)}
            >
              <b>{name}</b> {value} <small>{order.leavesQty}</small>
            </TradeLineGrip>
          </div>
        );
      })}
    </div>
  );
}
