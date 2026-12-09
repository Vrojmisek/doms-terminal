export function fmtPrice(p) {
  if (p == null || !Number.isFinite(p)) return '–';
  return p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function fmtUsd(v, digits = 2) {
  if (v == null || !Number.isFinite(v)) return '–';
  return `$${v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

/** 100 -> "100", 1000 -> "1k", 2500 -> "2.5k" */
export const fmtSize = (usd) => (usd >= 1000 ? `${+(usd / 1000).toFixed(2)}k` : String(usd));

export const fmtCloseAction = (pct) => `Zavřít ${pct} % trhem`;

export function fmtPct(v) {
  if (v == null || !Number.isFinite(v)) return '–';
  return `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
}

export function fmtTime(ms) {
  return new Date(ms).toLocaleTimeString('cs-CZ', { hour12: false });
}

export function baseOf(symbol) {
  return symbol;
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
