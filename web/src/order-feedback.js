import { baseOf } from './format.js';

const LABELS = {
  accepted: 'Přijato · ověřuji plnění',
  working: 'Čeká na plnění',
  'partial-open': 'Částečně vyplněno · zbytek čeká',
  filled: 'Vyplněno',
  partial: 'Částečně vyplněno · zbytek zrušen',
  'partial-unknown': 'Částečně vyplněno · stav zbytku nepotvrzen',
  cancelled: 'Zrušeno · bez plnění',
  rejected: 'Odmítnuto',
  unknown: 'Stav nepotvrzen',
};

export function orderFeedback(order) {
  const action = order.kind === 'close' ? 'Zavření' : order.side === 'Sell' ? 'Short' : 'Long';
  const name = order.symbol ? `${action} ${baseOf(order.symbol)}` : 'Příkaz';
  const label = LABELS[order.phase];
  const filled = Number(order.filledQty) > 0;
  const qty = order.orderQty || order.qty;
  const error = order.phase === 'cancelled' || order.phase === 'rejected';
  const warn = ['partial', 'partial-open', 'partial-unknown', 'unknown'].includes(order.phase);
  const reason = order.reason || (order.code === 'EC_NoImmediateQtyToFill'
    ? 'V povoleném cenovém rozpětí nebylo dostupné okamžité plnění.'
    : undefined);
  const detail = [
    reason,
    order.code,
    filled && `Plnění ${order.filledQty}${qty ? ` / ${qty}` : ''}${order.avgPrice ? ` za průměrně ${order.avgPrice}` : ''}`,
    order.orderQty && `Velikost ${order.orderQty}`,
    order.limitPrice && `Virtuální limit ${order.limitPrice}`,
    'Virtuální příkaz v této kartě',
  ].filter(Boolean).join(' · ');
  return { name, label, detail, tone: error ? 'bad' : warn ? 'warn' : order.phase === 'filled' ? 'ok' : 'idle' };
}
