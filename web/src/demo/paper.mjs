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
    this.closedPnl = [];
    this.prices = {};
    this.alerts = [];
  }
  snapshot() {
    const positions = this.positions.map((p) => ({ ...p, sizeStr: String(round(p.size)), mark: this.prices[p.symbol],
      pnl: round((this.prices[p.symbol] - p.entry) * p.size * (p.side === 'Buy' ? 1 : -1)),
      liq: p.entry * (1 - (p.side === 'Buy' ? 1 : -1) / p.leverage), positionIdx: 0 }));
    const upl = positions.reduce((v, p) => v + p.pnl, 0);
    const margin = positions.reduce((v, p) => v + p.entry * p.size / p.leverage, 0);
    const orders = positions.flatMap((p) => p.stops.map((s) => ({
      orderId: s.id, symbol: p.symbol, side: p.side === 'Buy' ? 'Sell' : 'Buy',
      qty: String(s.qty), leavesQty: String(s.qty), triggerPrice: s.price,
      stopType: 'PartialStopLoss', status: 'Untriggered', reduceOnly: true,
      positionIdx: 0, filled: '0', created: s.created,
    })));
    return copy({ positions, orders, closedPnl: this.closedPnl, alerts: this.alerts,
      wallet: { balance: this.balance, equity: round(this.balance + upl), available: round(Math.max(0, this.balance + upl - margin)), upl },
      leverage: this.leverage });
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
        for (const stop of [...p.stops]) {
          if ((mark - stop.price) * dir <= 0 && this.positions.includes(p)) {
            p.stops = p.stops.filter((s) => s.id !== stop.id);
            this.closeQty(p, Math.min(stop.qty, p.size), 'Částečný stop loss');
          }
        }
      }
    }
    const hits = this.alerts.filter((a) => a.dir === 'up' ? this.prices[a.symbol] >= a.price : this.prices[a.symbol] <= a.price);
    this.alerts = this.alerts.filter((a) => !hits.includes(a));
    return hits;
  }
  order(symbol, side, usd) {
    if (!['Buy', 'Sell'].includes(side) || !positive(usd) || usd > MAX_ORDER_USD) throw new Error('Zadej platný směr a částku do 20 000 USD.');
    const price = this.price(symbol);
    const before = copy({ balance: this.balance, positions: this.positions, closedPnl: this.closedPnl });
    try {
      let qty = round(usd / price);
      if (qty <= 0) throw new Error('Zvolená velikost je příliš malá.');
      let p = this.positions.find((p) => p.symbol === symbol);
      if (p && p.side !== side) {
        const closed = Math.min(qty, p.size);
        this.closeQty(p, closed, 'Protiobchod');
        qty -= closed;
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
        } else {
          this.positions.push({ symbol, side, size: qty, entry: price, leverage: this.leverage, tp: null, sl: null, stops: [], entryFees: fee });
        }
      }
      return this.snapshot();
    } catch (e) { Object.assign(this, before); throw e; }
  }
  close(symbol, pct = 100, reason = 'Ruční uzavření') {
    if (!positive(pct) || pct > 100) throw new Error('Podíl musí být od 0 do 100 %.');
    const p = this.position(symbol);
    this.closeQty(p, p.size * pct / 100, reason);
    return this.snapshot();
  }
  closeQty(p, qty, reason) {
    const exit = this.price(p.symbol), ratio = qty / p.size;
    const exitFee = qty * exit * FEE_RATE, entryFee = p.entryFees * ratio;
    const gross = (exit - p.entry) * qty * (p.side === 'Buy' ? 1 : -1);
    this.balance = round(Math.max(0, this.balance + gross - exitFee));
    this.closedPnl.unshift({ id: id(), time: Date.now(), symbol: p.symbol, direction: p.side === 'Buy' ? 'long' : 'short',
      qty, entry: p.entry, exit, leverage: p.leverage, pnl: round(gross - entryFee - exitFee), reason });
    this.closedPnl = this.closedPnl.slice(0, 500);
    p.size = round(p.size - qty);
    p.entryFees -= entryFee;
    if (p.size <= 1e-10) this.positions = this.positions.filter((v) => v !== p);
    else {
      // Reduce remaining stop quantities to the remaining position, nearest levels first.
      let remaining = p.size;
      p.stops = p.stops.map((s) => { const qty = Math.min(s.qty, remaining); remaining -= qty; return { ...s, qty }; }).filter((s) => s.qty > 1e-10);
    }
  }
  setLeverage(value) {
    if (!LEVERAGE_OPTIONS.includes(value)) throw new Error('Zvol virtuální páku 1×, 2×, 3×, 5× nebo 10×.');
    const margin = this.positions.reduce((v, p) => v + p.entry * p.size / value, 0);
    if (margin > this.snapshot().wallet.equity) throw new Error('Pro tuto páku nestačí virtuální marže.');
    this.leverage = value;
    this.positions.forEach((p) => { p.leverage = value; });
  }
  guardPosition(p, expectedSide, expectedSize) {
    if (expectedSide !== p.side || Math.abs(Number(expectedSize) - p.size) > p.size * 1e-8) throw new Error('Pozice se změnila. Otevři nastavení stop lossu znovu.');
  }
  validateTrigger(p, price, kind = 'sl') {
    if (!positive(price) || (price - this.price(p.symbol)) * (p.side === 'Buy' ? 1 : -1) * (kind === 'tp' ? 1 : -1) <= 0) {
      throw new Error('Spouštěcí cena je na nesprávné straně aktuální ceny.');
    }
  }
  tpsl(symbol, patch) {
    const p = this.position(symbol);
    for (const key of ['tp', 'sl']) if (patch[key] !== undefined && patch[key] !== null) this.validateTrigger(p, patch[key], key);
    for (const key of ['tp', 'sl']) if (patch[key] !== undefined) p[key] = patch[key];
    if (patch.sl !== undefined) p.stops = [];
  }
  split(symbol, { levels, expectedSide, expectedSize }) {
    const p = this.position(symbol);
    this.guardPosition(p, expectedSide, expectedSize);
    if (!Array.isArray(levels) || !levels.length || levels.length > 5 || levels.some((l) => !positive(Number(l.pct))) || Math.abs(levels.reduce((sum, l) => sum + Number(l.pct), 0) - 100) > 0.01) throw new Error('Zadej 1 až 5 úrovní s celkovým podílem 100 %.');
    const stops = levels.map((l) => {
      const price = Number(l.triggerPrice ?? l.price);
      this.validateTrigger(p, price);
      return { id: id(), price, qty: p.size * Number(l.pct) / 100, created: Date.now() };
    });
    p.sl = null;
    p.stops = stops;
  }
  quickSl(symbol, price, pct, expectedSide, expectedSize) {
    const p = this.position(symbol);
    this.guardPosition(p, expectedSide, expectedSize);
    this.validateTrigger(p, price);
    if (![25, 50, 75, 100].includes(pct)) throw new Error('Neplatný podíl stop lossu.');
    if (pct === 100) { p.sl = price; p.stops = []; return; }
    const target = p.size * pct / 100;
    const others = p.sl ? [{ id: id(), price: p.sl, qty: p.size, created: Date.now() }] : p.stops;
    let remaining = p.size - target;
    const retained = others.filter((s) => s.price !== price).sort((a, b) => p.side === 'Buy' ? b.price - a.price : a.price - b.price)
      .map((s) => { const qty = Math.min(s.qty, remaining); remaining -= qty; return { ...s, qty }; }).filter((s) => s.qty > 1e-10);
    if (retained.length >= 5) throw new Error('Nejvýše pět stop úrovní. Uprav existující úroveň.');
    p.sl = null;
    p.stops = [{ id: id(), price, qty: target, created: Date.now() }, ...retained];
  }
  amendSl(symbol, stopId, price) {
    const p = this.position(symbol);
    this.validateTrigger(p, price);
    const stop = p.stops.find((s) => s.id === stopId);
    if (!stop) throw new Error('Stop příkaz už není aktivní.');
    stop.price = price;
  }
  cancelSl(symbol, stopId) {
    const p = this.position(symbol);
    p.stops = p.stops.filter((s) => s.id !== stopId);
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
