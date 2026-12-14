/** Number of decimal places implied by a step string like "0.001", "1", "1e-5", "0.50". */
export function decimalsOf(step) {
  const s = String(step ?? '').trim();
  if (!s) return 0;
  const exp = s.match(/^(\d+(?:\.(\d+))?)[eE]([+-]?\d+)$/);
  if (exp) {
    const fracLen = (exp[2] || '').replace(/0+$/, '').length;
    const power = Number(exp[3]);
    return Math.max(0, fracLen - power);
  }
  const dot = s.indexOf('.');
  if (dot < 0) return 0;
  return s.slice(dot + 1).replace(/0+$/, '').length;
}

/** Convert a finite numeric value or decimal string into a plain decimal string (no exponent). */
export function toPlainDecimal(value) {
  if (typeof value === 'string') {
    const t = value.trim().replace(',', '.');
    if (!t) return '';
    if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(t)) return '';
    if (!/[eE]/.test(t)) return t;
    const n = Number(t);
    if (!Number.isFinite(n)) return '';
    return n.toFixed(12).replace(/0+$/, '').replace(/\.$/, '');
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '';
    const s = String(value);
    if (!/[eE]/.test(s)) return s;
    return value.toFixed(12).replace(/0+$/, '').replace(/\.$/, '');
  }
  return '';
}

/**
 * Parse a non-negative decimal string/number into BigInt scaled by 10^decimals,
 * rounding half away from zero at the `decimals` digit.
 */
export function toScaledBigInt(value, decimals) {
  const plain = toPlainDecimal(value);
  if (!plain || plain.startsWith('-')) return null;
  const clean = plain.replace(/^\+/, '');
  const [intPart = '0', fracPart = ''] = clean.split('.');
  const padded = fracPart.padEnd(decimals + 1, '0');
  const mainFrac = decimals > 0 ? padded.slice(0, decimals) : '';
  const roundDigit = Number(padded[decimals] || '0');
  let scaled = BigInt((intPart || '0') + mainFrac);
  if (roundDigit >= 5) scaled += 1n;
  return scaled;
}

/** Format a non-negative scaled BigInt back to a fixed-decimal string. */
export function formatScaledBigInt(scaled, decimals) {
  if (decimals <= 0) return scaled.toString();
  const s = scaled.toString().padStart(decimals + 1, '0');
  return `${s.slice(0, -decimals)}.${s.slice(-decimals)}`;
}

/** Floor the notional to whole lots without floating-point epsilon adjustments. */
export function entryQuantity(usd, price, qtyStep) {
  if (!Number.isFinite(usd) || !(usd > 0) || !Number.isFinite(price) || !(price > 0)) throw Error('Neplatná částka nebo cena.');
  const decimals = decimalsOf(qtyStep);
  const step = toScaledBigInt(qtyStep, decimals);
  const precision = Math.max(decimalsOf(usd), decimalsOf(price));
  const priceUnits = toScaledBigInt(price, precision);
  if (!step || !priceUnits) throw Error('Neplatná cena nebo krok trhu.');
  const lots = toScaledBigInt(usd, precision) * 10n ** BigInt(decimals) / (priceUnits * step);
  return formatScaledBigInt(lots * step, decimals);
}

export function closePlan(position, market, pct) {
  const size = position.sizeStr;
  if (pct === 100) return { qty: size, remaining: '0' };
  const decimals = decimalsOf(market.qtyStep);
  const step = toScaledBigInt(market.qtyStep, decimals);
  const total = toScaledBigInt(size, decimals);
  const min = toScaledBigInt(market.minQty, decimals);
  if (!step || !total || !min || total % step || ![25, 50, 75].includes(pct)) throw Error('Neplatné množství nebo krok trhu.');
  const part = total / step * BigInt(pct) / 100n * step;
  if (part < min) throw Error(`${pct} % pozice je méně než minimum ${market.minQty} ${market.base} – zavři větší část.`);
  if (total - part < min) throw Error('Zbytek by byl pod minimem trhu. Pro zavření celé pozice zvol 100 %.');
  return { qty: formatScaledBigInt(part, decimals), remaining: formatScaledBigInt(total - part, decimals) };
}

function alignedPrice(numerator, divisor, tickSize, up, precision) {
  const decimals = decimalsOf(tickSize);
  const tick = toScaledBigInt(tickSize, decimals);
  if (!tick || !numerator || !divisor) throw Error('Neplatná cena nebo krok trhu.');
  const denom = divisor * tick * 10n ** BigInt(precision - decimals);
  const steps = (numerator + (up ? denom - 1n : 0n)) / denom;
  if (steps <= 0n) throw Error('Neplatná limitní cena.');
  return formatScaledBigInt(steps * tick, decimals);
}

export function breakEvenPrice(position, tickSize, feePct = 0) {
  if (!(position.entry > 0) || !(Number(tickSize) > 0) || !Number.isFinite(feePct) || feePct < 0 || feePct > 1) return null;
  const precision = Math.max(decimalsOf(position.entry), decimalsOf(tickSize));
  const long = position.side === 'Buy';
  const fee = toScaledBigInt(feePct, 6) * (long ? 1n : -1n);
  return Number(alignedPrice(toScaledBigInt(position.entry, precision) * (100000000n + fee),
    100000000n - fee, tickSize, long, precision));
}
