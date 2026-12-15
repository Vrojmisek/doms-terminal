import { tr } from './i18n.js';
export const MAX_SPLIT_SL_LEVELS = 5;
const ACTIVE_STATUSES = new Set(['Untriggered', 'New', 'PartiallyFilled']);

export function decimalsOf(step) {
  const s = String(step ?? '').trim();
  if (!s) return 0;
  const exp = s.match(/^(\d+(?:\.(\d+))?)[eE]([+-]?\d+)$/);
  if (exp) {
    const fracLen = (exp[2] || '').replace(/0+$/, '').length;
    return Math.max(0, fracLen - Number(exp[3]));
  }
  const dot = s.indexOf('.');
  return dot < 0 ? 0 : s.slice(dot + 1).replace(/0+$/, '').length;
}

export function roundToTick(price, tickSize) {
  const n = Number(price);
  if (!Number.isFinite(n) || !(n > 0)) return NaN;
  const tick = Number(tickSize);
  if (!tick) return n;
  const dec = decimalsOf(tickSize);
  return Number((Math.round(n / tick) * tick).toFixed(dec));
}

export function fmtTickPrice(price, tickSize) {
  const rounded = roundToTick(price, tickSize);
  if (!Number.isFinite(rounded)) return '';
  if (!tickSize) return String(rounded);
  return rounded.toFixed(decimalsOf(tickSize));
}

export function fmtSharePct(pct) {
  if (!Number.isFinite(pct) || pct < 0) return '0';
  const rounded = Number(pct.toFixed(2));
  return String(rounded);
}

/** Active native PartialStopLoss orders belonging to `position`, sorted closest to market first. */
export function getPositionSplitSls(orders, position) {
  if (!position || !Array.isArray(orders) || !orders.length) return [];
  const closingSide = position.side === 'Buy' ? 'Sell' : 'Buy';
  const posIdx = Number(position.positionIdx || 0);
  const posSize = Number(position.size) || 0;
  const matched = [];
  for (const o of orders) {
    if (!o || o.symbol !== position.symbol) continue;
    if (o.stopType !== 'PartialStopLoss') continue;
    if (!ACTIVE_STATUSES.has(o.status)) continue;
    if (o.side !== closingSide) continue;
    if (o.positionIdx != null && Number(o.positionIdx) !== posIdx) continue;
    if (!(o.triggerPrice > 0)) continue;
    const qtyStr = String(o.leavesQty || o.qty || '');
    const qtyNum = Number(qtyStr) || 0;
    const livePct = posSize > 0 ? (qtyNum / posSize) * 100 : 0;
    matched.push({ ...o, qtyStr, qtyNum, livePct });
  }
  const isLong = position.side === 'Buy';
  matched.sort((a, b) => (isLong ? b.triggerPrice - a.triggerPrice : a.triggerPrice - b.triggerPrice));
  return matched;
}

/** Active native PartialTakeProfit orders belonging to `position`, sorted closest to market first. */
export function getPositionSplitTps(orders, position) {
  if (!position || !Array.isArray(orders) || !orders.length) return [];
  const closingSide = position.side === 'Buy' ? 'Sell' : 'Buy';
  const posIdx = Number(position.positionIdx || 0);
  const posSize = Number(position.size) || 0;
  const matched = [];
  for (const o of orders) {
    if (!o || o.symbol !== position.symbol) continue;
    if (o.stopType !== 'PartialTakeProfit') continue;
    if (!ACTIVE_STATUSES.has(o.status)) continue;
    if (o.side !== closingSide) continue;
    if (o.positionIdx != null && Number(o.positionIdx) !== posIdx) continue;
    if (!(o.triggerPrice > 0)) continue;
    const qtyStr = String(o.leavesQty || o.qty || '');
    const qtyNum = Number(qtyStr) || 0;
    const livePct = posSize > 0 ? (qtyNum / posSize) * 100 : 0;
    matched.push({ ...o, qtyStr, qtyNum, livePct });
  }
  const isLong = position.side === 'Buy';
  matched.sort((a, b) => (isLong ? a.triggerPrice - b.triggerPrice : b.triggerPrice - a.triggerPrice));
  return matched;
}

/** Computes live coverage of `position` by active SL orders (never relying on stale local percentages). */
export function computeSlCoverage(position, splitSls, market) {
  const posSize = Number(position?.size) || 0;
  if (!position || !(posSize > 0)) {
    return { kind: 'none', coveredQty: 0, coveragePct: 0, uncoveredQty: 0, incomplete: false, hasFullSl: false };
  }
  const hasFullSl = Boolean(position.sl);
  if (!splitSls || !splitSls.length) {
    return hasFullSl
      ? { kind: 'full', coveredQty: posSize, coveragePct: 100, uncoveredQty: 0, incomplete: false, hasFullSl: true }
      : { kind: 'none', coveredQty: 0, coveragePct: 0, uncoveredQty: posSize, incomplete: false, hasFullSl: false };
  }
  const coveredQty = splitSls.reduce((sum, o) => sum + (o.qtyNum || 0), 0);
  const coveragePct = (coveredQty / posSize) * 100;
  const uncoveredQty = Math.max(0, posSize - coveredQty);
  const step = Number(market?.qtyStep) || 0;
  const eps = step > 0 ? step * 0.5 : posSize * 0.005;
  const incomplete = !hasFullSl && uncoveredQty > eps;
  return {
    kind: 'partial',
    coveredQty,
    coveragePct,
    uncoveredQty,
    incomplete,
    hasFullSl,
  };
}

/** Builds initial `levels` prop for StopLossDialog from live exchange state. */
export function buildDialogLevels(position, splitSls, market) {
  if (!position) return [];
  if (splitSls && splitSls.length > 0) {
    const cov = computeSlCoverage(position, splitSls, market);
    const pcts = splitSls.map((o) => Number(o.livePct.toFixed(2)));
    // When exchange orders cover 100% of position, absorb tiny display rounding drift (e.g. 33.33*3 -> 100)
    if (!cov.incomplete && pcts.length > 1) {
      const sumBeforeLast = pcts.slice(0, -1).reduce((a, b) => a + b, 0);
      const lastAdj = Number((100 - sumBeforeLast).toFixed(2));
      if (lastAdj > 0 && Math.abs(lastAdj - pcts[pcts.length - 1]) <= 0.1) {
        pcts[pcts.length - 1] = lastAdj;
      }
    }
    return splitSls.map((o, i) => ({
      id: o.orderId,
      price: String(o.triggerPrice),
      pct: String(pcts[i]),
      qty: o.qtyStr,
    }));
  }
  if (position.sl) {
    return [{ price: String(position.sl), pct: '100', qty: position.sizeStr }];
  }
  return [{ price: '', pct: '100', qty: position.sizeStr }];
}

/** Client-side pre-validation before sending `splitSl` over WebSocket (server validates authoritatively too). */
export function validateSplitSlDraft({ rows, position, market, refPrice }) {
  if (!position || !(position.size > 0)) return { ok: false, msg: tr("Pro tento symbol není otevřená pozice.") };
  if (!Array.isArray(rows) || rows.length < 1) return { ok: false, msg: tr("Zadej alespoň jednu úroveň stop lossu.") };
  if (rows.length > MAX_SPLIT_SL_LEVELS) {
    return { ok: false, msg: tr("Maximální počet úrovní stop lossu je {0}.", MAX_SPLIT_SL_LEVELS) };
  }

  const isLong = position.side === 'Buy';
  const tickSize = market?.tickSize;
  const seen = new Set();
  let pctSum = 0;
  const normalized = [];

  for (let i = 0; i < rows.length; i += 1) {
    const rawPrice = String(rows[i]?.price ?? '').trim().replace(',', '.');
    const rawPct = String(rows[i]?.pct ?? '').trim().replace(',', '.');
    const p = Number(rawPrice);
    const pct = Number(rawPct);
    if (!Number.isFinite(p) || !(p > 0)) {
      return { ok: false, msg: tr("Úroveň {0}: zadej platnou spouštěcí cenu větší než 0.", i + 1) };
    }
    if (!Number.isFinite(pct) || !(pct > 0) || pct > 100) {
      return { ok: false, msg: tr("Úroveň {0}: zadej platný podíl mezi 0 a 100 %.", i + 1) };
    }
    const rounded = roundToTick(p, tickSize);
    const priceStr = fmtTickPrice(rounded, tickSize);
    if (Number.isFinite(refPrice) && refPrice > 0) {
      if (isLong && !(rounded < refPrice)) {
        return { ok: false, msg: tr("Stop loss u Long pozice musí být pod aktuální cenou ({0}).", refPrice) };
      }
      if (!isLong && !(rounded > refPrice)) {
        return { ok: false, msg: tr("Stop loss u Short pozice musí být nad aktuální cenou ({0}).", refPrice) };
      }
    }
    if (seen.has(priceStr)) {
      return { ok: false, msg: tr("Duplicitní spouštěcí cena ({0}) po zaokrouhlení na tick. Zadej různé ceny.", priceStr) };
    }
    seen.add(priceStr);
    pctSum += pct;
    normalized.push({ price: priceStr, pct: rawPct });
  }

  if (Math.abs(pctSum - 100) > 0.01) {
    return { ok: false, msg: tr("Rozděl celých 100 % pozice.") };
  }

  // Min qty feasibility preview when market metadata is available
  if (rows.length > 1 && market?.qtyStep && market?.minQty) {
    const step = Number(market.qtyStep);
    const minQty = Number(market.minQty);
    if (step > 0 && minQty > 0) {
      const totalSteps = Math.round(position.size / step);
      const minSteps = Math.max(1, Math.ceil(minQty / step - 1e-9));
      if (totalSteps < rows.length * minSteps) {
        return {
          ok: false,
          msg: tr("Pozice ({0}) je pro {1} částí příliš malá – minimum na část je {2}{3}.", position.sizeStr, rows.length, market.minQty, market.base ? ` ${market.base}` : ''),
        };
      }
    }
  }

  return { ok: true, levels: normalized };
}
