import { tr, decimalPoint } from '../i18n.js';
import { message } from '../translate-message.js';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { LineStyle } from 'lightweight-charts';
import { Bell, BellOff, Crosshair, Minus, ShieldAlert, SlidersHorizontal, X } from 'lucide-react';
import { useData, useUi } from '../store.js';
import { breakEvenPrice, closePlan } from '../demo/trade-math.mjs';
import { closeBusy, addAlert, cancelSplitSl, cancelSplitTp, clearAlerts, closePosition, moveAlert, removeAlert, setTpSl, setQuickSl, setQuickTp } from '../server.js';
import { baseOf, fmtCloseAction, fmtPct, fmtPrice, fmtUsd } from '../format.js';
import { computeSlCoverage, getPositionSplitSls, getPositionSplitTps } from '../splitSl.js';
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
export function AlertLayer({ chartRef, seriesRef, boxRef, symbol, theme }) {
  const hasAlerts = useData((s) => s.alerts.some((a) => a.symbol === symbol));
  return hasAlerts ? <AlertContent {...{ chartRef, seriesRef, boxRef, symbol, theme }} /> : null;
}

function AlertContent({ chartRef, seriesRef, boxRef, symbol, theme }) {
  const all = useData((s) => s.alerts);
  const alerts = all.filter((a) => a.symbol === symbol);
  const price = useData((s) => s.prices[symbol]?.[0]);
  const pending = useData((s) => s.pending);
  const round = useTick(symbol);
  const [drag, setDrag] = useState(null); // { id, price, sent }

  const pills = useRef(new Map()); // id -> element
  const values = useRef(new Map()); // id -> price the pill follows
  const lines = useRef(new Map()); // id -> native price line
  const syncRef = useRef(null);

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

  // Pills follow their price on chart updates without idle 60fps rAF or per-frame layout reads.
  const count = shown.length;
  useEffect(() => {
    if (!count) return undefined;
    const chart = chartRef?.current;
    const series = seriesRef.current;
    if (!series) return undefined;
    let raf = null;
    let cachedH = 0;
    const place = () => {
      raf = null;
      const paneH = typeof chart?.paneSize === 'function' ? chart.paneSize().height : 0;
      const h = paneH > 0 ? paneH : (cachedH || (cachedH = boxRef.current?.clientHeight || 0));
      for (const [id, el] of pills.current) {
        const p = values.current.get(id);
        const y = p ? series.priceToCoordinate(p) : null;
        if (y == null || y < -10 || y > h + 10) {
          if (el.style.visibility !== 'hidden') el.style.visibility = 'hidden';
        } else {
          const transform = `translateY(${Math.round(y)}px) translateY(-50%)`;
          if (el.style.visibility !== 'visible') el.style.visibility = 'visible';
          if (el.style.transform !== transform) el.style.transform = transform;
        }
      }
    };
    const schedule = () => {
      if (raf == null) raf = requestAnimationFrame(place);
    };
    const primitive = { updateAllViews: schedule };
    const attached = typeof series.attachPrimitive === 'function';
    if (attached) series.attachPrimitive(primitive);
    const ro = typeof ResizeObserver === 'function' && boxRef.current
      ? new ResizeObserver(() => { cachedH = 0; schedule(); })
      : null;
    if (ro) ro.observe(boxRef.current);
    syncRef.current = schedule;
    schedule();
    return () => {
      syncRef.current = null;
      if (raf != null) cancelAnimationFrame(raf);
      ro?.disconnect();
      if (attached && seriesRef.current === series) {
        try { series.detachPrimitive(primitive); } catch { /* disposed */ }
      }
    };
  }, [count, chartRef, seriesRef, boxRef]);

  useEffect(() => {
    syncRef.current?.();
  }, [key]);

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
            <span className="pos-grip" onPointerDown={startDrag(a)} title={tr("Přetáhni pro posun alertu")}>
              <Bell size={12} />
              {fmtPrice(a.price)}
              {dist != null && <span className="alert-dist">{fmtPct(dist)}</span>}
            </span>
            <button className="pos-x" onClick={() => removeAlert(a)} aria-label={tr("Smazat alert")}>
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
export function ChartMenu({ seriesRef, boxRef, symbol, trade = true, onNewLevel, onManageLevels, onEditLevel }) {
  const orderType = useUi((s) => s.orderType);
  const slippage = useUi((s) => s.slippage);
  const [menu, setMenu] = useState(null);
  const [more, setMore] = useState(false);
  const [preview, setPreview] = useState('');
  const fee = useUi(s => s.breakEvenFee);
  const closing = useData(s => closeBusy(s, symbol)); // { x, y, price }
  const ref = useRef(null);
  const round = useTick(symbol);
  const position = useData((s) => s.positions.find((p) => p.symbol === symbol));
  const live = useData((s) => menu ? s.prices[symbol]?.[0] : undefined) ?? position?.mark;
  const canTrade = useData((s) => s.connected && s.settings.canTrade);
  const alertCount = useData((s) => s.alerts.filter((a) => a.symbol === symbol).length);
  const slBusy = useData((s) => Boolean(s.pending[`${symbol}:splitSl`]));
  const tpBusy = useData((s) => Boolean(s.pending[`${symbol}:splitTp`]));
  const orders = useData((s) => (menu ? s.orders : null));
  const market = useData((s) => s.marketsBySymbol?.[symbol]);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return undefined;
    const open = (x, y, price, entry, trigger) => {
      const r = box.getBoundingClientRect();
      const state = useData.getState();
      const pos = trade && state.positions.find(p => p.symbol === symbol);
      const ref = state.prices[symbol]?.[0] ?? pos?.mark;
      const isTp = pos && (pos.side === 'Buy' ? price > ref : price < ref);
      setPreview('');
      setMore(false);
      setMenu({ x, y, w: r.width, h: r.height, price, entry, trigger, isTp,
        original: pos && { id: pos.id, side: pos.side, size: pos.sizeStr, entry: pos.entry } });
    };
    const onEntry = (e) => {
      const r = box.getBoundingClientRect();
      const anchor = e.detail.trigger.getBoundingClientRect();
      open(anchor.left - r.left, anchor.top - r.top, e.detail.price, true, e.detail.trigger);
    };
    const onMenu = (e) => {
      e.preventDefault();
      const r = box.getBoundingClientRect();
      const p = seriesRef.current?.coordinateToPrice(e.clientY - r.top);
      if (!(p > 0)) return;
      open(e.clientX - r.left, e.clientY - r.top, round(p), false);
    };
    const onLevelMenu = (e) => {
      const level = useUi.getState().levels.find(l => l.id === e.detail?.id && l.symbol === symbol);
      if (!level) return;
      const r = box.getBoundingClientRect();
      setMenu({ x: e.detail.clientX - r.left, y: e.detail.clientY - r.top, w: r.width, h: r.height,
        price: level.price, levelId: level.id, trigger: e.detail.trigger });
    };
    box.addEventListener('chart:manage-position', onEntry);
    box.addEventListener('contextmenu', onMenu);
    box.addEventListener('chart:level-menu', onLevelMenu);
    return () => {
      box.removeEventListener('chart:manage-position', onEntry);
      box.removeEventListener('contextmenu', onMenu);
      box.removeEventListener('chart:level-menu', onLevelMenu);
    };
  }, [boxRef, seriesRef, round, symbol, trade]);

  useEffect(() => setMenu(null), [symbol]);
  useLayoutEffect(() => {
    const prev = menu?.original;
    if (prev && (!position || position.id !== prev.id || position.side !== prev.side || position.sizeStr !== prev.size || position.entry !== prev.entry)) setMenu(null);
  }, [menu, position]);

  useEffect(() => {
    if (!menu) return undefined;
    const close = (e) => {
      if (e.type === 'keydown' && e.key !== 'Escape') return;
      if ((e.type === 'pointerdown' || e.type === 'wheel') && ref.current?.contains(e.target)) return;
      if (e.type === 'keydown') menu.trigger?.focus({ preventScroll: true });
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

  // Show the menu in a bottom corner, away from where the user clicked, so it does not
  // cover the price action: click on the right half -> bottom left, otherwise bottom right
  // (next to the price axis). A dashed marker keeps the clicked price visible meanwhile.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !menu) return;
    const box = boxRef.current;
    const axisW = box?.querySelector('tr td:last-child')?.offsetWidth || 70;
    const axisH = box?.querySelector('tr:last-child')?.offsetHeight || 28;
    const right = menu.x < menu.w / 2;
    const left = right ? Math.max(4, menu.w - axisW - el.offsetWidth - 6) : 6;
    const top = Math.max(4, menu.h - axisH - el.offsetHeight - 6);
    el.style.transform = `translate(${left}px, ${top}px)`;
    el.style.visibility = 'visible';
    if (menu.entry && !more) el.querySelector('.cm-more')?.focus({ preventScroll: true });
    if (menu.levelId) el.querySelector('button')?.focus({ preventScroll: true });
  }, [menu, more]);

  if (!menu) return null;
  const p = menu.price;
  const marker = !menu.entry && <div className="cm-marker" style={{ top: Math.round(menu.y) }} aria-hidden="true" />;
  const run = (fn) => () => {
    menu.trigger?.focus({ preventScroll: true });
    fn();
    setMenu(null);
  };

  if (menu.levelId) return (<>
    {marker}
    <div ref={ref} className="chart-menu level-menu" role="menu" aria-label={tr("Vodorovná čára")}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault(); e.stopPropagation();
          menu.trigger?.focus({ preventScroll: true }); setMenu(null);
        } else if (e.key === 'Tab') {
          menu.trigger?.focus({ preventScroll: true }); setMenu(null);
        } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
          e.preventDefault();
          const items = [...ref.current.querySelectorAll('button:not(:disabled)')];
          const i = items.indexOf(document.activeElement);
          const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : (i + (e.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length;
          items[next]?.focus({ preventScroll: true });
        }
      }}>
      <div className="cm-head"><Minus size={13} /> {baseOf(symbol)} {fmtPrice(p)}</div>
      <button type="button" className="cm-item alert" role="menuitem" tabIndex={-1} onClick={run(() => addAlert(symbol, p))}>
        <Bell size={14} /> {tr("Přidat cenový alert")}
      </button>
      <button type="button" className="cm-item" role="menuitem" tabIndex={-1} onClick={run(() => onEditLevel?.(menu.levelId))}>
        <SlidersHorizontal size={14} /> {tr("Upravit čáru")}
      </button>
      <button type="button" className="cm-item" role="menuitem" tabIndex={-1} onClick={run(() => {
        useUi.getState().removeLevel(menu.levelId);
        boxRef.current?.parentElement.querySelector('.level-tool')?.focus({ preventScroll: true });
      })}>
        <X size={14} /> {tr("Smazat čáru")}
      </button>
    </div>
  </>);

  let tpsl = null;
  // Watchlist charts: alerts and lines only, never TP/SL or closing.
  const managing = Boolean(position && trade && menu.original);
  if (managing) {
    const long = position.side === 'Buy';
    const pnl = (p - position.entry) * position.size * (long ? 1 : -1);
    const validTp = Number.isFinite(live) && (long ? p > live : p < live);
    const validSl = Number.isFinite(live) && (long ? p < live : p > live);
    const splits = getPositionSplitSls(orders || [], position);
    const splitTps = getPositionSplitTps(orders || [], position);
    const coverage = computeSlCoverage(position, splits, market);
    const be = breakEvenPrice(position, market?.tickSize, fee);
    const beDisabled = !be || !live || (long ? be >= live : be <= live) ||
      (position.sl && (long ? position.sl >= be : position.sl <= be)) || splits.length > 0;
    const hint = splits.length ? tr("Rozdělené SL zachováš v nabídce Další.") :
      beDisabled ? tr("Cena ještě nedosáhla cíle nebo je současný SL výhodnější.") :
      tr("SL na {0} pro celou pozici{1}", fmtPrice(be), fee ? ' ' + tr("včetně odhadu poplatků") : '');
    const beButton = <button type="button" className="cm-be" disabled={!canTrade || slBusy || beDisabled}
      onClick={run(() => setQuickSl(symbol, be, 100, position, { entry: position.entry, sl: position.sl, fee }))} title={hint}
      aria-label={tr("Stop loss na vstup {0}", be ? fmtPrice(be) : '')}>BE{fee ? '+' : ''}</button>;
    tpsl = (
      <>
        <div className="cm-head cm-trade-head">
          <span title={`${symbol} · ${fmtPrice(p)}`}>{preview || `${baseOf(symbol)} ${long ? 'Long' : 'Short'} ${position.sizeStr} · ${fmtPrice(p)}`}</span>
          {beButton}
          <button type="button" className="cm-more" aria-expanded={more} onClick={() => { setMore(!more); setPreview(''); }}>{more ? tr("Zpět") : tr("Další…")}</button>
        </div>
        {more && <div className="cm-label">{tr("SL kryje")} {coverage.hasFullSl ? 100 : Math.min(100, Math.floor(coverage.coveragePct))} % · {hint}</div>}
        {!more && !menu.entry && menu.isTp && <div className={`cm-row cm-tp-row ${validTp ? '' : 'cm-row-off'}`} role="group" aria-label={tr("Take profit na {0}", fmtPrice(p))}>
          <span>Take profit</span>
          {[25, 50, 75, 100].map((pct) => (
            <button type="button" key={pct} className="cm-pct"
              disabled={!canTrade || tpBusy || !validTp}
              aria-label={tr("Dát take profit {0} % pozice na {1}", pct, fmtPrice(p))}
              title={validTp ? tr("TP {0} % pozice na {1} · odhad {2}", pct, fmtPrice(p), fmtUsd(pnl * (pct / 100))) : tr("TP musí být {0} aktuální cenou", long ? tr("nad") : tr("pod"))}
              onClick={run(() => setQuickTp(symbol, p, pct, position))}>
              {pct}%
            </button>
          ))}
        </div>}
        {!more && !menu.entry && !menu.isTp && <div className={`cm-row cm-stop-row ${validSl ? '' : 'cm-row-off'}`} role="group" aria-label={tr("Stop loss na {0}", fmtPrice(p))}>
          <span>Stop loss</span>
          {[25, 50, 75, 100].map((pct) => (
            <button type="button" key={pct} className="cm-pct"
              disabled={!canTrade || slBusy || !validSl}
              aria-label={tr("Dát stop loss {0} % pozice na {1}", pct, fmtPrice(p))}
              title={validSl ? tr("SL {0} % pozice na {1} · zbytek zůstane na ostatních SL", pct, fmtPrice(p)) : tr("SL musí být {0} aktuální cenou", long ? tr("pod") : tr("nad"))}
              onClick={run(() => setQuickSl(symbol, p, pct, position))}>
              {pct}%
            </button>
          ))}
        </div>}
        {!more && menu.entry && <button className="cm-item cm-protect" disabled={!canTrade || slBusy}
          onClick={run(() => boxRef.current?.dispatchEvent(new CustomEvent('chart:open-split-sl', { detail: { symbol } })))}>
          <ShieldAlert size={14} /> {tr("Spravovat SL · krytí")} {coverage.hasFullSl ? 100 : Math.min(100, Math.floor(coverage.coveragePct))} %
        </button>}
        {more && <>
        <button className="cm-item cm-remainder" disabled={!canTrade || closing}
          title={tr("Zavřít jen stejnou nebo menší virtuální pozici se stejnou vstupní cenou a směrem.")}
          onClick={run(() => closePosition(symbol, 100, true, position))}>
          {tr("Ověřit a zavřít zbytek ·")} {orderType === 'Limit' ? `IOC ${String(slippage).replace('.', decimalPoint)} %` : tr("trhem")}
        </button>
        <button className="cm-item" disabled={!canTrade || slBusy} onClick={run(() => boxRef.current?.dispatchEvent(new CustomEvent('chart:open-split-sl', { detail: { symbol } })))}>
          <ShieldAlert size={14} />
          <span>{splits.length ? tr("Upravit stop loss…") : tr("Spravovat stop loss…")}</span>
          <span className="cm-aside">{splits.length ? tr("{0} části", splits.length) : position.sl ? fmtPrice(position.sl) : tr("není")}</span>
        </button>
        {position.tp ? (
          <button className="cm-item" disabled={!canTrade} onClick={run(() => setTpSl(symbol, { tp: null }, { expectedSide: position.side, expectedPrice: position.tp }))}>
            <X size={14} />
            <span>{tr("Zrušit take profit")}</span>
            <span className="cm-aside">{fmtPrice(position.tp)}</span>
          </button>
        ) : null}
        {splitTps.map((o, i) => (
          <button key={o.orderId} className="cm-item cm-split-cancel" disabled={!canTrade || tpBusy} onClick={run(() => cancelSplitTp(symbol, o.orderId))}>
            <X size={14} />
            <span>{tr("Zrušit TP")} {i + 1}</span>
            <span className="cm-aside">{fmtPrice(o.triggerPrice)} · {o.qtyStr}</span>
          </button>
        ))}
        {position.sl ? (
          <button className="cm-item" disabled={!canTrade} onClick={run(() => setTpSl(symbol, { sl: null }, { expectedSide: position.side, expectedPrice: position.sl }))}>
            <X size={14} />
            <span>{tr("Zrušit stop loss")}</span>
            <span className="cm-aside">{fmtPrice(position.sl)}</span>
          </button>
        ) : null}
        {splits.map((o, i) => (
          <button key={o.orderId} className="cm-item cm-split-cancel" disabled={!canTrade || slBusy} onClick={run(() => cancelSplitSl(symbol, o.orderId))}>
            <X size={14} />
            <span>{tr("Zrušit SL")} {i + 1}</span>
            <span className="cm-aside">{fmtPrice(o.triggerPrice)} · {o.qtyStr}</span>
          </button>
        ))}
        </>}
        {!more && <div className="cm-row cm-close-row" role="group" aria-label={orderType === 'Limit' ? tr("Zavřít pozici limitem {0} %", String(slippage).replace('.', decimalPoint)) : tr("Zavřít pozici trhem")}>
          <span>{tr("Zavřít teď")}<small>{orderType === 'Limit' ? `IOC ${String(slippage).replace('.', decimalPoint)} %` : 'market'}</small></span>
          {[25, 50, 75, 100].map((pct) => {
            let plan, error;
            try { plan = closePlan(position, market, pct); } catch (e) { error = message(e.message); }
            const detail = error || tr("Zavřít {0} · zbude {1} {2}", plan.qty, plan.remaining, baseOf(symbol));
            const title = error || fmtCloseAction(pct, orderType, slippage) + ' · ' + detail;
            return <button key={pct} className="cm-pct" disabled={!canTrade || closing || !!error}
              onMouseEnter={() => setPreview(detail)} onMouseLeave={() => setPreview('')}
              onFocus={() => setPreview(detail)} onBlur={() => setPreview('')}
              onClick={run(() => closePosition(symbol, pct, false, position))} title={title} aria-label={title}>
              {pct}%
            </button>;
          })}
        </div>}
      </>
    );
  }

  const dist = live ? ((p - live) / live) * 100 : null;
  return (<>
    {marker}
    <div ref={ref} className={`chart-menu ${managing ? 'trade-menu' : ''} ${more ? 'more' : ''}`} role="menu" onContextMenu={(e) => e.preventDefault()}>
      {tpsl}
      {!managing && <div className="cm-head">
        <Crosshair size={13} />
        {baseOf(symbol)} {fmtPrice(p)}
        {dist != null && <span className="cm-aside">{fmtPct(dist)}</span>}
      </div>}
      {(!managing || more) && <>
      <button className="cm-item alert" onClick={run(() => addAlert(symbol, p))}>
        <Bell size={14} />
        <span>{tr("Alert na")} {fmtPrice(p)}</span>
        <span className="cm-aside">{dist == null ? '' : dist > 0 ? tr("↑ nad") : tr("↓ pod")}</span>
      </button>
      <button className="cm-item" onClick={run(() => onNewLevel(p))}>
        <Minus size={14} /> {tr("Vodorovná čára na")} {fmtPrice(p)}
      </button>
      {onManageLevels && (
        <button className="cm-item" onClick={run(onManageLevels)}>
          <SlidersHorizontal size={14} /> {tr("Spravovat čáry")}
        </button>
      )}
      {alertCount > 0 && (
        <button className="cm-item" onClick={run(() => clearAlerts(symbol))}>
          <BellOff size={14} />
          <span>{tr("Smazat alerty")} {baseOf(symbol)}</span>
          <span className="cm-aside">{alertCount}</span>
        </button>
      )}
      </>}
    </div>
  </>);
}
