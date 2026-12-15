import { tr } from '../i18n.js';
import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { useData } from '../store.js';

const DAY = 86_400_000;

export function PnlExport() {
  const closed = useData(s => s.closedPnl);
  const [days, setDays] = useState(7);
  const download = () => {
    const now = Date.now();
    const trades = closed.filter(trade => trade.time >= now - days * DAY);
    const json = JSON.stringify({ mode: 'paper', exportedAt: new Date(now).toISOString(), days, trades }, null, 2);
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `doms-demo-pnl-${new Date(now).toISOString().slice(0, 10)}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <div className="pd-export-controls">
      <select className="input" aria-label={tr("Období exportu PnL")} value={days} onChange={event => setDays(Number(event.target.value))}>
        <option value={1}>24 h</option><option value={5}>{tr("5 dní")}</option><option value={7}>{tr("7 dní")}</option><option value={30}>{tr("30 dní")}</option>
      </select>
      <button type="button" className="pd-open" onClick={download} disabled={!closed.length}><Download size={14} /> Export JSON</button>
    </div>
  );
}
