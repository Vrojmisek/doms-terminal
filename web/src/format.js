import { tr, onLanguage, uiLocale, decimalPoint } from './i18n.js';
import { DEFAULT_WATCH_SOUND, WATCH_SOUNDS } from './demo/watch-sounds.mjs';

// Number#toLocaleString(locale, options) builds a new Intl formatter on every call, which made
// price/PnL formatting the single hottest function while prices stream. Reuse formatters instead
// (same output, see test/format.test.mjs).
// Demo stock and index quotes always show cents.
const PRICE = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const USD = new Map();
const usdFormat = (digits) => {
  let f = USD.get(digits);
  if (!f) USD.set(digits, (f = new Intl.NumberFormat('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })));
  return f;
};
let TIME;
onLanguage(() => { TIME = new Intl.DateTimeFormat(uiLocale, { hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: false }); });

export function fmtPrice(p) {
  if (p == null || !Number.isFinite(p)) return '–';
  return PRICE.format(p);
}

export function fmtUsd(v, digits = 2) {
  if (v == null || !Number.isFinite(v)) return '–';
  return `$${usdFormat(digits).format(v)}`;
}

/** 100 -> "100", 1000 -> "1k", 2500 -> "2.5k" */
export const fmtSize = (usd) => (usd >= 1000 ? `${+(usd / 1000).toFixed(2)}k` : String(usd));

export function fmtPct(v) {
  if (v == null || !Number.isFinite(v)) return '–';
  return `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
}

export function fmtTime(ms) {
  // Same fallback as Date#toLocaleTimeString for missing/invalid times.
  return Number.isFinite(new Date(ms).getTime()) ? TIME.format(ms) : 'Invalid Date';
}

export function baseOf(symbol) {
  return symbol.replace(/USDT$/, '');
}

export function storageGet(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v == null ? fallback : JSON.parse(v);
  } catch {
    return fallback;
  }
}

export function storageSet(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable */
  }
}

let audioCtx;
export function beep(freq = 880, ms = 90) {
  try {
    audioCtx ||= new AudioContext();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.frequency.value = freq;
    gain.gain.value = 0.08;
    osc.connect(gain).connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + ms / 1000);
  } catch {
    /* audio unavailable */
  }
}
/** Close controls describe the actual top-bar mode, including keyboard/AT labels. */
export function fmtCloseAction(pct, orderType, slippage) {
  return tr("Zavřít {0} % {1}", pct, orderType === 'Limit' ? tr("limitem IOC (odchylka {0} %)", String(slippage).replace('.', decimalPoint)) : tr("trhem"));
}


/** Soft chime with a quick attack and a long fade. */
export function chime(id = DEFAULT_WATCH_SOUND, dir = 'up') {
  const sound = WATCH_SOUNDS.find((s) => s.id === id) || WATCH_SOUNDS[0];
  if (sound.id === 'off') return;
  if (sound.id === 'news') return beep();
  try {
    audioCtx ||= new AudioContext();
    const start = audioCtx.currentTime + 0.01;
    const notes = dir === 'down' && sound.notes.length > 1 ? [...sound.notes].reverse() : sound.notes;
    notes.forEach((freq, i) => {
      const at = start + i * sound.gap;
      const partials = [[freq, 1], ...(sound.overtone ? [[freq * sound.overtone, 0.25]] : [])];
      for (const [f, level] of partials) {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = sound.wave || 'sine';
        osc.frequency.value = f;
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(0.07 * level, at + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + sound.decay);
        osc.connect(gain).connect(audioCtx.destination);
        osc.start(at);
        osc.stop(at + sound.decay + 0.05);
      }
    });
  } catch {
    /* audio unavailable */
  }
}
