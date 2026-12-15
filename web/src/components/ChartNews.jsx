import { tr } from '../i18n.js';
import React, { useEffect, useRef, useState } from 'react';
import { useUi } from '../store.js';
import { useChartTime } from '../useChartTime.js';
import { groupHeadlines } from '../news-markers.js';

export function ChartNews({ chartRef, seriesRef, boxRef, symbol, seconds, news, theme }) {
  const chartTime = useChartTime();
  const clearedAt = useUi(s => s.clearedAt);
  const popover = useRef(null);
  const [hover, setHover] = useState(null);
  const timer = useRef();
  const hide = () => { clearTimeout(timer.current); setHover(null); };
  const leave = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (!popover.current?.matches(':hover,:focus-within')) setHover(null);
    }, 190);
  };
  const reveal = item => {
    hide();
    window.dispatchEvent(new CustomEvent('feed:reveal', { detail: item.id }));
  };
  useEffect(() => {
    const chart = chartRef.current, series = seriesRef.current;
    const groups = groupHeadlines(news, symbol, seconds, clearedAt);
    const color = getComputedStyle(boxRef.current).getPropertyValue('--accent').trim();
    const byId = new Map(groups.map(g => [g.id,g]));
    series.setMarkers(groups.map(({ id,time,items }) => ({
      id, time, position:'aboveBar', color, shape:'circle', size:0.65,
      text:items.length > 1 ? String(items.length) : undefined,
    })));
    hide();
    if (!groups.length) return;
    let last = null;
    const over = e => {
      const group = byId.get(e.hoveredObjectId);
      if (!group || !e.point) {
        if (last) leave();
        last = null;
        return;
      }
      clearTimeout(timer.current);
      if (group === last && popover.current) return;
      last = group;
      const {width,height} = boxRef.current.getBoundingClientRect();
      const w = Math.min(316, width-10);
      const above = e.point.y > height / 2;
      const max = Math.min(206, Math.max(56, (above ? e.point.y : height-e.point.y)-12));
      setHover({ group, style:{ width:w, maxHeight:max, left:Math.max(4,Math.min(width-w-5,e.point.x-w/2)),
        ...(above ? {bottom:height-e.point.y+5} : {top:e.point.y+5}) } });
    };
    const click = e => {
      const group = byId.get(e.hoveredObjectId);
      const source = e.sourceEvent;
      if (!group || source?.ctrlKey || source?.metaKey || source?.shiftKey || source?.altKey) return;
      reveal(group.items[0]);
    };
    const key = e => { if (e.key === 'Escape') hide(); };
    chart.subscribeCrosshairMove(over);
    chart.subscribeClick(click);
    window.addEventListener('keydown',key);
    return () => {
      clearTimeout(timer.current);
      window.removeEventListener('keydown',key);
      if (chartRef.current === chart) {
        chart.unsubscribeCrosshairMove(over);
        chart.unsubscribeClick(click);
      }
    };
  },[chartRef,seriesRef,boxRef,news,symbol,seconds,theme,clearedAt]);
  if (!hover) return null;
  return <div ref={popover} className="headline-list" style={hover.style} aria-label={tr("Zprávy u svíčky")}
    onPointerEnter={()=>clearTimeout(timer.current)} onPointerLeave={leave} onBlur={leave}
    onWheel={e=>e.stopPropagation()} onPointerDown={e=>e.stopPropagation()}>
    {hover.group.items.map(item => <button key={item.id} type="button" onClick={()=>reveal(item)}>
      <time>{chartTime.clock(item.time)}</time><span>{item.title || item.body || item.source}</span>
    </button>)}
  </div>;
}
