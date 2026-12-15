import { useLanguage } from '../useLanguage.js';
import { tr } from '../i18n.js';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Ruler, X } from 'lucide-react';
import {
  buildRulerPath,
  clampPointToPlot,
  computeLabelPosition,
  formatRulerDiff,
  formatRulerPercent,
  formatRulerPrice,
  pointToAnchor,
  projectMeasurement,
  readPlotMetrics,
} from '../chart-ruler.js';

const DRAG_THRESHOLD_PX = 4;
const KB_STEP_PX = 12;
const KB_STEP_FAST_PX = 36;
const KB_STEP_FINE_PX = 2;

const readSeriesPrecision = (series) => {
  try {
    const precision = series?.options?.()?.priceFormat?.precision;
    return Number.isInteger(precision) && precision >= 0 ? precision : undefined;
  } catch {
    return undefined;
  }
};

const projectionSignature = (proj) => {
  if (!proj) return 'null';
  const r = (n) => Math.round(n * 2);
  return `${proj.visible ? 1 : 0}|${r(proj.startX)}|${r(proj.startY)}|${r(proj.endX)}|${r(proj.endY)}|${proj.move.direction}|${proj.move.pct.toFixed(6)}`;
};

export const ChartRuler = React.memo(function ChartRuler({ chartRef, seriesRef, boxRef, symbol, interval }) {
  useLanguage();
  const [active, setActive] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [measurement, setMeasurement] = useState(null);
  const [plot, setPlot] = useState(() => readPlotMetrics(chartRef.current, boxRef.current));
  const [projected, setProjected] = useState(null);
  const [announcement, setAnnouncement] = useState('');

  const surfaceRef = useRef(null);
  const toggleBtnRef = useRef(null);
  const labelRef = useRef(null);
  const dragRef = useRef(null);
  const pendingStartRef = useRef(null);
  const kbCursorRef = useRef(null);
  const measurementRef = useRef(null);
  const plotRef = useRef(plot);
  const lastProjSigRef = useRef('null');
  const syncRafRef = useRef(null);
  const announceTimerRef = useRef(null);

  measurementRef.current = measurement;
  plotRef.current = plot;

  const announce = useCallback((text) => {
    setAnnouncement(text);
    if (announceTimerRef.current) clearTimeout(announceTimerRef.current);
    announceTimerRef.current = setTimeout(() => {
      announceTimerRef.current = null;
      setAnnouncement('');
    }, 1400);
  }, []);

  useEffect(
    () => () => {
      if (announceTimerRef.current) clearTimeout(announceTimerRef.current);
      if (syncRafRef.current != null) cancelAnimationFrame(syncRafRef.current);
    },
    [],
  );

  const releaseCaptureById = useCallback((pointerId) => {
    const el = surfaceRef.current;
    if (!el || pointerId == null) return;
    try {
      if (el.hasPointerCapture?.(pointerId)) el.releasePointerCapture(pointerId);
    } catch {
      /* ignore release errors */
    }
  }, []);

  const syncPlot = useCallback(() => {
    const next = readPlotMetrics(chartRef.current, boxRef.current);
    const prev = plotRef.current;
    if (
      prev.width !== next.width ||
      prev.height !== next.height ||
      prev.rightAxis !== next.rightAxis ||
      prev.bottomAxis !== next.bottomAxis
    ) {
      plotRef.current = next;
      setPlot(next);
    }
    return next;
  }, [chartRef, boxRef]);

  const syncProjection = useCallback(
    (overrideMeasurement, overridePlot) => {
      const m = overrideMeasurement !== undefined ? overrideMeasurement : measurementRef.current;
      const p = overridePlot || syncPlot();
      const next = m ? projectMeasurement(m, chartRef.current, seriesRef.current, p) : null;
      const sig = projectionSignature(next);
      if (sig !== lastProjSigRef.current) {
        lastProjSigRef.current = sig;
        setProjected(next);
      }
      return next;
    },
    [chartRef, seriesRef, syncPlot],
  );

  const scheduleSync = useCallback(() => {
    if (syncRafRef.current != null) return;
    syncRafRef.current = requestAnimationFrame(() => {
      syncRafRef.current = null;
      syncProjection();
    });
  }, [syncProjection]);

  const applyMeasurement = useCallback(
    (next) => {
      measurementRef.current = next;
      setMeasurement(next);
      return syncProjection(next);
    },
    [syncProjection],
  );

  const cancelGesture = useCallback(() => {
    if (dragRef.current) {
      releaseCaptureById(dragRef.current.pointerId);
      dragRef.current = null;
    }
    pendingStartRef.current = null;
    kbCursorRef.current = null;
    setDragging(false);
  }, [releaseCaptureById]);

  const deactivateRuler = useCallback(
    ({ restoreFocus = false } = {}) => {
      cancelGesture();
      setActive(false);
      measurementRef.current = null;
      setMeasurement(null);
      lastProjSigRef.current = 'null';
      setProjected(null);
      if (restoreFocus) {
        requestAnimationFrame(() => toggleBtnRef.current?.focus());
      }
    },
    [cancelGesture],
  );

  // Reset measurement and deactivate ruler whenever the symbol or interval changes.
  useEffect(() => {
    deactivateRuler();
  }, [symbol, interval, deactivateRuler]);

  // Keep plot geometry synced on container resize and axis size changes ONLY while the ruler is active or shown.
  const hasMeasurement = measurement != null;
  const needsPlot = active || hasMeasurement;
  useEffect(() => {
    if (!needsPlot) return undefined;
    const chart = chartRef.current;
    const box = boxRef.current;
    if (!chart || !box) return undefined;

    syncPlot();
    const ts = chart.timeScale?.();
    const onSize = () => scheduleSync();
    ts?.subscribeSizeChange?.(onSize);

    let ro = null;
    if (typeof ResizeObserver === 'function') {
      ro = new ResizeObserver(() => scheduleSync());
      ro.observe(box);
    }

    return () => {
      try {
        ts?.unsubscribeSizeChange?.(onSize);
      } catch {
        /* chart disposed */
      }
      ro?.disconnect();
    };
  }, [needsPlot, chartRef, boxRef, syncPlot, scheduleSync]);

  // Re-project measurement on any chart repaint (pan, zoom, price-axis drag, live autoscale).
  // Attached ONLY while a measurement exists; zero idle rAF polling.
  useEffect(() => {
    if (!hasMeasurement) return undefined;
    const chart = chartRef.current;
    const series = seriesRef.current;
    if (!chart || !series) return undefined;

    syncProjection();

    const ts = chart.timeScale?.();
    const onRange = () => scheduleSync();
    ts?.subscribeVisibleLogicalRangeChange?.(onRange);

    const primitive = {
      updateAllViews: () => scheduleSync(),
    };
    const attached = typeof series.attachPrimitive === 'function';
    if (attached) {
      try {
        series.attachPrimitive(primitive);
      } catch {
        /* fallback to range & size listeners */
      }
    }

    return () => {
      try {
        ts?.unsubscribeVisibleLogicalRangeChange?.(onRange);
      } catch {
        /* chart disposed */
      }
      if (attached && typeof series.detachPrimitive === 'function') {
        try {
          series.detachPrimitive(primitive);
        } catch {
          /* series disposed */
        }
      }
    };
  }, [hasMeasurement, chartRef, seriesRef, syncProjection, scheduleSync]);

  // Tool coordination: deactivate when another chart tool ('level' | 'tpsl') activates.
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return undefined;
    const onToolActivate = (event) => {
      const tool = event?.detail?.tool;
      if (tool && tool !== 'ruler') {
        deactivateRuler();
      }
    };
    box.addEventListener('chart:tool-activate', onToolActivate);
    return () => box.removeEventListener('chart:tool-activate', onToolActivate);
  }, [boxRef, deactivateRuler]);

  // Escape closes/clears ruler; window blur cleans up any active pointer capture/drag.
  useEffect(() => {
    if (!active && !hasMeasurement) return undefined;
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      deactivateRuler({ restoreFocus: true });
      announce(tr("Měření zrušeno"));
    };
    const onBlur = () => {
      const drag = dragRef.current;
      if (!drag) return;
      releaseCaptureById(drag.pointerId);
      dragRef.current = null;
      pendingStartRef.current = null;
      setDragging(false);
      applyMeasurement(drag.prevMeasurement ?? null);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('blur', onBlur);
    };
  }, [active, hasMeasurement, deactivateRuler, releaseCaptureById, applyMeasurement, announce]);

  // Forward wheel zoom to the chart canvas when ruler surface is active (and not dragging).
  useEffect(() => {
    const surface = surfaceRef.current;
    if (!active || !surface) return undefined;
    const onWheel = (event) => {
      if (dragRef.current) return;
      const target = chartRef.current?.chartElement?.();
      if (!target) return;
      event.preventDefault();
      const forwarded = new WheelEvent('wheel', {
        deltaX: event.deltaX,
        deltaY: event.deltaY,
        deltaZ: event.deltaZ,
        deltaMode: event.deltaMode,
        clientX: event.clientX,
        clientY: event.clientY,
        ctrlKey: event.ctrlKey,
        shiftKey: event.shiftKey,
        altKey: event.altKey,
        metaKey: event.metaKey,
        bubbles: true,
        cancelable: true,
      });
      target.dispatchEvent(forwarded);
    };
    surface.addEventListener('wheel', onWheel, { passive: false });
    return () => surface.removeEventListener('wheel', onWheel);
  }, [active, chartRef]);

  // Keep label size fresh and re-clamp inline position immediately if rendered width/height differs.
  const labelSizeRef = useRef({ width: 152, height: 46 });
  useLayoutEffect(() => {
    const el = labelRef.current;
    if (!el || !projected?.visible) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    if (w > 0 && h > 0) {
      labelSizeRef.current = { width: w, height: h };
      const clamped = computeLabelPosition(projected, plot, labelSizeRef.current);
      const nextLeft = `${clamped.left}px`;
      const nextTop = `${clamped.top}px`;
      if (el.style.left !== nextLeft) el.style.left = nextLeft;
      if (el.style.top !== nextTop) el.style.top = nextTop;
    }
  }, [projected, plot]);

  const localPointFromEvent = useCallback(
    (event) => {
      const box = boxRef.current || surfaceRef.current;
      if (!box) return { x: 0, y: 0 };
      const rect = box.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    },
    [boxRef],
  );

  const handleToggle = useCallback(
    (event) => {
      if (active) {
        deactivateRuler();
        announce(tr("Pravítko vypnuto"));
        return;
      }
      syncPlot();
      cancelGesture();
      setActive(true);
      boxRef.current?.dispatchEvent(new CustomEvent('chart:tool-activate', { detail: { tool: 'ruler' } }));
      if (event?.detail === 0) {
        requestAnimationFrame(() => surfaceRef.current?.focus());
      }
      announce(tr("Pravítko zapnuto. Táhni mezi dvěma cenami nebo použij šipky a Enter."));
    },
    [active, deactivateRuler, syncPlot, cancelGesture, boxRef, announce],
  );

  const handleClear = useCallback(() => {
    deactivateRuler({ restoreFocus: true });
    announce(tr("Měření vymazáno"));
  }, [deactivateRuler, announce]);

  const handlePointerDown = useCallback(
    (event) => {
      if (event.button !== 0 || !event.isPrimary) return;
      const currentPlot = syncPlot();
      const local = localPointFromEvent(event);
      const anchor = pointToAnchor(local, chartRef.current, seriesRef.current, currentPlot);
      if (!anchor) return;

      event.preventDefault();
      event.stopPropagation();
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        /* synthetic events in tests may not support capture */
      }

      kbCursorRef.current = clampPointToPlot(local, currentPlot);
      dragRef.current = {
        pointerId: event.pointerId,
        startClientX: event.clientX,
        startClientY: event.clientY,
        startAnchor: anchor,
        moved: false,
        prevMeasurement: measurementRef.current,
      };
    },
    [syncPlot, localPointFromEvent, chartRef, seriesRef],
  );

  const handlePointerMove = useCallback(
    (event) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;

      const dist = Math.hypot(event.clientX - drag.startClientX, event.clientY - drag.startClientY);
      if (!drag.moved && dist < DRAG_THRESHOLD_PX) return;

      if (!drag.moved) {
        drag.moved = true;
        pendingStartRef.current = null;
        setDragging(true);
      }

      event.preventDefault();
      event.stopPropagation();

      const currentPlot = plotRef.current;
      const local = localPointFromEvent(event);
      const endAnchor = pointToAnchor(local, chartRef.current, seriesRef.current, currentPlot);
      if (!endAnchor) return;

      kbCursorRef.current = clampPointToPlot(local, currentPlot);
      applyMeasurement({ start: drag.startAnchor, end: endAnchor });
    },
    [localPointFromEvent, chartRef, seriesRef, applyMeasurement],
  );

  const handlePointerUp = useCallback(
    (event) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;

      dragRef.current = null;
      releaseCaptureById(event.pointerId);
      setDragging(false);

      event.preventDefault();
      event.stopPropagation();

      const currentPlot = plotRef.current;
      const local = localPointFromEvent(event);
      const endAnchor = pointToAnchor(local, chartRef.current, seriesRef.current, currentPlot);

      if (drag.moved) {
        const finalMeasurement = endAnchor
          ? { start: drag.startAnchor, end: endAnchor }
          : measurementRef.current;
        if (finalMeasurement) {
          const proj = applyMeasurement(finalMeasurement);
          if (proj) announce(tr("Změřeno {0}", formatRulerPercent(proj.move.pct)));
        }
        return;
      }

      // Single-pointer accessibility fallback: two-click placement without dragging.
      const clickAnchor = endAnchor || drag.startAnchor;
      if (!pendingStartRef.current) {
        pendingStartRef.current = clickAnchor;
        applyMeasurement({ start: clickAnchor, end: clickAnchor });
        announce(tr("Počáteční bod nastaven. Klikni na koncový bod nebo táhni."));
      } else {
        const next = { start: pendingStartRef.current, end: clickAnchor };
        pendingStartRef.current = null;
        const proj = applyMeasurement(next);
        if (proj) announce(tr("Změřeno {0}", formatRulerPercent(proj.move.pct)));
      }
    },
    [releaseCaptureById, localPointFromEvent, chartRef, seriesRef, applyMeasurement, announce],
  );

  const handlePointerAbort = useCallback(
    (event) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;

      dragRef.current = null;
      releaseCaptureById(event.pointerId);
      setDragging(false);
      pendingStartRef.current = null;
      applyMeasurement(drag.prevMeasurement ?? null);
    },
    [releaseCaptureById, applyMeasurement],
  );

  const handleSurfaceKeyDown = useCallback(
    (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        deactivateRuler({ restoreFocus: true });
        announce(tr("Měření zrušeno"));
        return;
      }

      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        event.stopPropagation();
        deactivateRuler({ restoreFocus: true });
        announce(tr("Měření vymazáno"));
        return;
      }

      const currentPlot = syncPlot();
      if (!(currentPlot.width > 0) || !(currentPlot.height > 0)) return;

      const step = event.shiftKey ? KB_STEP_FAST_PX : event.altKey ? KB_STEP_FINE_PX : KB_STEP_PX;
      let dx = 0;
      let dy = 0;
      if (event.key === 'ArrowLeft') dx = -step;
      else if (event.key === 'ArrowRight') dx = step;
      else if (event.key === 'ArrowUp') dy = -step;
      else if (event.key === 'ArrowDown') dy = step;

      if (dx !== 0 || dy !== 0) {
        event.preventDefault();
        event.stopPropagation();

        const base = kbCursorRef.current || {
          x: Math.round(currentPlot.width / 2),
          y: Math.round(currentPlot.height / 2),
        };
        const nextCursor = clampPointToPlot({ x: base.x + dx, y: base.y + dy }, currentPlot);
        kbCursorRef.current = nextCursor;

        const anchor = pointToAnchor(nextCursor, chartRef.current, seriesRef.current, currentPlot);
        if (!anchor) return;

        const startAnchor = pendingStartRef.current || measurementRef.current?.start || anchor;
        if (!pendingStartRef.current && !measurementRef.current) {
          pendingStartRef.current = anchor;
        }
        const proj = applyMeasurement({ start: startAnchor, end: anchor });
        if (proj) announce(tr("Změna {0}", formatRulerPercent(proj.move.pct)));
        return;
      }

      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        event.stopPropagation();

        const cursor = kbCursorRef.current || {
          x: Math.round(currentPlot.width / 2),
          y: Math.round(currentPlot.height / 2),
        };
        kbCursorRef.current = clampPointToPlot(cursor, currentPlot);
        const anchor = pointToAnchor(kbCursorRef.current, chartRef.current, seriesRef.current, currentPlot);
        if (!anchor) return;

        if (!pendingStartRef.current) {
          pendingStartRef.current = anchor;
          applyMeasurement({ start: anchor, end: anchor });
          announce(tr("Počáteční bod nastaven. Šipkami vyber koncovou cenu a potvrď Enter."));
        } else {
          const next = { start: pendingStartRef.current, end: anchor };
          pendingStartRef.current = null;
          const proj = applyMeasurement(next);
          if (proj) announce(tr("Změřeno {0}", formatRulerPercent(proj.move.pct)));
        }
      }
    },
    [syncPlot, chartRef, seriesRef, deactivateRuler, applyMeasurement, announce],
  );

  const direction = projected?.move?.direction || '';
  const precision = readSeriesPrecision(seriesRef.current);
  const pathD = projected ? buildRulerPath(projected.startX, projected.startY, projected.endX, projected.endY) : '';
  const labelPos = projected?.visible ? computeLabelPosition(projected, plot, labelSizeRef.current) : null;

  return (
    <div className={`ruler-layer${active ? ' active' : ''}${direction ? ` ${direction}` : ''}`}>
      {projected && plot.width > 0 && plot.height > 0 && (
        <svg
          className="ruler-svg"
          width={plot.width}
          height={plot.height}
          viewBox={`0 0 ${plot.width} ${plot.height}`}
          aria-hidden="true"
          style={{
            left: 0,
            top: 0,
            width: `${plot.width}px`,
            height: `${plot.height}px`,
          }}
        >
          <rect
            className="ruler-area"
            x={projected.rect.x}
            y={projected.rect.y}
            width={projected.rect.width}
            height={projected.rect.height}
          />
          <path className="ruler-path" d={pathD} fill="none" />
          <circle className="ruler-point start" cx={projected.startX} cy={projected.startY} r={4} />
          <circle className="ruler-point end" cx={projected.endX} cy={projected.endY} r={4} />
        </svg>
      )}

      {active && plot.width > 0 && plot.height > 0 && (
        <div
          ref={surfaceRef}
          className={`ruler-surface${dragging ? ' dragging' : ''}`}
          role="application"
          tabIndex={0}
          aria-label={tr("Plocha měření pohybu ceny. Táhni mezi dvěma cenami nebo použij šipky a Enter, Esc zruší.")}
          style={{
            left: 0,
            top: 0,
            width: `${plot.width}px`,
            height: `${plot.height}px`,
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerAbort}
          onLostPointerCapture={handlePointerAbort}
          onKeyDown={handleSurfaceKeyDown}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
        />
      )}

      {projected?.visible && labelPos && (
        <div
          ref={labelRef}
          className="ruler-label"
          style={{
            left: `${labelPos.left}px`,
            top: `${labelPos.top}px`,
          }}
        >
          <div className="ruler-percent">{formatRulerPercent(projected.move.pct)}</div>
          <div className="ruler-prices">
            {formatRulerPrice(projected.move.startPrice, precision)} → {formatRulerPrice(projected.move.endPrice, precision)} (
            {formatRulerDiff(projected.move.diff, precision)})
          </div>
        </div>
      )}

      {active && !measurement && <div className="ruler-hint">{tr("Táhni mezi dvěma cenami · Esc zruší")}</div>}

      <div
        className="ruler-tools"
        style={{
          right: `${Math.max(0, plot.rightAxis) + 8}px`,
          bottom: `${Math.max(0, plot.bottomAxis) + 8}px`,
        }}
      >
        {measurement && (
          <button
            type="button"
            className="ruler-clear"
            aria-label={tr("Vymazat měření")}
            title={tr("Vymazat měření")}
            onClick={handleClear}
          >
            <X size={13} aria-hidden="true" />
          </button>
        )}
        <button
          ref={toggleBtnRef}
          type="button"
          className={`ruler-tool${active ? ' active' : ''}`}
          aria-label={tr("Změřit pohyb ceny")}
          title={tr("Změřit pohyb ceny")}
          aria-pressed={active}
          onClick={handleToggle}
        >
          <Ruler size={14} aria-hidden="true" />
        </button>
      </div>

      <div className="sr-only" aria-live="polite">
        {announcement}
      </div>
    </div>
  );
});
