/** Position summary avoids price-level labels; their true coordinates never move. */
export function placePositionLabel(anchor, height, obstacles, plotHeight, gap = 6) {
  if (!Number.isFinite(anchor) || !(height > 0) || !(plotHeight > 0)) return null;
  const half = height / 2;
  const low = half + 2;
  const high = Math.max(low, plotHeight - half - 2);
  const clamp = (y) => Math.min(high, Math.max(low, y));
  const target = Math.round(anchor);
  const blocks = obstacles.filter((o) => Number.isFinite(o.y) && o.height > 0).map((o) => ({ ...o, y: Math.round(o.y) }));
  const candidates = [clamp(target), low, high];
  for (const o of blocks) {
    candidates.push(clamp(o.y - o.height / 2 - gap - half), clamp(o.y + o.height / 2 + gap + half));
  }
  const overlap = (y) => blocks.reduce((sum, o) => sum + Math.max(0,
    Math.min(y + half + gap, o.y + o.height / 2) - Math.max(y - half - gap, o.y - o.height / 2)), 0);
  // Nearest free slot, with a stable above-first tie break. If the chart is too
  // short for any free slot, minimize overlap; summary z-order still protects PnL.
  candidates.sort((a, b) => overlap(a) - overlap(b) || Math.abs(a - target) - Math.abs(b - target) || a - b);
  const y = candidates[0];
  return { y, offset: y - anchor };
}
