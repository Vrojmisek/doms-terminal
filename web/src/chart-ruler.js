import { tr, decimalPoint } from './i18n.js';
const MINUS = '\u2212';
const FLAT_EPS = 1e-12;
const LABEL_PAD = 6;
const LABEL_GAP = 10;

const isFiniteNumber = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * Computes signed price change from startPrice to endPrice, independent of horizontal direction.
 * Returns null if startPrice <= 0, endPrice < 0, or either value is non-finite.
 */
export function measurePriceMove(startPrice, endPrice) {
  if (!isFiniteNumber(startPrice) || !isFiniteNumber(endPrice)) return null;
  if (startPrice <= 0 || endPrice < 0) return null;

  const rawDiff = endPrice - startPrice;
  const rawPct = (rawDiff / startPrice) * 100;
  if (!Number.isFinite(rawDiff) || !Number.isFinite(rawPct)) return null;

  const isFlat = rawDiff === 0 || Math.abs(rawPct) < FLAT_EPS;
  const diff = isFlat ? 0 : rawDiff;
  const pct = isFlat ? 0 : rawPct;
  const direction = isFlat ? 'flat' : diff > 0 ? 'up' : 'down';

  return { startPrice, endPrice, diff, pct, direction };
}

/**
 * Formats signed percentage in Czech style: "+2,50 %", "−1,25 %", "0,00 %".
 */
export function formatRulerPercent(pct) {
  if (!isFiniteNumber(pct)) return '–';
  if (Math.abs(pct) < FLAT_EPS) return tr("0,00 %");

  const abs = Math.abs(pct);
  let digits = 2;
  if (abs < 0.01) digits = abs < 0.001 ? 4 : 3;

  const num = abs.toFixed(digits).replace('.', decimalPoint);
  const sign = pct > 0 ? '+' : MINUS;
  return `${sign}${num} %`;
}

function resolveDecimals(absValue, precision) {
  if (Number.isInteger(precision) && precision >= 0 && precision <= 12) {
    // If tick precision would collapse a tiny non-zero value to 0, widen automatically.
    if (absValue > 0 && absValue < 10 ** -precision) {
      const needed = Math.ceil(-Math.log10(absValue)) + 2;
      return Math.min(12, Math.max(precision, needed));
    }
    return precision;
  }
  if (absValue === 0) return 2;
  if (absValue >= 1000) return 1;
  if (absValue >= 1) return 2;
  if (absValue >= 0.01) return 4;
  const exp = Math.floor(Math.log10(absValue));
  return Math.min(12, Math.max(4, -exp + 3));
}

function formatUnsignedPrice(absValue, precision) {
  const digits = resolveDecimals(absValue, precision);
  return absValue.toFixed(digits);
}

/**
 * Formats a price cleanly without scientific notation, preserving small decimals.
 */
export function formatRulerPrice(price, precision) {
  if (!isFiniteNumber(price) || price < 0) return '–';
  return formatUnsignedPrice(Math.abs(price), precision);
}

/**
 * Formats a signed absolute price difference with + or Unicode minus (−).
 */
export function formatRulerDiff(diff, precision) {
  if (!isFiniteNumber(diff)) return '–';
  if (Math.abs(diff) < FLAT_EPS) {
    const digits = Number.isInteger(precision) && precision >= 0 && precision <= 12 ? precision : 2;
    return (0).toFixed(digits);
  }
  const sign = diff > 0 ? '+' : MINUS;
  return `${sign}${formatUnsignedPrice(Math.abs(diff), precision)}`;
}

/**
 * Reads plotting area dimensions (excluding right price axis and bottom time axis).
 */
export function readPlotMetrics(chart, box) {
  const boxW = isFiniteNumber(box?.clientWidth) ? Math.max(0, box.clientWidth) : 0;
  const boxH = isFiniteNumber(box?.clientHeight) ? Math.max(0, box.clientHeight) : 0;

  let pane = null;
  try {
    pane = typeof chart?.paneSize === 'function' ? chart.paneSize() : null;
  } catch {
    pane = null;
  }

  let tsW = 0;
  let tsH = 0;
  try {
    const ts = chart?.timeScale?.();
    tsW = isFiniteNumber(ts?.width?.()) ? ts.width() : 0;
    tsH = isFiniteNumber(ts?.height?.()) ? ts.height() : 0;
  } catch {
    /* ignore */
  }

  let psW = 0;
  try {
    const ps = chart?.priceScale?.('right');
    psW = isFiniteNumber(ps?.width?.()) ? ps.width() : 0;
  } catch {
    /* ignore */
  }

  const rawW = isFiniteNumber(pane?.width) && pane.width > 0
    ? pane.width
    : tsW > 0
      ? tsW
      : Math.max(0, boxW - psW);

  const rawH = isFiniteNumber(pane?.height) && pane.height > 0
    ? pane.height
    : Math.max(0, boxH - tsH);

  const width = Math.max(0, Math.round(boxW > 0 ? Math.min(boxW, rawW) : rawW));
  const height = Math.max(0, Math.round(boxH > 0 ? Math.min(boxH, rawH) : rawH));
  const rightAxis = Math.max(0, Math.round(boxW > 0 ? boxW - width : psW));
  const bottomAxis = Math.max(0, Math.round(boxH > 0 ? boxH - height : tsH));

  return { width, height, rightAxis, bottomAxis };
}

/**
 * Clamps a local pixel point strictly inside the valid plotting area.
 */
export function clampPointToPlot(point, plot) {
  const maxX = Math.max(0, (plot?.width || 0) - 1);
  const maxY = Math.max(0, (plot?.height || 0) - 1);
  const x = isFiniteNumber(point?.x) ? Math.max(0, Math.min(point.x, maxX)) : 0;
  const y = isFiniteNumber(point?.y) ? Math.max(0, Math.min(point.y, maxY)) : 0;
  return { x, y };
}

/**
 * Converts a local plotting coordinate (x, y) into chart data coordinates { logical, price }.
 * Returns null if the chart has no scale data or price is invalid (<= 0 / non-finite).
 */
export function pointToAnchor(point, chart, series, plot) {
  if (!chart || !series || !(plot?.width > 0) || !(plot?.height > 0)) return null;
  const clamped = clampPointToPlot(point, plot);
  const logical = chart.timeScale?.()?.coordinateToLogical?.(clamped.x);
  const price = series.coordinateToPrice?.(clamped.y);
  if (!isFiniteNumber(logical) || !isFiniteNumber(price) || !(price > 0)) return null;
  return { logical, price };
}

/**
 * Projects a data-space measurement { start: { logical, price }, end: { logical, price } }
 * onto current chart pixel coordinates without mutating the stored anchor data.
 */
export function projectMeasurement(measurement, chart, series, plot) {
  if (!measurement?.start || !measurement?.end || !chart || !series) return null;
  const move = measurePriceMove(measurement.start.price, measurement.end.price);
  if (!move) return null;

  const ts = chart.timeScale?.();
  if (!ts) return null;

  const startX = ts.logicalToCoordinate?.(measurement.start.logical);
  const endX = ts.logicalToCoordinate?.(measurement.end.logical);
  const startY = series.priceToCoordinate?.(measurement.start.price);
  const endY = series.priceToCoordinate?.(measurement.end.price);

  if (!isFiniteNumber(startX) || !isFiniteNumber(endX) || !isFiniteNumber(startY) || !isFiniteNumber(endY)) {
    return null;
  }

  const minX = Math.min(startX, endX);
  const maxX = Math.max(startX, endX);
  const minY = Math.min(startY, endY);
  const maxY = Math.max(startY, endY);
  const rect = {
    x: minX,
    y: minY,
    width: Math.max(0, maxX - minX),
    height: Math.max(0, maxY - minY),
  };

  const plotW = plot?.width || 0;
  const plotH = plot?.height || 0;
  const visible = plotW > 0 && plotH > 0 && maxX >= 0 && minX <= plotW && maxY >= 0 && minY <= plotH;

  return { startX, startY, endX, endY, rect, move, visible };
}

/**
 * Computes clamped inline (left, top) coordinates for .ruler-label inside the plotting area.
 */
export function computeLabelPosition(projected, plot, labelSize = { width: 152, height: 46 }) {
  const plotW = Math.max(0, plot?.width || 0);
  const plotH = Math.max(0, plot?.height || 0);
  const labelW = Math.max(40, labelSize?.width || 152);
  const labelH = Math.max(24, labelSize?.height || 46);

  const visibleMinX = Math.max(0, Math.min(projected.startX, projected.endX));
  const visibleMaxX = Math.min(plotW, Math.max(projected.startX, projected.endX));
  const centerX = (visibleMinX + visibleMaxX) / 2;

  const preferredLeft = centerX - labelW / 2;
  const maxLeft = Math.max(LABEL_PAD, plotW - labelW - LABEL_PAD);
  const left = Math.round(Math.max(LABEL_PAD, Math.min(preferredLeft, maxLeft)));

  const dir = projected.move?.direction;
  const aboveTop = projected.rect.y - labelH - LABEL_GAP;
  const belowTop = projected.rect.y + projected.rect.height + LABEL_GAP;
  const maxTop = Math.max(LABEL_PAD, plotH - labelH - LABEL_PAD);

  let preferredTop;
  if (dir === 'up') {
    preferredTop = aboveTop >= LABEL_PAD ? aboveTop : belowTop <= maxTop ? belowTop : projected.endY + LABEL_GAP;
  } else {
    preferredTop = belowTop <= maxTop ? belowTop : aboveTop >= LABEL_PAD ? aboveTop : projected.endY - labelH - LABEL_GAP;
  }

  const top = Math.round(Math.max(LABEL_PAD, Math.min(preferredTop, maxTop)));
  return { left, top };
}

/**
 * Builds an SVG path string connecting (x1, y1) -> (x2, y2) with a directional arrowhead at (x2, y2).
 */
export function buildRulerPath(x1, y1, x2, y2) {
  if (!isFiniteNumber(x1) || !isFiniteNumber(y1) || !isFiniteNumber(x2) || !isFiniteNumber(y2)) return '';
  const r = (n) => Math.round(n * 10) / 10;
  const base = `M ${r(x1)} ${r(y1)} L ${r(x2)} ${r(y2)}`;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 12) return base;

  const angle = Math.atan2(dy, dx);
  const headLen = Math.min(9, dist * 0.35);
  const spread = Math.PI / 6;
  const ax1 = x2 - headLen * Math.cos(angle - spread);
  const ay1 = y2 - headLen * Math.sin(angle - spread);
  const ax2 = x2 - headLen * Math.cos(angle + spread);
  const ay2 = y2 - headLen * Math.sin(angle + spread);

  return `${base} M ${r(ax1)} ${r(ay1)} L ${r(x2)} ${r(y2)} L ${r(ax2)} ${r(ay2)}`;
}
