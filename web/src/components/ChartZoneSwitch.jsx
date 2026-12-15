import React from 'react';
import { tr, uiLocale } from '../i18n.js';
import { PRAGUE, chartTime } from '../chart-time.js';
import { setChartZone, useChartTime } from '../useChartTime.js';

export function ChartZoneSwitch({ now, hint }) {
  const { zone } = useChartTime();
  return (
    <div className={now == null ? 'segmented chart-zone' : 'sb-clock chart-zone'}
      role="group" aria-label={tr("Čas na grafech")}>
      {[PRAGUE, 'UTC'].map(value => {
        const name = value === PRAGUE ? tr("Praha") : 'UTC';
        const label = tr("Čas na grafech · {0}", name);
        return (
          <button key={value} type="button" value={value}
            aria-label={label} aria-pressed={zone === value} className={zone === value ? 'on' : ''}
            title={hint ? label + '\n' + hint : label} onClick={() => setChartZone(value)}>
            {name}
            {now != null && <b>{chartTime(value, uiLocale).clock(now)}</b>}
          </button>
        );
      })}
    </div>
  );
}
