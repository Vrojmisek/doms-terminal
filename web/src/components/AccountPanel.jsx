import { tr, onLanguage, uiLocale, decimalPoint } from '../i18n.js';
import { useLanguage } from '../useLanguage.js';
import { message } from '../translate-message.js';
import React from 'react';
import * as Tabs from '@radix-ui/react-tabs';
import { X } from 'lucide-react';
import { useData, useUi } from '../store.js';
import { closePlan } from '../demo/trade-math.mjs';
import { cancelOrder, closeBusy, closePosition, removeAlert } from '../server.js';
import { baseOf, fmtCloseAction, fmtPct, fmtPrice, fmtUsd } from '../format.js';
import { PnlSummary } from './PnlDashboard.jsx';

const tone = (v) => (v > 0 ? 'up' : v < 0 ? 'down' : '');
let DATE_TIME;
onLanguage(() => { DATE_TIME = new Intl.DateTimeFormat(uiLocale, { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }); });
const fmtDateTime = (ms) => (Number.isFinite(new Date(ms).getTime()) ? DATE_TIME.format(ms) : '–');

function SymbolLink({ symbol }) {
  const showOnActive = useUi((s) => s.showOnActive);
  return (
    <button className="symbol-link" onClick={() => showOnActive(symbol)}>
      {baseOf(symbol)}
    </button>
  );
}

function Side({ long }) {
  return <span className={`side ${long ? 'up' : 'down'}`}>{long ? 'Long' : 'Short'}</span>;
}

function Empty({ children }) {
  return <div className="empty">{children}</div>;
}

function PositionsTab() {
  const orderType = useUi((s) => s.orderType);
  const slippage = useUi((s) => s.slippage);
  const positions = useData((s) => s.positions);
  const syncState = useData((s) => s.positionSync.state);
  if (syncState !== 'ok') return <div className="empty" role="status">{syncState === 'error' ? tr("Virtuální pozice nejsou dostupné.") : tr("Načítám virtuální pozice…")}</div>;
  if (!positions.length) return <Empty>{tr("Žádné otevřené pozice. Long nebo Short u zprávy nebo grafu ji otevře.")}</Empty>;
  return (
    <table className="table positions-table">
      <thead>
        <tr>
          <th>{tr("Akcie")}</th>
          <th>{tr("Směr")}</th>
          <th className="num">{tr("Velikost")}</th>
          <th className="num">{tr("Hodnota")}</th>
          <th className="num">{tr("Vstup")}</th>
          <th className="num">{tr("Cena")}</th>
          <th className="num">{tr("Modelový limit")}</th>
          <th className="num">PnL</th>
          <th className="num">ROE</th>
          <th className="num">TP / SL</th>
          <th className="num">{orderType === 'Limit' ? tr("Zavřít · limit {0} %", String(slippage).replace('.', decimalPoint)) : tr("Zavřít · market")}</th>
        </tr>
      </thead>
      <tbody>
        {positions.map((p) => (
          <PositionRow key={p.symbol} p={p} orderType={orderType} slippage={slippage} />
        ))}
      </tbody>
    </table>
  );
}

const PositionRow = React.memo(function PositionRow({ p, orderType, slippage }) {
  const language = useLanguage();
  const price = useData((s) => s.prices[p.symbol]?.[0]) ?? p.mark;
  const busy = useData(s => closeBusy(s, p.symbol));
  const market = useData(s => s.marketsBySymbol[p.symbol]);
  const actions = React.useMemo(() => [25, 50, 75, 100].map(pct => {
    try {
      const plan = closePlan(p, market, pct);
      const label = fmtCloseAction(pct, orderType, slippage);
      return { pct, title: tr("{0} · {1} {2} · zbude {3}", label, plan.qty, baseOf(p.symbol), plan.remaining) };
    } catch (e) { return { pct, title: message(e.message), invalid: true }; }
  }), [p.sizeStr, p.symbol, market, orderType, slippage, language]);
  const dir = p.side === 'Buy' ? 1 : -1;
  const pnl = Number.isFinite(price) ? (price - p.entry) * p.size * dir : p.pnl;
  const margin = (p.entry * p.size) / (p.leverage || 1);
  return (
    <tr>
      <td>
        <SymbolLink symbol={p.symbol} />
        <span className="lev">{p.leverage}×</span>
      </td>
      <td>
        <Side long={p.side === 'Buy'} />
      </td>
      <td className="num">{p.sizeStr}</td>
      <td className="num">{fmtUsd(price * p.size, 0)}</td>
      <td className="num">{fmtPrice(p.entry)}</td>
      <td className="num">{fmtPrice(price)}</td>
      <td className="num muted">{p.liq ? fmtPrice(p.liq) : '–'}</td>
      <td className={`num strong ${tone(pnl)}`}>{fmtUsd(pnl)}</td>
      <td className={`num ${tone(pnl)}`}>{margin ? fmtPct((pnl / margin) * 100) : '–'}</td>
      <td className="num">
        <span className="tpsl-cell">
          <span className="up">{p.tp ? fmtPrice(p.tp) : '–'}</span>
          <span className="down">{p.sl ? fmtPrice(p.sl) : '–'}</span>
        </span>
      </td>
      <td className="num">
        <span className="close-pcts">
          {actions.map(({ pct, title, invalid }) => {
            return (
              <button key={pct} className="ghost-button" disabled={busy || invalid} onClick={() => closePosition(p.symbol, pct, false, p)} title={title} aria-label={title}>
                {busy ? '…' : `${pct}%`}
              </button>
            );
          })}
        </span>
      </td>
    </tr>
  );
});

function OrdersTab() {
  const orders = useData((s) => s.orders);
  const pending = useData((s) => s.pending);
  if (!orders.length) return <Empty>{tr("Žádné čekající příkazy.")}</Empty>;
  return (
    <table className="table">
      <thead>
        <tr>
          <th>{tr("Akcie")}</th>
          <th>{tr("Směr")}</th>
          <th>{tr("Typ")}</th>
          <th className="num">{tr("Cena")}</th>
          <th className="num">{tr("Spouštěcí")}</th>
          <th className="num">{tr("Množství")}</th>
          <th className="num">{tr("Vyplněno")}</th>
          <th className="num">{tr("Vytvořeno")}</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {orders.map((o) => {
          const busy = Boolean(pending[`order:${o.orderId}`]);
          return (
            <tr key={o.orderId}>
              <td>
                <SymbolLink symbol={o.symbol} />
              </td>
              <td>
                <Side long={o.side === 'Buy'} />
                {o.reduceOnly && <span className="tag">reduce</span>}
              </td>
              <td className="muted">{o.stopType || o.type}</td>
              <td className="num">{o.price ? fmtPrice(o.price) : tr("trh")}</td>
              <td className="num">{o.triggerPrice ? fmtPrice(o.triggerPrice) : '–'}</td>
              <td className="num">{o.qty}</td>
              <td className="num muted">{o.filled}</td>
              <td className="num muted">{fmtDateTime(o.created)}</td>
              <td className="num">
                <button className="ghost-button icon" disabled={busy} onClick={() => cancelOrder(o)} aria-label={tr("Zrušit příkaz")}>
                  <X size={14} /> {busy ? tr("Ruším…") : tr("Zrušit")}
                </button>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function HistoryTab() {
  const list = useData((s) => s.closedPnl);
  if (!list.length) return <Empty>{tr("Za posledních 30 dní žádné uzavřené obchody.")}</Empty>;
  return (
    <table className="table">
      <thead>
        <tr>
          <th>{tr("Uzavřeno")}</th>
          <th>{tr("Akcie")}</th>
          <th>{tr("Směr")}</th>
          <th className="num">{tr("Množství")}</th>
          <th className="num">{tr("Vstup")}</th>
          <th className="num">{tr("Výstup")}</th>
          <th className="num">{tr("Pohyb")}</th>
          <th className="num">PnL</th>
        </tr>
      </thead>
      <tbody>
        {list.map((c) => {
          const move = c.entry ? ((c.exit - c.entry) / c.entry) * 100 * (c.direction === 'long' ? 1 : -1) : null;
          return (
            <tr key={`${c.id}-${c.time}`}>
              <td className="mono muted">{fmtDateTime(c.time)}</td>
              <td>
                <SymbolLink symbol={c.symbol} />
                <span className="lev">{c.leverage}×</span>
              </td>
              <td>
                <Side long={c.direction === 'long'} />
              </td>
              <td className="num">{c.qty}</td>
              <td className="num">{fmtPrice(c.entry)}</td>
              <td className="num">{fmtPrice(c.exit)}</td>
              <td className={`num ${tone(move)}`}>{fmtPct(move)}</td>
              <td className={`num strong ${tone(c.pnl)}`}>{fmtUsd(c.pnl)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function AlertsTab() {
  const list = useData((s) => s.alerts);
  return (
    <>
    {!list.length ? <Empty>{tr("Žádné alerty. Klikni pravým tlačítkem do grafu → „Alert na …“.")}</Empty> :
    <table className="table">
      <thead>
        <tr>
          <th>{tr("Akcie")}</th>
          <th>{tr("Podmínka")}</th>
          <th className="num">{tr("Cena teď")}</th>
          <th className="num">{tr("Vzdálenost")}</th>
          <th>{tr("Vytvořen")}</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {list.map((a) => <AlertRow key={a.id} a={a} />)}
      </tbody>
    </table>}
    </>
  );
}

const AlertRow = React.memo(function AlertRow({ a }) {
  useLanguage();
  const now = useData((s) => s.prices[a.symbol]?.[0]);
  const dist = now ? ((a.price - now) / now) * 100 : null;
  return (
    <tr>
      <td>
        <SymbolLink symbol={a.symbol} />
      </td>
      <td className="mono">
        {a.dir === 'up' ? tr("↑ nad") : tr("↓ pod")} {fmtPrice(a.price)}
      </td>
      <td className="num">{fmtPrice(now)}</td>
      <td className="num">{fmtPct(dist)}</td>
      <td className="mono muted">{fmtDateTime(a.createdAt)}</td>
      <td className="num">
        <button className="icon-button small" onClick={() => removeAlert(a)} aria-label={tr("Smazat alert")} title={tr("Smazat alert")}>
          <X size={14} />
        </button>
      </td>
    </tr>
  );
});

/** Sum of live PnL; a number selector, so it re-renders only when the total changes. */
function UnrealizedTotal({ positions }) {
  const totalPnl = useData((s) =>
    positions.reduce((sum, p) => {
      const price = s.prices[p.symbol]?.[0] ?? p.mark;
      return sum + (Number.isFinite(price) ? (price - p.entry) * p.size * (p.side === 'Buy' ? 1 : -1) : p.pnl);
    }, 0),
  );
  return (
    <span className={`tabs-aside ${tone(totalPnl)}`}>
      {tr("Nerealizováno")} <b>{fmtUsd(totalPnl)}</b>
    </span>
  );
}

export function AccountPanel() {
  const tab = useUi((s) => s.accountTab);
  const setTab = useUi((s) => s.setAccountTab);
  const positions = useData((s) => s.positions);
  const orders = useData((s) => s.orders.length);
  const history = useData((s) => s.closedPnl.length);
  const alertCount = useData((s) => s.alerts.length);
  const ready = useData((s) => s.connected);
  const positionsVerified = useData((s) => s.positionSync.state === 'ok');

  return (
    <Tabs.Root className="panel account" value={tab} onValueChange={setTab}>
      <Tabs.List className="tabs" aria-label={tr("Účet")}>
        <Tabs.Trigger value="positions" className="tab">
          {tr("Pozice")} <span className="count">{positionsVerified ? positions.length : '–'}</span>
        </Tabs.Trigger>
        <Tabs.Trigger value="orders" className="tab">
          {tr("Čekající")} <span className="count">{orders}</span>
        </Tabs.Trigger>
        <Tabs.Trigger value="history" className="tab">
          {tr("Historie")} <span className="count">{history}</span>
        </Tabs.Trigger>
        <Tabs.Trigger value="pnl" className="tab">
          PnL
        </Tabs.Trigger>
        <Tabs.Trigger value="alerts" className="tab">
          {tr("Alerty")} <span className="count">{alertCount}</span>
        </Tabs.Trigger>
        {positions.length > 0 && <UnrealizedTotal positions={positions} />}
      </Tabs.List>
      <div className="account-scroll">
        {!ready ? (
          <Empty>{tr("Připravuji virtuální účet…")}</Empty>
        ) : (
          <>
            <Tabs.Content value="positions">
              <PositionsTab />
            </Tabs.Content>
            <Tabs.Content value="orders">
              <OrdersTab />
            </Tabs.Content>
            <Tabs.Content value="history">
              <HistoryTab />
            </Tabs.Content>
            <Tabs.Content value="pnl">
              <PnlSummary />
            </Tabs.Content>
            <Tabs.Content value="alerts">
              <AlertsTab />
            </Tabs.Content>
          </>
        )}
      </div>
    </Tabs.Root>
  );
}
