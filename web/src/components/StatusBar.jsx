import { tr, onLanguage, uiLocale } from '../i18n.js';
import React, { useEffect, useState } from 'react';
import * as Tooltip from '@radix-ui/react-tooltip';
import { useData, useUi } from '../store.js';
import { orderFeedback } from '../order-feedback.js';
import { ChartZoneSwitch } from './ChartZoneSwitch.jsx';
import { useChartTime } from '../useChartTime.js';

function Item({ label, value, tone = 'ok', hint, children }) {
  return <Tooltip.Root><Tooltip.Trigger asChild><span className={`sb-item ${tone}`} tabIndex={0}><i /><span className="sb-label">{label}</span><span className="sb-value">{value}</span>{children}</span></Tooltip.Trigger><Tooltip.Portal><Tooltip.Content className="tooltip" side="top" sideOffset={6}>{hint}</Tooltip.Content></Tooltip.Portal></Tooltip.Root>;
}

function Clock() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let timer;
    const tick = () => {
      const t = Date.now();
      setNow(t);
      timer = setTimeout(tick, 1000 - (t % 1000) + 5);
    };
    tick();
    return () => clearTimeout(timer);
  }, []);
  return <ChartZoneSwitch now={now} hint={tr("Praha automaticky zohledňuje letní a zimní čas.")} />;
}

export function StatusBar() {
  const chartTime = useChartTime();
  const demo = useData((s) => s.demo);
  const connected = useData((s) => s.connected);
  const latestOrder = useData((s) => s.latestOrder);
  const feedback = latestOrder && orderFeedback(latestOrder);
  const market = demo.market === 'live'
    ? tr("Hyperliquid · živě")
    : demo.market === 'loading'
      ? tr("načítám")
      : demo.market === 'stale'
        ? tr("zastaralé · pauza")
        : tr("nedostupné");
  const lastQuote = demo.pricesAt ? chartTime.clock(demo.pricesAt) : tr("zatím nejsou");
  return (
    <footer className="statusbar" aria-label={tr("Stav terminálu")}>
      <div className="sb-metrics">
        <Item label="Server" value={connected ? tr("simulátor") : tr("načítám")} hint={tr("Virtuální účet běží v této kartě prohlížeče.")} />
        <Item label={tr("Zprávy")} value={demo.news === 'public' ? '1/min + RSS' : '1/min · demo'} tone={demo.news === 'unavailable' ? 'warn' : 'ok'} hint={tr("Každou minutu nový fiktivní firemní scénář, průběžně i po deseti minutách. Navíc skutečné titulky Federal Reserve Board RSS; obnova RSS po pěti minutách.")} />
        <Item label={tr("Ceny")} value={market} tone={demo.market === 'live' ? 'ok' : 'bad'} hint={tr("Skutečná data akciových perpetual kontraktů trade[XYZ] na Hyperliquid, nikoli přímé kotace Nasdaqu. Kotace přibližně po 5 s, svíčky po 10 s. Poslední kotace: {0}.", lastQuote)} />
        <Item label={tr("Účet")} value="DEMO" hint={tr("10 000 virtuálních USD. Obnovení stránky účet smaže.")} />
        <Item label={tr("Příkazy")} value={tr("lokální")} hint={tr("Žádné obchodní příkazy neopustí prohlížeč.")} />
        <span className="sb-spacer" />
        <span className={`sb-metric sb-order ${feedback?.tone || ''}`} role="status" aria-atomic="true"
          title={feedback?.detail || tr("Stav posledního virtuálního příkazu")}>
          {tr("Poslední příkaz")} <b>{feedback ? `${feedback.name} · ${feedback.label}` : '–'}</b>
        </span>
        <button className="demo-source-button" onClick={() => useUi.getState().setSettingsOpen(true)}>{tr("Demo účet")}</button>
      </div>
      <Clock />
    </footer>
  );
}
