import { tr } from '../i18n.js';
import { message } from '../translate-message.js';
import React, { useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { fmtSize } from '../format.js';
import { sizesFor, useUi, useData } from '../store.js';
import { placeChartLimit } from '../server.js';
import { fmtTickPrice } from '../splitSl.js';

export function ChartLimitEntry({ entry, triggerRef, onClose }) {
  const { symbol, price, tickSize, x, y } = entry;
  const sizes = useUi(s => sizesFor(s, symbol));
  const connected = useData((s) => s.connected);
  const market = useData(s => s.marketsBySymbol[symbol]);
  const actual = useData(s => s.positions.find(p => p.symbol === symbol)?.leverage);
  const age = useData(s => s.metrics.quoteAge?.[symbol]);
  const { canTrade, maxOrderUsd, leverage } = useData((s) => s.settings);
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const amountRef = useRef(null);
  const sending = useRef(false);
  const target = Math.min(leverage, market?.maxLeverage ?? Infinity);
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
      setError(message(result.msg) || tr("Příkaz se nepodařilo odeslat."));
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
            <Dialog.Title>{tr("Virtuální limitní vstup · GTC")}</Dialog.Title>
            <Dialog.Close asChild>
              <button type="button" className="icon-button" disabled={busy} aria-label={tr("Zavřít formulář")}><X size={15} /></button>
            </Dialog.Close>
          </div>
          <div className="limit-entry-quote">
            <span>{symbol}</span>
            <strong>{fmtTickPrice(price, tickSize)} <small>USD</small></strong>
          </div>
          <div className="limit-context">
            <span>{tr("Páka")} {actual ? tr("pozice {0}×", actual) : tr("účtu {0}×", leverage)} {tr("· cíl")} {target}×</span>
            <span className={age == null || age > 10000 ? 'stale' : ''}>{age == null ? tr("Cena neověřena") : tr("Cena před {0} s", Math.floor(age / 1000))}</span>
          </div>
          <Dialog.Description>{tr("Příkaz se může vyplnit hned. Zbytek zůstane čekat na zadaném limitu.")}</Dialog.Description>
          <label className="limit-entry-amount">
            {tr("Velikost příkazu (USD)")}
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
          <div className="limit-presets" aria-label={tr("Rychlá velikost v USD")}>
            {sizes.map((usd,i) => <button key={i} type="button" aria-pressed={usd === Number(input)}
              disabled={busy || usd > cap} onClick={() => { setAmount(String(usd)); setError(''); amountRef.current?.focus(); }}>
              {fmtSize(usd)}
            </button>)}
          </div>
          <div className="limit-entry-actions" aria-busy={busy}>
            <button type="button" className="limit-entry-long" disabled={disabled} onClick={() => send('Buy')}>{tr("Zadat Long")}</button>
            <button type="button" className="limit-entry-short" disabled={disabled} onClick={() => send('Sell')}>{tr("Zadat Short")}</button>
          </div>
          {!connected && <div role="status">{tr("Data nejsou dostupná.")}</div>}
          {connected && !canTrade && <div role="status">{tr("Čekám na aktuální cenu.")}</div>}
          {invalid && <div role="status">{tr("Zadej kladnou částku do")} {cap} USD.</div>}
          {busy && <div role="status">{tr("Odesílám příkaz…")}</div>}
          {error && <div role="alert">{error}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

