import { entryQuantity, closePlan, breakEvenPrice } from './trade-math.mjs';
import { MARKETS } from './market.mjs';

const marketFor = symbol => MARKETS.find(m => m.symbol === symbol) ??
  { qtyStep: '0.00000001', minQty: '0.00000001', tickSize: '0.01', base: symbol };
const part = (p, pct) => Number(closePlan({ sizeStr: String(p.size) }, marketFor(p.symbol), pct).qty);

function protection(p) {
  const levels = list => list.map(({ price, qty }) => ({ price, qty }));
  const state = { sl: p.sl, tp: p.tp, partialSl: levels(p.stops), partialTp: levels(p.targets) };
  p.changes.push({ at: Date.now(), ...state });
  if (p.changes.length > 100) p.changes.shift();
}

// Pure local simulator. This module has no network, credentials or exchange adapter.
export const STARTING_BALANCE = 10_000;
export const FEE_RATE = 0.00055;
export const MAX_ORDER_USD = 20_000;
export const LEVERAGE_OPTIONS = [1, 2, 3, 5, 10];
const round = (n) => Math.round(n * 1e8) / 1e8;
const positive = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0;
const id = () => globalThis.crypto.randomUUID();
const copy = (v) => structuredClone(v);

export class PaperAccount {
  constructor() { this.reset(); }
  reset() {
    this.balance = STARTING_BALANCE;
    this.leverage = 1;
    this.positions = [];
    this.limits = [];
    this.closedPnl = [];
    this.prices = {};
    this.alerts = [];
  }
  snapshot() {
    const positions = this.positions.map((p) => ({ ...p, sizeStr: String(round(p.size)), mark: this.prices[p.symbol],
      pnl: round((this.prices[p.symbol] - p.entry) * p.size * (p.side === 'Buy' ? 1 : -1)),
      liq: p.entry * (1 - (p.side === 'Buy' ? 1 : -1) / p.leverage), positionIdx: 0 }));
    const upl = positions.reduce((v, p) => v + p.pnl, 0);
    const margin = positions.reduce((v, p) => v + p.entry * p.size / p.leverage, 0) + this.reservedMargin();
    const orders = positions.flatMap((p) => [...p.stops, ...p.targets].map((s) => ({
      orderId: s.id, symbol: p.symbol, side: p.side === 'Buy' ? 'Sell' : 'Buy',
      qty: String(s.qty), leavesQty: String(s.qty), triggerPrice: s.price,
      stopType: p.targets.includes(s) ? 'PartialTakeProfit' : 'PartialStopLoss', status: 'Untriggered', reduceOnly: true,
      positionIdx: 0, filled: '0', created: s.created,
    })));
    orders.push(...this.limits.map(o => ({ ...o, qty: String(o.qty), leavesQty: String(o.qty), type: 'Limit', status: 'New', filled: '0' })));
    return copy({ positions, orders, closedPnl: this.closedPnl, alerts: this.alerts,
      wallet: { balance: this.balance, equity: round(this.balance + upl), available: round(Math.max(0, this.balance + upl - margin)), upl },
      leverage: this.leverage });
  }
  reservedMargin(leverage = this.leverage) {
    return this.limits.reduce((sum, o) => sum + o.qty * o.price * (1 / leverage + FEE_RATE), 0);
  }
  price(symbol) {
    const p = this.prices[symbol];
    if (!positive(p)) throw new Error('Cena tohoto páru zatím není dostupná.');
    return p;
  }
  position(symbol) {
    const p = this.positions.find((p) => p.symbol === symbol);
    if (!p) throw new Error('Virtuální pozice už není otevřená.');
    return p;
  }
  updatePrices(prices) {
    for (const [symbol, price] of Object.entries(prices)) {
      if (/^[A-Z][A-Z0-9.]{0,9}$/.test(symbol) && positive(price)) this.prices[symbol] = price;
    }
    for (const original of [...this.positions]) {
      const p = this.positions.find((p) => p.symbol === original.symbol);
      if (!p) continue;
      const mark = this.price(p.symbol), dir = p.side === 'Buy' ? 1 : -1;
      if ((mark - p.entry) * p.size * dir <= -p.entry * p.size / p.leverage) {
        this.close(p.symbol, 100, 'Simulovaná likvidace');
      } else if ((p.tp && (mark - p.tp) * dir >= 0) || (p.sl && (mark - p.sl) * dir <= 0)) {
        this.close(p.symbol, 100, p.tp && (mark - p.tp) * dir >= 0 ? 'Take profit' : 'Stop loss');
      } else {
        for (const [field, direction, reason] of [['stops', -1, 'Částečný stop loss'], ['targets', 1, 'Částečný take profit']]) {
          for (const level of [...p[field]]) {
            if ((mark - level.price) * dir * direction < 0 || !this.positions.includes(p)) continue;
            const current = p[field].find(s => s.id === level.id);
            if (!current) continue;
            p[field] = p[field].filter(s => s.id !== level.id);
            this.closeQty(p, Math.min(current.qty, p.size), reason);
          }
        }
      }
    }
    for (const limit of [...this.limits]) {
      const mark = this.price(limit.symbol);
      if (limit.side === 'Buy' ? mark > limit.price : mark < limit.price) continue;
      this.limits = this.limits.filter(o => o.orderId !== limit.orderId);
      try { this.fill(limit.symbol, limit.side, limit.qty, mark); }
      catch { /* Price changed and margin no longer covers the fill. Keep it pending. */ this.limits.push(limit); }
    }
    const hits = this.alerts.filter((a) => a.dir === 'up' ? this.prices[a.symbol] >= a.price : this.prices[a.symbol] <= a.price);
    this.alerts = this.alerts.filter((a) => !hits.includes(a));
    return hits;
  }
  validateOrder(side, usd) {
    if (!['Buy', 'Sell'].includes(side) || !positive(usd) || usd > MAX_ORDER_USD) throw new Error('Zadej platný směr a částku do 20 000 USD.');
  }
  order(symbol, side, usd, origin = null) {
    this.validateOrder(side, usd);
    const price = this.price(symbol);
    return this.fill(symbol, side, Number(entryQuantity(usd, price, marketFor(symbol).qtyStep)), price, origin);
  }
  limit(symbol, side, usd, price) {
    this.validateOrder(side, usd);
    if (!positive(price)) throw new Error('Zadej kladnou limitní cenu.');
    const mark = this.price(symbol);
    const qty = Number(entryQuantity(usd, price, marketFor(symbol).qtyStep));
    if (qty <= 0) throw new Error('Zvolená velikost je příliš malá.');
    if (side === 'Buy' ? mark <= price : mark >= price) {
      this.fill(symbol, side, qty, mark);
      return 'filled';
    }
    if (this.limits.length >= 50) throw new Error('Nejvýše 50 čekajících limitních příkazů.');
    if (qty * price * (1 / this.leverage + FEE_RATE) > this.snapshot().wallet.available + 1e-8) throw new Error('Nedostatek virtuální marže pro čekající příkaz.');
    this.limits.push({orderId:id(), symbol, side, qty, price, created:Date.now()});
    return 'pending';
  }
  cancelLimit(orderId) {
    this.limits = this.limits.filter(o => o.orderId !== orderId);
  }
  /** Moves a resting limit like an exchange amend. A price that crosses the mark fills now. */
  amendLimit(orderId, price, expectedPrice) {
    if (!positive(price)) throw new Error('Zadej kladnou limitní cenu.');
    const order = this.limits.find(o => o.orderId === orderId);
    if (!order) throw new Error('Limitní příkaz už není aktivní.');
    if (expectedPrice != null && Math.abs(order.price - expectedPrice) > order.price * 1e-9) throw new Error('Limit se mezitím změnil. Zkus to znovu.');
    const mark = this.price(order.symbol);
    const others = this.limits.filter(o => o !== order);
    if (order.side === 'Buy' ? mark <= price : mark >= price) {
      this.limits = others;
      try { this.fill(order.symbol, order.side, order.qty, mark); }
      catch (e) { this.limits.push(order); throw e; }
      return 'filled';
    }
    const before = order.price;
    order.price = price;
    if (this.snapshot().wallet.available < -1e-8) { order.price = before; throw new Error('Nedostatek virtuální marže pro novou cenu.'); }
    return 'pending';
  }
  fill(symbol, side, qty, price, origin = null) {
    const before = copy({ balance: this.balance, positions: this.positions, closedPnl: this.closedPnl });
    try {
      if (qty <= 0) throw new Error('Zvolená velikost je příliš malá.');
      let p = this.positions.find((p) => p.symbol === symbol);
      if (p && p.side !== side) {
        const closed = Math.min(qty, p.size);
        this.closeQty(p, closed, 'Protiobchod');
        qty = round(qty - closed);
        p = this.positions.find((p) => p.symbol === symbol);
      }
      if (qty > 1e-10) {
        const cost = qty * price, fee = cost * FEE_RATE;
        if (cost / this.leverage + fee > this.snapshot().wallet.available + 1e-8) throw new Error('Nedostatek virtuální marže. Zmenši obchod nebo zavři pozici.');
        this.balance = round(this.balance - fee);
        if (p) {
          p.entry = (p.entry * p.size + cost) / (p.size + qty);
          p.size = round(p.size + qty);
          p.entryFees += fee;
          const nextKind = origin?.kind ?? 'manual';
          if (p.originKind !== nextKind || p.origin?.newsId !== origin?.newsId) p.originKind = 'mixed';
          p.origin ??= origin;
        } else {
          this.positions.push({ id: id(), opened: Date.now(), changes: [], symbol, side, size: qty, entry: price, leverage: this.leverage, tp: null, sl: null, stops: [], targets: [], entryFees: fee, origin, originKind:origin?.kind ?? 'manual' });
        }
      }
      return this.snapshot();
    } catch (e) { Object.assign(this, before); throw e; }
  }
  close(symbol, pct = 100, reason = 'Ruční uzavření', expected, remainder = false) {
    if (!positive(pct) || pct > 100) throw new Error('Podíl musí být od 0 do 100 %.');
    const p = this.position(symbol);
    if (expected && (expected.id !== p.id || expected.side !== p.side || expected.entry !== p.entry ||
      (remainder && pct === 100 ? p.size > expected.size : p.size !== expected.size))) {
      throw new Error('Pozice se změnila. Otevři nabídku znovu.');
    }
    this.closeQty(p, part(p, pct), reason);
    return this.snapshot();
  }
  closeQty(p, qty, reason) {
    const exit = this.price(p.symbol), ratio = qty / p.size;
    const exitFee = qty * exit * FEE_RATE, entryFee = p.entryFees * ratio;
    const gross = (exit - p.entry) * qty * (p.side === 'Buy' ? 1 : -1);
    this.balance = round(Math.max(0, this.balance + gross - exitFee));
    const time = Date.now();
    this.closedPnl.unshift({ id: id(), time, opened: p.opened, closed: time, changes: copy(p.changes), symbol: p.symbol, direction: p.side === 'Buy' ? 'long' : 'short',
      qty, entry: p.entry, exit, leverage: p.leverage, pnl: round(gross - entryFee - exitFee), fee: round(entryFee + exitFee), reason, origin:p.origin, originKind:p.originKind });
    this.closedPnl = this.closedPnl.slice(0, 500);
    p.size = round(p.size - qty);
    p.entryFees -= entryFee;
    if (p.size <= 1e-10) this.positions = this.positions.filter((v) => v !== p);
    else {
      const hadLevels = p.stops.length || p.targets.length || reason.startsWith('Částečný');
      // Reduce remaining stop quantities to the remaining position, nearest levels first.
      for (const field of ['stops', 'targets']) {
        let remaining = p.size;
        p[field] = p[field].map(s => {
          const qty = Math.min(s.qty, remaining);
          remaining = round(remaining - qty);
          return {...s, qty};
        }).filter(s => s.qty > 1e-10);
      }
      if (hadLevels) protection(p);
    }
  }
  setLeverage(value) {
    if (!LEVERAGE_OPTIONS.includes(value)) throw new Error('Zvol virtuální páku 1×, 2×, 3×, 5× nebo 10×.');
    const margin = this.positions.reduce((v, p) => v + p.entry * p.size / value, 0) + this.reservedMargin(value);
    if (margin > this.snapshot().wallet.equity) throw new Error('Pro tuto páku nestačí virtuální marže.');
    this.leverage = value;
    this.positions.forEach((p) => { p.leverage = value; });
  }
  guardPosition(p, expectedSide, expectedSize) {
    if (expectedSide !== p.side || !positive(Number(expectedSize)) || Math.abs(Number(expectedSize) - p.size) > p.size * 1e-8) throw new Error('Pozice se změnila. Otevři nastavení znovu.');
  }
  validateTrigger(p, price, kind = 'sl') {
    if (!positive(price) || (price - this.price(p.symbol)) * (p.side === 'Buy' ? 1 : -1) * (kind === 'tp' ? 1 : -1) <= 0) {
      throw new Error('Spouštěcí cena je na nesprávné straně aktuální ceny.');
    }
  }
  tpsl(symbol, patch, expected) {
    const p = this.position(symbol);
    if (expected && (expected.expectedSide !== p.side || p[Object.keys(patch)[0]] !== expected.expectedPrice)) {
      throw new Error('Úroveň se změnila. Zkontroluj pozici.');
    }
    for (const key of ['tp', 'sl']) if (patch[key] !== undefined && patch[key] !== null) this.validateTrigger(p, patch[key], key);
    for (const key of ['tp', 'sl']) if (patch[key] !== undefined) p[key] = patch[key];
    if (patch.sl !== undefined) p.stops = [];
    if (patch.tp !== undefined) p.targets = [];
    protection(p);
  }
  split(symbol, { levels, expectedSide, expectedSize }) {
    const p = this.position(symbol);
    this.guardPosition(p, expectedSide, expectedSize);
    if (!Array.isArray(levels) || !levels.length || levels.length > 5 || levels.some((l) => !positive(Number(l.pct))) || Math.abs(levels.reduce((sum, l) => sum + Number(l.pct), 0) - 100) > 0.01) throw new Error('Zadej 1 až 5 úrovní s celkovým podílem 100 %.');
    let left = Math.round(p.size * 1e8);
    const stops = levels.map((l, i) => {
      const price = Number(l.triggerPrice ?? l.price);
      this.validateTrigger(p, price);
      const lots = i === levels.length - 1 ? left : Math.floor(Math.round(p.size * 1e8) * Number(l.pct) / 100);
      if (lots < 1) throw new Error('Pro rozdělení je pozice příliš malá.');
      left -= lots;
      return { id: id(), price, qty: lots / 1e8, created: Date.now() };
    });
    p.sl = null;
    p.stops = stops;
    protection(p);
  }
  quickSl(symbol, price, pct, expectedSide, expectedSize, be) {
    const p = this.position(symbol);
    this.guardPosition(p, expectedSide, expectedSize);
    this.validateTrigger(p, price);
    if (![25, 50, 75, 100].includes(pct)) throw new Error('Neplatný podíl stop lossu.');
    if (be && (p.entry !== be.entry || p.sl !== be.sl || p.stops.length || pct !== 100 ||
      price !== breakEvenPrice(p, marketFor(symbol).tickSize, be.fee) ||
      (p.sl && (price - p.sl) * (p.side === 'Buy' ? 1 : -1) <= 0))) {
      throw new Error('Pozice nebo ochrana se změnila. Zkontroluj stop loss.');
    }
    if (pct === 100) { p.sl = price; p.stops = []; protection(p); return; }
    const target = part(p, pct);
    const others = p.sl ? [{ id: id(), price: p.sl, qty: p.size, created: Date.now() }] : p.stops;
    let remaining = round(p.size - target);
    const retained = others.filter((s) => s.price !== price).sort((a, b) => p.side === 'Buy' ? b.price - a.price : a.price - b.price)
      .map((s) => { const qty = Math.min(s.qty, remaining); remaining = round(remaining - qty); return { ...s, qty }; }).filter((s) => s.qty > 1e-10);
    if (retained.length >= 5) throw new Error('Nejvýše pět stop úrovní. Uprav existující úroveň.');
    p.sl = null;
    p.stops = [{ id: id(), price, qty: target, created: Date.now() }, ...retained];
    protection(p);
  }
  amendSl(symbol, stopId, price) {
    const p = this.position(symbol);
    this.validateTrigger(p, price);
    const stop = p.stops.find((s) => s.id === stopId);
    if (!stop) throw new Error('Stop příkaz už není aktivní.');
    stop.price = price;
    protection(p);
  }
  quickTp(symbol, price, pct, expectedSide, expectedSize) {
    const p = this.position(symbol);
    this.guardPosition(p, expectedSide, expectedSize);
    this.validateTrigger(p, price, 'tp');
    if (![25, 50, 75, 100].includes(pct)) throw new Error('Neplatný podíl take profitu.');
    if (pct === 100) { p.tp = price; p.targets = []; protection(p); return; }
    const qty = part(p, pct);
    const others = p.tp ? [{id:id(), price:p.tp, qty:p.size, created:Date.now()}] : p.targets;
    let remaining = round(p.size - qty);
    const kept = others.filter(s => s.price !== price)
      .sort((a,b) => p.side === 'Buy' ? a.price - b.price : b.price - a.price)
      .map(s => {const size = Math.min(s.qty, remaining); remaining = round(remaining - size); return {...s, qty:size};})
      .filter(s => s.qty > 1e-10);
    if (kept.length >= 5) throw new Error('Nejvýše pět úrovní take profitu.');
    p.tp = null;
    p.targets = [{id:id(), price, qty, created:Date.now()}, ...kept];
    protection(p);
  }
  amendTp(symbol, orderId, price) {
    const p = this.position(symbol);
    this.validateTrigger(p, price, 'tp');
    const target = p.targets.find(s => s.id === orderId);
    if (!target) throw new Error('Cíl už není aktivní.');
    target.price = price;
    protection(p);
  }
  cancelTp(symbol, orderId) {
    const p = this.position(symbol);
    p.targets = p.targets.filter(s => s.id !== orderId);
    protection(p);
  }
  cancelSl(symbol, stopId) {
    const p = this.position(symbol);
    p.stops = p.stops.filter((s) => s.id !== stopId);
    protection(p);
  }
  alert(op, { symbol, price, alertId }) {
    if (op === 'clear') this.alerts = this.alerts.filter((a) => a.symbol !== symbol);
    else if (op === 'remove') this.alerts = this.alerts.filter((a) => a.id !== alertId);
    else {
      if (!positive(price)) throw new Error('Neplatná cena alertu.');
      const dir = price > this.price(symbol) ? 'up' : 'down';
      if (op === 'move') {
        const alert = this.alerts.find((a) => a.id === alertId);
        if (!alert) throw new Error('Alert už není aktivní.');
        Object.assign(alert, { price, dir });
      } else if (op === 'add' && this.alerts.length < 50) this.alerts.push({ id: id(), symbol, price, dir, created: Date.now() });
      else throw new Error('Neplatná operace nebo limit 50 alertů.');
    }
  }
}
