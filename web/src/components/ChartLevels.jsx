import { useLanguage } from '../useLanguage.js';
import { tr } from '../i18n.js';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { LineStyle } from 'lightweight-charts';
import { GripHorizontal, LockKeyhole, Minus } from 'lucide-react';
import { useUi } from '../store.js';
import { ChartMenu, useTick } from './ChartAlerts.jsx';

const styles = { solid: LineStyle.Solid, dashed: LineStyle.Dashed, dotted: LineStyle.Dotted };

function LevelEditor({ level, levels, onSelect, onClose, round }) {
  const ref = useRef(null);
  const [draft, setDraft] = useState(level);
  const change = (patch) => setDraft((d) => ({ ...d, ...patch }));
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const save = (e) => {
    e.preventDefault();
    const price = round(Number(draft.price));
    if (!(price > 0) || !Number.isFinite(price)) return;
    useUi.getState().updateLevel(level.id, { ...draft, price, name: draft.name.trim() });
    onClose();
  };
  return (
    <dialog ref={ref} className="level-editor" aria-label={tr("Upravit vodorovnou čáru")} onCancel={onClose}>
      <form onSubmit={save}>
        <h3>{tr("Vodorovná čára ·")} {level.symbol}</h3>
        {levels.length > 1 && <label>{tr("Vybraná čára")}
          <select value={level.id} onChange={(e) => onSelect(e.target.value)}>
            {levels.map((l) => <option key={l.id} value={l.id}>{l.name || tr("Úroveň")} · {l.price}</option>)}
          </select>
        </label>}
        <label>{tr("Cena")}<input autoFocus type="number" step="any" required value={draft.price} onChange={(e) => change({ price: e.target.value })} /></label>
        <label>{tr("Název")}<input maxLength={40} value={draft.name} onChange={(e) => change({ name: e.target.value })} /></label>
        <label>{tr("Barva")}<input type="color" value={draft.color} onChange={(e) => change({ color: e.target.value })} /></label>
        <label>{tr("Tloušťka")}<select value={draft.width} onChange={(e) => change({ width: Number(e.target.value) })}>
          {[1, 2, 3, 4].map((w) => <option value={w} key={w}>{w} px</option>)}
        </select></label>
        <label>{tr("Styl")}<select value={draft.style} onChange={(e) => change({ style: e.target.value })}>
          <option value="solid">{tr("Plná")}</option><option value="dashed">{tr("Čárkovaná")}</option><option value="dotted">{tr("Tečkovaná")}</option>
        </select></label>
        <label>{tr("Zamknout posun")}<input type="checkbox" checked={draft.locked} onChange={(e) => change({ locked: e.target.checked })} /></label>
        <div className="level-buttons">
          <button type="button" onClick={() => { useUi.getState().removeLevel(level.id); onClose(); }}>{tr("Smazat")}</button>
          <button type="button" onClick={onClose}>{tr("Zrušit")}</button>
          <button disabled={!(round(Number(draft.price)) > 0)}>{tr("Uložit")}</button>
        </div>
      </form>
    </dialog>
  );
}

function LevelLine({ level, chartRef, seriesRef, boxRef, handles, syncRef, round, onEdit }) {
  const handle = useRef(null);
  const native = useRef(null);
  const drag = useRef(null);
  const price = useRef(level.price);
  useLayoutEffect(() => {
    const chart = chartRef.current;
    const series = seriesRef.current;
    const line = series.createPriceLine({ price: level.price });
    native.current = line;
    handles.current.set(level.id, { el: handle.current, price });
    return () => {
      handles.current.delete(level.id);
      if (chartRef.current === chart) series.removePriceLine(line);
    };
  }, [level.id, chartRef, seriesRef, handles]);
  useLayoutEffect(() => {
    price.current = level.price;
    native.current.applyOptions({ price: level.price, title: level.name, color: level.color,
      lineWidth: level.width, lineStyle: styles[level.style], axisLabelVisible: true });
  }, [level]);

  const finish = (e, cancel) => {
    const start = drag.current;
    if (!start || start.id !== e.pointerId) return;
    drag.current = null;
    if (cancel) {
      price.current = level.price;
      native.current.applyOptions({ price: level.price });
      syncRef.current?.();
    } else if (start.moved) {
      useUi.getState().updateLevel(level.id, { price: price.current });
    }
  };
  return (
    <button ref={handle} className="level-hit" hidden style={{ color: level.color }}
      title={tr("Klikni pro výběr · Delete smaže · dvojklik upraví{0} · pravé tlačítko: alert", level.locked ? ' ' + tr("· posun zamčený") : ' ' + tr("· přetáhni pro posun"))}
      aria-label={tr("Vodorovná čára {0} na {1}", level.name, level.price)}
      aria-description={tr("Kliknutím vybereš. Delete smaže, Enter nebo dvojklik upraví. Pravé tlačítko otevře nabídku s alertem.")}
      aria-keyshortcuts="Delete Enter"
      data-level-id={level.id}
      onClick={(e) => e.currentTarget.focus({ preventScroll: true })}
      onDoubleClick={() => onEdit(level.id)}
      onKeyDown={(e) => {
        if (e.ctrlKey || e.altKey || e.metaKey || e.isComposing || drag.current) return;
        if (e.key === 'Delete') {
          e.preventDefault(); e.stopPropagation();
          useUi.getState().removeLevel(level.id);
          boxRef.current?.parentElement.querySelector('.level-tool')?.focus({ preventScroll: true });
        } else if (e.key === 'Enter') {
          e.preventDefault(); e.stopPropagation();
          onEdit(level.id);
        }
      }}
      onContextMenu={(e) => {
        e.preventDefault(); e.stopPropagation();
        e.currentTarget.focus({ preventScroll: true });
        const rect = e.currentTarget.getBoundingClientRect();
        boxRef.current?.dispatchEvent(new CustomEvent('chart:level-menu', {
          detail: { id: level.id, clientX: e.clientX || rect.left + 24, clientY: e.clientY || rect.top + rect.height / 2, trigger: e.currentTarget },
        }));
      }}
      onPointerDown={(e) => {
        if (e.button !== 0 || !e.isPrimary) return;
        e.currentTarget.focus({ preventScroll: true });
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { id: e.pointerId, y: e.clientY, moved: false };
      }}
      onPointerMove={(e) => {
        const start = drag.current;
        if (!start || start.id !== e.pointerId || level.locked) return;
        if (!start.moved && Math.abs(e.clientY - start.y) < 3) return;
        const p = round(seriesRef.current.coordinateToPrice(e.clientY - boxRef.current.getBoundingClientRect().top));
        if (!(p > 0)) return;
        start.moved = true;
        price.current = p;
        native.current.applyOptions({ price: p });
        syncRef.current?.();
      }}
      onPointerUp={(e) => finish(e, false)} onPointerCancel={(e) => finish(e, true)} onLostPointerCapture={(e) => finish(e, true)}>
      {level.locked ? <LockKeyhole size={12} /> : <GripHorizontal size={14} />}
    </button>
  );
}

export const ChartLevels = React.memo(function ChartLevels({ chartRef, boxRef, seriesRef, symbol, trade = true }) {
  useLanguage();
  const all = useUi((s) => s.levels);
  const levels = useMemo(() => all.filter((l) => l.symbol === symbol), [all, symbol]);
  const [selected, select] = useState(null);
  const [placing, setPlacing] = useState(false);
  const handles = useRef(new Map());
  const syncRef = useRef(null);
  const editing = levels.find((l) => l.id === selected);
  const round = useTick(symbol);
  const hasLevels = levels.length > 0;
  useEffect(() => {
    if (!hasLevels) return undefined;
    const chart = chartRef.current;
    const series = seriesRef.current;
    if (!chart || !series) return undefined;
    let frame = null;
    const position = () => {
      frame = null;
      const pane = typeof chart.paneSize === 'function' ? chart.paneSize() : null;
      const height = pane?.height > 0 ? pane.height : (boxRef.current?.clientHeight || 0) - chart.timeScale().height();
      const width = (pane?.width > 0 ? pane.width : chart.timeScale().width()) + 'px';
      for (const { el, price } of handles.current.values()) {
        if (!el) continue;
        const y = series.priceToCoordinate(price.current);
        const outside = y == null || y < 0 || y >= height;
        if (el.hidden !== outside) el.hidden = outside;
        if (!outside) {
          const transform = `translateY(${Math.round(y)}px) translateY(-50%)`;
          if (el.style.transform !== transform) el.style.transform = transform;
          if (el.style.width !== width) el.style.width = width;
        }
      }
    };
    const schedule = () => {
      if (frame == null) frame = requestAnimationFrame(position);
    };
    const primitive = { updateAllViews: schedule };
    const attached = typeof series.attachPrimitive === 'function';
    if (attached) series.attachPrimitive(primitive);
    const ts = chart.timeScale?.();
    ts?.subscribeSizeChange?.(schedule);
    const ro = typeof ResizeObserver === 'function' && boxRef.current
      ? new ResizeObserver(schedule)
      : null;
    if (ro) ro.observe(boxRef.current);
    syncRef.current = schedule;
    schedule();
    return () => {
      syncRef.current = null;
      if (frame != null) cancelAnimationFrame(frame);
      ro?.disconnect();
      try { ts?.unsubscribeSizeChange?.(schedule); } catch { /* disposed */ }
      if (attached && seriesRef.current === series) {
        try { series.detachPrimitive(primitive); } catch { /* disposed */ }
      }
    };
  }, [hasLevels, chartRef, seriesRef, boxRef]);
  useEffect(() => {
    syncRef.current?.();
  }, [levels]);
  const add = useCallback((price) => {
    if (!(price > 0) || !Number.isFinite(price)) return;
    const id = Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
    useUi.getState().addLevel({ id, symbol, price, color: '#ffffff', width: 1, style: 'solid', name: '', locked: false });
    setPlacing(false);
  }, [symbol]);
  useEffect(() => {
    if (!placing) return;
    const chart = chartRef.current;
    const place = ({ point }) => {
      if (point) add(round(seriesRef.current.coordinateToPrice(point.y)));
    };
    const cancel = (event) => { if (event.key === 'Escape') setPlacing(false); };
    chart.subscribeClick(place);
    window.addEventListener('keydown', cancel);
    return () => {
      if (chartRef.current === chart) chart.unsubscribeClick(place);
      window.removeEventListener('keydown', cancel);
    };
  }, [placing, chartRef, seriesRef, add, round]);
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return undefined;
    const onToolActivate = (event) => {
      if (event.detail?.tool && event.detail.tool !== 'level') setPlacing(false);
    };
    box.addEventListener('chart:tool-activate', onToolActivate);
    return () => box.removeEventListener('chart:tool-activate', onToolActivate);
  }, [boxRef]);
  const togglePlacing = () => {
    const next = !placing;
    setPlacing(next);
    if (next) boxRef.current?.dispatchEvent(new CustomEvent('chart:tool-activate', { detail: { tool: 'level' } }));
  };
  return <>
    <button className="level-tool" title={tr("Vložit vodorovnou čáru")} aria-label={tr("Vložit vodorovnou čáru")} aria-pressed={placing}
      onClick={togglePlacing}>
      <Minus size={16} />{placing && tr("Vyber cenu v grafu")}
    </button>
    {levels.map((level) => <LevelLine key={level.id} {...{ level, chartRef, boxRef, seriesRef, handles, syncRef, round }} onEdit={select} />)}
    <ChartMenu {...{ seriesRef, boxRef, symbol, trade }} onNewLevel={add} onEditLevel={select} onManageLevels={levels.length ? () => select(levels[0].id) : null} />
    {editing && <LevelEditor key={editing.id} level={editing} levels={levels} round={round} onSelect={select} onClose={() => select(null)} />}
  </>;
});
