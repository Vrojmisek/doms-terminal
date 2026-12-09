export const WATCH_HOT_MS = 15 * 60_000;
export const WATCH_PRESETS = {
  sensitive: { move: 0.015, typical: 2.5, volume: 2 },
  normal: { move: 0.025, typical: 3, volume: 3 },
  big: { move: 0.05, typical: 4, volume: 4 },
};

function median(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  const index = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[index] : (sorted[index - 1] + sorted[index]) / 2;
}

function windows(bars) {
  return bars.slice(5).flatMap((bar, index) => {
    const base = bars[index];
    if (bar.time - base.time !== 300 || base.close <= 0) return [];
    const volume = bars.slice(index + 1, index + 6).reduce((sum, b) => sum + b.volume, 0);
    return [{ move: bar.close / base.close - 1, volume }];
  });
}

/** Detect an unusual five-minute move on completed one-minute candles only. */
export function watchMove(bars, preset, previous, now) {
  const thresholds = WATCH_PRESETS[preset] ?? WATCH_PRESETS.normal;
  const completed = bars.filter(b => b.time * 1000 + 60_000 <= now);
  const last = completed.at(-1);
  if (!last || now - last.time * 1000 > 180_000) return null;
  const current = windows(completed.slice(-6))[0];
  const baseline = windows(completed.slice(-132, -6));
  if (!current || baseline.length < 60) return null;
  const typicalMove = median(baseline.map(b => Math.abs(b.move)));
  const typicalVolume = median(baseline.map(b => b.volume));
  const magnitude = Math.abs(current.move);
  if (typicalVolume <= 0 || current.volume < thresholds.volume * typicalVolume || magnitude < Math.max(thresholds.move, thresholds.typical * typicalMove)) return null;
  const dir = current.move > 0 ? 'up' : 'down';
  if (previous?.barTime === last.time || (previous?.dir === dir && now - previous.at < WATCH_HOT_MS && magnitude < Math.abs(previous.move) * 1.5)) return null;
  return { dir, move: current.move, price: last.close, at: now, barTime: last.time };
}
