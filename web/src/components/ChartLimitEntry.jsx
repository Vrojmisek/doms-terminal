import React, { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { LineStyle } from 'lightweight-charts';
import { X } from 'lucide-react';
import { useData } from '../store.js';
import { placeChartLimit } from '../server.js';
import { fmtTickPrice } from '../splitSl.js';

export function ChartLimitEntry({ entry, triggerRef, onClose }) {
  const { symbol, price, tickSize, x, y } = entry;
  const connected = useData((s) => s.connected);
  const { canTrade, maxOrderUsd } = useData((s) => s.settings);
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const amountRef = useRef(null);
  const sending = useRef(false);
  const cap = maxOrderUsd;
  const input = amount.trim().replace(',', '.');
  const usd = /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(input) ? Number(input) : NaN;
  const invalid = !!input && (!Number.isFinite(usd) || usd <= 0 || usd > cap);
  const disabled = busy || !connected || !canTrade || !input || invalid;

  const send = async (side) => {
    if (disabled || sending.current) return;
    sending.current = true;
    setBusy(true);
    setError('');
    const result = await placeChartLimit(symbol, side, usd, price);
    sending.current = false;
    if (result.ok) onClose();
    else {
      setBusy(false);
      setError(result.msg || 'Příkaz se nepodařilo odeslat.');
    }
  };
  const blockWhileSending = (event) => {
    if (sending.current) event.preventDefault();
  };
  const above = y > window.innerHeight / 2;
  const edge = above ? window.innerHeight - y : y;

  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open && !sending.current) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="limit-entry-overlay" />
        <Dialog.Content
          className={`limit-entry-dialog ${above ? 'above' : ''}`}
          style={{ '--entry-x': `${x + 10}px`, '--entry-edge': `${Math.max(8, edge)}px` }}
          onOpenAutoFocus={(event) => { event.preventDefault(); amountRef.current?.focus(); }}
          onCloseAutoFocus={(event) => { event.preventDefault(); triggerRef.current?.focus({ preventScroll: true }); }}
          onEscapeKeyDown={blockWhileSending}
          onPointerDownOutside={blockWhileSending}
        >
          <div className="limit-entry-head">
            <Dialog.Title>Virtuální limitní vstup</Dialog.Title>
            <Dialog.Close asChild>
              <button type="button" className="icon-button" disabled={busy} aria-label="Zavřít formulář"><X size={15} /></button>
            </Dialog.Close>
          </div>
          <div className="limit-entry-quote">
            <span>{symbol}</span>
            <strong>{fmtTickPrice(price, tickSize)} <small>USD</small></strong>
          </div>
          <Dialog.Description>Příkaz čeká v této kartě, dokud veřejná cena nedosáhne zadaného limitu. Při dosažení limitu se vyplní virtuálně.</Dialog.Description>
          <label className="limit-entry-amount">
            Velikost příkazu (USD)
            <input
              ref={amountRef}
              className="input"
              inputMode="decimal"
              autoComplete="off"
              spellCheck={false}
              value={amount}
              onChange={(event) => { setAmount(event.target.value); setError(''); }}
              readOnly={busy}
              aria-invalid={invalid || undefined}
            />
          </label>
          <div className="limit-entry-actions" aria-busy={busy}>
            <button type="button" className="limit-entry-long" disabled={disabled} onClick={() => send('Buy')}>Zadat Long</button>
            <button type="button" className="limit-entry-short" disabled={disabled} onClick={() => send('Sell')}>Zadat Short</button>
          </div>
          {!connected && <div role="status">Server je odpojený.</div>}
          {connected && !canTrade && <div role="status">Čekám na aktuální veřejné ceny.</div>}
          {invalid && <div role="status">Zadej kladnou částku do {cap} USD.</div>}
          {busy && <div role="status">Odesílám příkaz…</div>}
          {error && <div role="alert">{error}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function ChartLimitOrders({ symbol, seriesRef, theme }) {
  const orders = useData((s) => s.orders);
  const connected = useData((s) => s.connected);

  useEffect(() => {
    if (!connected) return;
    const pending = orders.filter((o) => o.symbol === symbol && o.type === 'Limit' &&
      !o.reduceOnly && !o.stopType && !o.triggerPrice && o.price > 0);
    if (!pending.length) return;
    const series = seriesRef.current;
    const colors = getComputedStyle(document.documentElement);
    const lines = pending.map((order) => {
      const long = order.side === 'Buy';
      return series.createPriceLine({
        title: long ? 'Long limit' : 'Short limit',
        price: order.price,
        color: colors.getPropertyValue(long ? '--long' : '--short').trim(),
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
      });
    });
    return () => {
      if (seriesRef.current === series) for (const line of lines) series.removePriceLine(line);
    };
  }, [orders, connected, symbol, seriesRef, theme]);

  return null;
}
