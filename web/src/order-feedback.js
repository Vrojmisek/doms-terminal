import { message } from './translate-message.js';
import { tr, onLanguage } from './i18n.js';
import { baseOf } from './format.js';

let LABELS;
onLanguage(() => {
  LABELS = {
    sending: tr("Odesílám"),
    accepted: tr("Přijato · ověřuji plnění"),
    working: tr("Čeká na plnění"),
    'partial-open': tr("Částečně vyplněno · zbytek čeká"),
    filled: tr("Vyplněno"),
    partial: tr("Částečně vyplněno · zbytek zrušen"),
    'partial-unknown': tr("Částečně vyplněno · stav zbytku nepotvrzen"),
    cancelled: tr("Zrušeno · bez plnění"),
    rejected: tr("Odmítnuto"),
    unknown: tr("Stav nepotvrzen"),
  };
});

export function orderFeedback(order) {
  const action = order.kind === 'close' ? tr("Zavření") : order.side === 'Sell' ? 'Short' : 'Long';
  const name = order.symbol ? `${action} ${baseOf(order.symbol)}` : tr("Příkaz");
  const label = LABELS[order.phase];
  const filled = Number(order.filledQty) > 0;
  const qty = order.orderQty || order.qty;
  const error = order.phase === 'cancelled' || order.phase === 'rejected';
  const warn = ['partial', 'partial-open', 'partial-unknown', 'unknown'].includes(order.phase);
  const reason = message(order.reason) || (order.code === 'EC_NoImmediateQtyToFill'
    ? tr("V povoleném cenovém rozpětí nebylo dostupné okamžité plnění.")
    : undefined);
  const detail = [
    reason,
    order.code,
    filled && tr("Plnění {0}{1}{2}", order.filledQty, qty ? ` / ${qty}` : '', order.avgPrice ? tr(" za průměrně {0}", order.avgPrice) : ''),
    order.orderQty && tr("Velikost {0}", order.orderQty),
    order.limitPrice && tr("Virtuální limit {0}", order.limitPrice),
    tr("Virtuální příkaz v této kartě"),
  ].filter(Boolean).join(' · ');
  return { name, label, detail, tone: error ? 'bad' : warn ? 'warn' : order.phase === 'filled' ? 'ok' : 'idle' };
}
