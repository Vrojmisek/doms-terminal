import english from './english.js';

const preference = 'doms-language';
const listeners = new Set();
const tables = new Set();
const valid = value => value === 'en' ? 'en' : 'cs';

function initialLanguage() {
  try { return valid(globalThis.localStorage?.getItem(preference)); }
  catch { return 'cs'; }
}
let language = initialLanguage();
export let uiLocale = language === 'en' ? 'en-GB' : 'cs-CZ';
export let decimalPoint = language === 'en' ? '.' : ',';
export const getLanguage = () => language;
export function subscribeLanguage(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Rebuild module-level captions and cached Intl formatters only on a language change.
export function onLanguage(initialize) {
  initialize();
  tables.add(initialize);
  return () => tables.delete(initialize);
}

export function setLanguage(next, persist = true) {
  language = valid(next);
  uiLocale = language === 'en' ? 'en-GB' : 'cs-CZ';
  decimalPoint = language === 'en' ? '.' : ',';
  if (persist) {
    try { globalThis.localStorage?.setItem(preference, language); }
    catch { /* The selection remains active in this window. */ }
  }
  if (typeof document !== 'undefined') document.documentElement.lang = language;
  for (const initialize of tables) initialize();
  for (const listener of listeners) listener();
}
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  document.documentElement.lang = language;
  window.addEventListener('storage', event => {
    if (event.key === preference || event.key === null) setLanguage(event.newValue, false);
  });
}

// Interpolate after translation, never look up runtime values (tickers, headlines or notes).
export function tr(source, ...values) {
  let text = source;
  if (language === 'en') {
    const key = source.trim();
    if (Object.hasOwn(english, key)) text = key === source ? english[key] : source.replace(key, () => english[key]);
  }
  return values.length ? text.replace(/\{(\d+)\}/g, (_, i) => String(values[i])) : text;
}
