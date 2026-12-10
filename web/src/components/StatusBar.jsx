import React, { useEffect, useState } from 'react';
import * as Tooltip from '@radix-ui/react-tooltip';
import { useData, useUi } from '../store.js';
import { orderFeedback } from '../order-feedback.js';

function Item({ label, value, tone = 'ok', hint, children }) {
  return <Tooltip.Root><Tooltip.Trigger asChild><span className={`sb-item ${tone}`} tabIndex={0}><i /><span className="sb-label">{label}</span><span className="sb-value">{value}</span>{children}</span></Tooltip.Trigger><Tooltip.Portal><Tooltip.Content className="tooltip" side="top" sideOffset={6}>{hint}</Tooltip.Content></Tooltip.Portal></Tooltip.Root>;
}
export function StatusBar() {
  const demo = useData((s) => s.demo);
  const connected = useData((s) => s.connected);
  const latestOrder = useData((s) => s.latestOrder);
  const feedback = latestOrder && orderFeedback(latestOrder);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const timer = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(timer); }, []);
  const market = demo.market === 'live' ? 'Hyperliquid · živě' : demo.market === 'loading' ? 'načítám' : demo.market === 'stale' ? 'zastaralé · pauza' : 'nedostupné';
  return <footer className="statusbar" aria-label="Stav terminálu">
    <Item label="Server" value={connected ? 'simulátor' : 'načítám'} hint="Virtuální účet běží v této kartě prohlížeče." />
    <Item label="Zprávy" value={demo.news === 'public' ? '1/min + RSS' : '1/min · demo'} tone={demo.news === 'unavailable' ? 'warn' : 'ok'} hint="Každou minutu nový fiktivní firemní scénář, průběžně i po deseti minutách. Navíc skutečné titulky Federal Reserve Board RSS; obnova RSS po pěti minutách." />
    <Item label="Ceny" value={market} tone={demo.market === 'live' ? 'ok' : 'bad'} hint={`Skutečná data akciových perpetual kontraktů trade[XYZ] na Hyperliquid, nikoli přímé kotace Nasdaqu. Kotace přibližně po 5 s, svíčky po 10 s. Poslední kotace: ${demo.pricesAt ? new Date(demo.pricesAt).toLocaleTimeString('cs-CZ') : 'zatím nejsou'}.`} />
    <Item label="Účet" value="DEMO" hint="10 000 virtuálních USD. Obnovení stránky účet smaže." />
    <Item label="Příkazy" value="lokální" hint="Žádné obchodní příkazy neopustí prohlížeč." />
    <span className="sb-spacer" />
    <span className={`sb-metric sb-order ${feedback?.tone || ''}`} role="status" aria-atomic="true"
      title={feedback?.detail || 'Stav posledního virtuálního příkazu'}>
      Poslední příkaz <b>{feedback ? `${feedback.name} · ${feedback.label}` : '–'}</b>
    </span>
    <button className="demo-source-button" onClick={() => useUi.getState().setSettingsOpen(true)}>Demo účet</button>
    <span className="sb-clock"><b>{now.toLocaleTimeString('cs-CZ', { hour12: false })}</b><span>UTC {now.toISOString().slice(11, 19)}</span></span>
  </footer>;
}
