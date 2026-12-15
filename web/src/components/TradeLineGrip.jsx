import { tr } from '../i18n.js';
import React, { useEffect, useRef } from 'react';
import { GripHorizontal } from 'lucide-react';
import { roundToTick } from '../splitSl.js';

const plain = (event) => !event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey;

/** Shares one gesture between a price label and the thin hit area at the same price. */
export function TradeLineGrip({
  label, price, tickSize, boxRef, chartRef, seriesRef, disabled,
  onPreview, onMove, onCancel, className = '', children,
}) {
  const active = useRef(null);
  const lastDrag = useRef(-Infinity);
  const button = useRef(null);

  useEffect(() => () => active.current?.abort(), []);

  const ambiguous = (event) => {
    const target = event.currentTarget;
    if (!target.matches('.trade-line-hit')) return false;
    const here = target.getBoundingClientRect();
    return [...boxRef.current.parentElement.querySelectorAll('.trade-line-hit')].some((other) => {
      if (other === target || getComputedStyle(other).visibility !== 'visible') return false;
      const rect = other.getBoundingClientRect();
      return rect.width > 0 && Math.abs(rect.top - here.top) < here.height;
    });
  };

  const begin = (event) => {
    if (disabled || active.current || event.button !== 0 || !event.isPrimary || !plain(event) || ambiguous(event)) return;
    const box = boxRef.current;
    const series = seriesRef.current;
    const anchor = series?.priceToCoordinate(price);
    if (!box || anchor == null) return;
    event.preventDefault();
    event.stopPropagation();
    button.current?.focus({ preventScroll: true });

    const startY = event.clientY;
    const pointer = event.pointerId;
    let moved = false;
    const controller = new AbortController();
    active.current = controller;
    const newPrice = (event) => {
      const rect = box.getBoundingClientRect();
      const pane = chartRef.current?.paneSize();
      const y = anchor + event.clientY - startY;
      if (!pane || event.clientY < rect.top || event.clientY >= rect.top + pane.height ||
          y < 0 || y >= pane.height) return null;
      const next = roundToTick(series.coordinateToPrice(y), tickSize);
      return next > 0 ? next : null;
    };
    const finish = (event) => {
      if (event && event.pointerId !== pointer) return;
      active.current = null;
      controller.abort();
      if (moved) lastDrag.current = performance.now();
      const next = moved && event?.type === 'pointerup' ? newPrice(event) : null;
      if (next != null && next !== price) onMove(next);
      else if (moved) onPreview(null);
    };
    const { signal } = controller;
    window.addEventListener('pointermove', (event) => {
      if (event.pointerId !== pointer || (!moved && Math.abs(event.clientY - startY) < 4)) return;
      moved = true;
      const next = newPrice(event);
      if (next != null) onPreview(next);
    }, { signal });
    window.addEventListener('pointerup', finish, { signal });
    window.addEventListener('pointercancel', finish, { signal });
    window.addEventListener('blur', () => finish(), { signal });
    box.addEventListener('chart:tool-activate', () => finish(), { signal });
  };
  const cancel = (event) => {
    if (disabled || active.current || !plain(event) || performance.now() - lastDrag.current < 600 || ambiguous(event)) return;
    event.preventDefault();
    event.stopPropagation();
    onCancel();
  };
  const bindings = { onPointerDown: begin, onDoubleClick: (event) => { if (event.button === 0) cancel(event); } };

  const hint = tr("Přetáhni pro posun · dvojklik nebo Delete pro zrušení");
  return <>
    <span className="trade-line-hit" aria-hidden="true" title={hint} {...bindings} />
    <button
      type="button" ref={button} className={`pos-grip trade-line-grip ${className}`}
      aria-label={label} aria-keyshortcuts="Delete" aria-disabled={disabled || undefined} title={hint}
      {...bindings} onKeyDown={(event) => { if (event.key === 'Delete' && !event.repeat) cancel(event); }}
    >
      <GripHorizontal size={13} aria-hidden="true" />
      {children}
    </button>
  </>;
}
