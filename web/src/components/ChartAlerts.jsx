import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { LineStyle } from 'lightweight-charts';
import { Bell, BellOff, Crosshair, Minus, SlidersHorizontal, Target, X } from 'lucide-react';
import { useData } from '../store.js';
import { addAlert, clearAlerts, closePosition, moveAlert, removeAlert, setTpSl, setQuickSl } from '../server.js';
import { baseOf, fmtPct, fmtPrice, fmtUsd } from '../format.js';
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** Rounds a chart price to the market's tick size. */
export function useTick(symbol) {
  const tickSize = useData((s) => s.marketsBySymbol?.[symbol]?.tickSize ?? s.markets.find((m) => m.symbol === symbol)?.tickSize);
  const tick = Number(tickSize) || 0;
  const decimals = tickSize && tickSize.includes('.') ? tickSize.replace(/0+$/, '').split('.')[1].length : 0;
  return useCallback((p) => (tick ? Number((Math.round(p / tick) * tick).toFixed(decimals)) : p), [tick, decimals]);
}

/**
 * Price alerts on the chart: dotted yellow line + pill on the right (distance, drag to move, × to remove).
 */
export function AlertLayer({ seriesRef, boxRef, symbol, theme }) {
  const hasAlerts = useData((s) => s.alerts.some((a) => a.symbol === symbol));
  return hasAlerts ? <AlertContent {...{ seriesRef, boxRef, symbol, theme }} /> : null;
}

function AlertContent({ seriesRef, boxRef, symbol, theme }) {
  const all = useData((s) => s.alerts);
  const alerts = all.filter((a) => a.symbol === symbol);
  const price = useData((s) => s.prices[symbol]?.[0]);
  const pending = useData((s) => s.pending);
  const round = useTick(symbol);
  const [drag, setDrag] = useState(null); // { id, price, sent }

  const pills = useRef(new Map()); // id -> element
  const values = useRef(new Map()); // id -> price the pill follows
  const lines = useRef(new Map()); // id -> native price line

  const shown = alerts.map((a) => (drag?.id === a.id ? { ...a, price: drag.price } : a));
  values.current = new Map(shown.map((a) => [a.id, a.price]));

  // Native dotted lines with price-axis labels.
  const key = shown.map((a) => `${a.id}:${a.price}`).join('|');
  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;
    const color = css('--coin');
    const keep = new Set();
    for (const a of shown) {
      keep.add(a.id);
      const opts = { price: a.price, color, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: true, title: '🔔' };
      const line = lines.current.get(a.id);
      if (line) line.applyOptions(opts);
      else lines.current.set(a.id, series.createPriceLine(opts));
    }
    for (const [id, line] of lines.current) {
      if (keep.has(id)) continue;
      series.removePriceLine(line);
      lines.current.delete(id);
    }
  }, [seriesRef, key, theme]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(
    () => () => {
      for (const line of lines.current.values()) {
        try {
          seriesRef.current?.removePriceLine(line);
        } catch {
          /* series already gone */
        }
      }
      lines.current = new Map();
    },
    [seriesRef, symbol],
  );

  // Pills follow their price every frame.
  const count = shown.length;
  useEffect(() => {
    if (!count) return undefined;
    let raf;
    const tick = () => {
      const series = seriesRef.current;
      const h = boxRef.current?.clientHeight || 0;
      for (const [id, el] of pills.current) {
        const p = values.current.get(id);
        const y = p && series ? series.priceToCoordinate(p) : null;
        if (y == null || y < -10 || y > h + 10) {
          if (el.style.visibility !== 'hidden') el.style.visibility = 'hidden';
        }
        else {
          const transform = `translateY(${Math.round(y)}px) translateY(-50%)`;
          if (el.style.visibility !== 'visible') el.style.visibility = 'visible';
          if (el.style.transform !== transform) el.style.transform = transform;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [count, seriesRef, boxRef]);

  useEffect(() => {
    if (drag?.sent && !pending[`alert:${drag.id}`]) setDrag(null);
  }, [drag, pending]);

  if (!shown.length) return null;

  const startDrag = (a) => (e) => {
    e.preventDefault();
    e.stopPropagation();
    const box = boxRef.current.getBoundingClientRect();
    let last = a.price;
    setDrag({ id: a.id, price: last });
    const move = (ev) => {
      const p = seriesRef.current.coordinateToPrice(ev.clientY - box.top);
      if (p > 0) {
        last = round(p);
        setDrag({ id: a.id, price: last });
      }
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      if (Math.abs(last - a.price) / a.price > 0.0002) {
        moveAlert(a, last);
        setDrag({ id: a.id, price: last, sent: true });
      } else setDrag(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  return (
    <div className="pos-layer">
      {shown.map((a) => {
        const dist = price ? ((a.price - price) / price) * 100 : null;
        return (
          <div
            key={a.id}
            ref={(el) => (el ? pills.current.set(a.id, el) : pills.current.delete(a.id))}
            className={`pos-pill alert ${pending[`alert:${a.id}`] ? 'busy' : ''}`}
          >
            <span className="pos-grip" onPointerDown={startDrag(a)} title="Přetáhni pro posun alertu">
              <Bell size={12} />
              {fmtPrice(a.price)}
              {dist != null && <span className="alert-dist">{fmtPct(dist)}</span>}
            </span>
            <button className="pos-x" onClick={() => removeAlert(a)} aria-label="Smazat alert">
              <X size={12} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Right-click menu on the chart: alert at the clicked price, TP/SL there, close 25–100 %.
 * On phones a long press opens it (browsers send contextmenu for it).
 */
export function ChartMenu({ seriesRef, boxRef, symbol, onNewLevel, onManageLevels }) {
  const [menu, setMenu] = useState(null); // { x, y, price }
  const ref = useRef(null);
  const round = useTick(symbol);
  const position = useData((s) => s.positions.find((p) => p.symbol === symbol));
  const live = useData((s) => menu ? s.prices[symbol]?.[0] : undefined) ?? position?.mark;
  const canTrade = useData((s) => s.connected && s.settings.canTrade);
  const alertCount = useData((s) => s.alerts.filter((a) => a.symbol === symbol).length);
  const slBusy = useData((s) => Boolean(s.pending[`${symbol}:splitSl`]));

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return undefined;
    const onMenu = (e) => {
      e.preventDefault();
      const r = box.getBoundingClientRect();
      const p = seriesRef.current?.coordinateToPrice(e.clientY - r.top);
      if (!(p > 0)) return;
      setMenu({ x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height, price: round(p) });
    };
    box.addEventListener('contextmenu', onMenu);
    return () => box.removeEventListener('contextmenu', onMenu);
  }, [boxRef, seriesRef, round]);

  useEffect(() => setMenu(null), [symbol]);

  useEffect(() => {
    if (!menu) return undefined;
    const close = (e) => {
      if (e.type === 'keydown' && e.key !== 'Escape') return;
      if ((e.type === 'pointerdown' || e.type === 'wheel') && ref.current?.contains(e.target)) return;
      setMenu(null);
    };
    window.addEventListener('pointerdown', close, true);
    window.addEventListener('keydown', close);
    window.addEventListener('wheel', close, true);
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('pointerdown', close, true);
      window.removeEventListener('keydown', close);
      window.removeEventListener('wheel', close, true);
      window.removeEventListener('blur', close);
    };
  }, [menu]);

  // Keep the menu inside the chart.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !menu) return;
    const left = Math.max(4, Math.min(menu.x, menu.w - el.offsetWidth - 4));
    const top = Math.max(4, Math.min(menu.y, menu.h - el.offsetHeight - 4));
    el.style.transform = `translate(${left}px, ${top}px)`;
    el.style.visibility = 'visible';
  }, [menu]);

  if (!menu) return null;
  const p = menu.price;
  const run = (fn) => () => {
    fn();
    setMenu(null);
  };

  let tpsl = null;
  if (position) {
    const long = position.side === 'Buy';
    const above = live ? p > live : null;
    const kind = above == null ? null : above === long ? 'tp' : 'sl';
    const pnl = (p - position.entry) * position.size * (long ? 1 : -1);
    const validSl = Number.isFinite(live) && (long ? p < live : p > live);
    tpsl = (
      <>
        <div className="cm-sep" />
        <div className="cm-label">
          Pozice {long ? 'LONG' : 'SHORT'} {position.sizeStr}
        </div>
        {kind === 'tp' && (
          <button className="cm-item tp" disabled={!canTrade} onClick={run(() => setTpSl(symbol, { tp: p }))}>
            <Target size={14} />
            <span>{position.tp ? 'Posunout take profit sem' : 'Take profit sem'}</span>
            <span className={`cm-aside ${pnl >= 0 ? 'up' : 'down'}`}>{fmtUsd(pnl)}</span>
          </button>
        )}
        <div className="cm-row cm-stop-row" role="group" aria-label={`Stop loss na ${fmtPrice(p)}`}>
          <span>Stop loss</span>
          {[25, 50, 75, 100].map((pct) => (
            <button type="button" key={pct} className="cm-pct"
              disabled={!canTrade || slBusy || !validSl}
              aria-label={`Dát stop loss ${pct} % pozice na ${fmtPrice(p)}`}
              title={validSl ? `SL ${pct} % pozice na ${fmtPrice(p)} · zbytek zůstane na ostatních SL` : `SL musí být ${long ? 'pod' : 'nad'} aktuální cenou`}
              onClick={run(() => setQuickSl(symbol, p, pct, position))}>
              {pct}%
            </button>
          ))}
        </div>
        {position.tp ? (
          <button className="cm-item" disabled={!canTrade} onClick={run(() => setTpSl(symbol, { tp: null }))}>
            <X size={14} />
            <span>Zrušit take profit</span>
            <span className="cm-aside">{fmtPrice(position.tp)}</span>
          </button>
        ) : null}
        {position.sl ? (
          <button className="cm-item" disabled={!canTrade} onClick={run(() => setTpSl(symbol, { sl: null }))}>
            <X size={14} />
            <span>Zrušit stop loss</span>
            <span className="cm-aside">{fmtPrice(position.sl)}</span>
          </button>
        ) : null}
        <div className="cm-row">
          <span>Zavřít trhem</span>
          {[25, 50, 75, 100].map((pct) => (
            <button key={pct} className="cm-pct" disabled={!canTrade} onClick={run(() => closePosition(symbol, pct))}>
              {pct}%
            </button>
          ))}
        </div>
      </>
    );
  }

  const dist = live ? ((p - live) / live) * 100 : null;
  return (
    <div ref={ref} className="chart-menu" role="menu" onContextMenu={(e) => e.preventDefault()}>
      <div className="cm-head">
        <Crosshair size={13} />
        {baseOf(symbol)} {fmtPrice(p)}
        {dist != null && <span className="cm-aside">{fmtPct(dist)}</span>}
      </div>
      <button className="cm-item alert" onClick={run(() => addAlert(symbol, p))}>
        <Bell size={14} />
        <span>Alert na {fmtPrice(p)}</span>
        <span className="cm-aside">{dist == null ? '' : dist > 0 ? '↑ nad' : '↓ pod'}</span>
      </button>
      <button className="cm-item" onClick={run(() => onNewLevel(p))}>
        <Minus size={14} /> Vodorovná čára na {fmtPrice(p)}
      </button>
      {onManageLevels && (
        <button className="cm-item" onClick={run(onManageLevels)}>
          <SlidersHorizontal size={14} /> Spravovat čáry
        </button>
      )}
      {alertCount > 0 && (
        <button className="cm-item" onClick={run(() => clearAlerts(symbol))}>
          <BellOff size={14} />
          <span>Smazat alerty {baseOf(symbol)}</span>
          <span className="cm-aside">{alertCount}</span>
        </button>
      )}
      {tpsl}
    </div>
  );
}
