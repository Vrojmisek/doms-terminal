import { tr, uiLocale } from './i18n.js';
// Soft daily PnL / win-rate and losing-streak discipline guard.
// Advisory only: never closes positions, cancels orders, or blocks manual closes.

export function startOfLocalDay(nowMs = Date.now()) {
  const d = new Date(nowMs);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/**
 * Computes today's closed-trade performance from the simulator's `closedPnl` list (newest first).
 * Only trades closed since local midnight count toward today's PnL, win rate, and streak.
 */
export function computeTodayStats(closedPnl, nowMs = Date.now()) {
  if (!Array.isArray(closedPnl) || !closedPnl.length) {
    return { peak: 0, giveback: 0, pnl: 0, trades: 0, wins: 0, losses: 0, winRate: null, lossStreak: 0, lastLossAt: null, key: '0:0' };
  }
  const dayStart = startOfLocalDay(nowMs);
  const today = [];
  for (const row of closedPnl) {
    if (!row || !Number.isFinite(row.time) || row.time < dayStart || row.time > nowMs + 60_000) continue;
    if (!Number.isFinite(row.pnl)) continue;
    today.push(row);
  }
  if (!today.length) {
    return { peak: 0, giveback: 0, pnl: 0, trades: 0, wins: 0, losses: 0, winRate: null, lossStreak: 0, lastLossAt: null, key: '0:0' };
  }
  // Ensure newest first even if input wasn't pre-sorted.
  today.sort((a, b) => b.time - a.time);

  let pnl = 0;
  let wins = 0;
  let losses = 0;
  for (const t of today) {
    pnl += t.pnl;
    if (t.pnl > 0) wins += 1;
    else if (t.pnl < 0) losses += 1;
  }

  let peak = 0, running = 0;
  for (let i=today.length-1;i>=0;i--) {
    running += today[i].pnl;
    peak = Math.max(peak, running);
  }
  let lossStreak = 0;
  let lastLossAt = null;
  for (const t of today) {
    if (t.pnl < 0) {
      lossStreak += 1;
      if (lastLossAt == null) lastLossAt = t.time;
    } else {
      break;
    }
  }

  const trades = today.length;
  const winRate = trades > 0 ? (wins / trades) * 100 : null;
  return {
    pnl: Math.round(pnl * 100) / 100,
    peak: Math.round(peak * 100) / 100,
    giveback: peak > 0 ? Math.round((peak-pnl)*100)/100 : 0,
    trades,
    wins,
    losses,
    winRate,
    lossStreak,
    lastLossAt,
    key: `${trades}:${today[0].time}`,
  };
}

/**
 * Evaluates soft discipline warnings & optional recommended cooldown against today's stats.
 */
export function evaluateDiscipline(
  stats,
  { givebackWarn = 0, dailyLossLimit = 0, lossStreakWarn = 3, cooldownMin = 0 } = {},
  nowMs = Date.now(),
  dismissedKey = '',
) {
  const limit = Number(dailyLossLimit) > 0 ? Number(dailyLossLimit) : 0;
  const streakLimit = Number(lossStreakWarn) > 0 ? Math.floor(Number(lossStreakWarn)) : 0;
  const cooldown = Number(cooldownMin) > 0 ? Number(cooldownMin) : 0;

  const dailyHit = limit > 0 && stats.pnl <= -limit;
  const streakHit = streakLimit > 0 && stats.lossStreak >= streakLimit;
  const givebackHit = givebackWarn > 0 && stats.peak > 0 && stats.giveback >= givebackWarn;
  const alert = dailyHit || streakHit || givebackHit;
  const dismissed = Boolean(dismissedKey && dismissedKey === stats.key);

  const cooldownUntil = alert && cooldown > 0 && stats.lastLossAt ? stats.lastLossAt + cooldown * 60_000 : 0;
  const cooldownRemainingSec = cooldownUntil > nowMs && !dismissed ? Math.ceil((cooldownUntil - nowMs) / 1000) : 0;
  const cooldownActive = cooldownRemainingSec > 0;

  const reasons = [];
  if (givebackHit) reasons.push(tr("realizované PnL kleslo z dnešního maxima +{0} o {1} USD", stats.peak.toLocaleString(uiLocale), stats.giveback.toLocaleString(uiLocale)));
  if (dailyHit) reasons.push(tr("denní ztráta překročila limit −${0}", Math.round(limit)));
  if (streakHit) reasons.push(tr("{0} ztrátové obchody v řadě", stats.lossStreak));

  return {
    dailyHit,
    givebackHit,
    streakHit,
    alert,
    showBanner: alert && !dismissed,
    cooldownActive,
    cooldownRemainingSec,
    reason: reasons.join(' · '),
  };
}

export function fmtCountdown(seconds) {
  const s = Math.max(0, Math.ceil(Number(seconds) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

export function fmtSignedUsd(v, fmtUsdFn) {
  if (!Number.isFinite(v) || v === 0) return fmtUsdFn(0);
  return v > 0 ? `+${fmtUsdFn(v)}` : `−${fmtUsdFn(Math.abs(v))}`;
}
