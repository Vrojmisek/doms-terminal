import { create } from 'zustand';
import { chartTime, PRAGUE } from './chart-time.js';
import { useLanguage } from './useLanguage.js';
import { uiLocale } from './i18n.js';

// Separate from layout preferences so a detached chart cannot overwrite the main window.
const key = 'doms-chart-time-zone';
const zoneOf = value => value === 'UTC' ? 'UTC' : PRAGUE;
const useZone = create(() => {
  try { return zoneOf(localStorage.getItem(key)); }
  catch { return PRAGUE; }
});

export function setChartZone(value) {
  const zone = zoneOf(value);
  useZone.setState(zone);
  try { localStorage.setItem(key, zone); }
  catch { /* Still usable for this session when storage is disabled. */ }
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) useZone.setState(zoneOf(event.newValue));
  });
}

export function useChartTime() {
  useLanguage();
  return chartTime(useZone(), uiLocale);
}
