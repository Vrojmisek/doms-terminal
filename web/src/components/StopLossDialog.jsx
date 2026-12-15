import { tr, onLanguage, decimalPoint } from '../i18n.js';
import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { AlertTriangle, CheckCircle2, Loader2, Plus, X } from 'lucide-react';
import { fmtPrice } from '../format.js';

/**
 * Presentational editor for a split stop loss. It only collects rows ({ price, pct } as strings);
 * numeric validation against the exchange, quantities and orders live in the controller.
 * Draft rows are local to this component: they are created when the dialog opens (or the symbol
 * changes) and never overwritten by live price / levels updates.
 */

const MAX_ROWS = 5;
const PRESETS = [
  { id: '50-50', label: '50 / 50', pcts: [50, 50] },
  { id: '50-25-25', label: '50 / 25 / 25', pcts: [50, 25, 25] },
];

let MSG;
onLanguage(() => {
  MSG = {
    price: tr("Zadej cenu větší než 0."),
    pct: tr("Zadej podíl větší než 0 a nejvýše 100 %."),
    total: tr("Rozděl celých 100 % pozice."),
    failed: tr("Stop loss se nepodařilo uložit. Zkontroluj skutečný stav příkazů."),
  };
});

/** String for an input from a number/string that came from the controller (no exponent notation). */
function plain(v) {
  if (v == null) return '';
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return '';
    const s = String(v);
    return /e/i.test(s) ? v.toFixed(12).replace(/0+$/, '').replace(/\.$/, '') : s;
  }
  return String(v).trim();
}

/** Form-level parse only (accepts a decimal comma). NaN when empty or malformed. */
function toNum(s) {
  const t = String(s ?? '').trim().replace(',', '.');
  return t === '' ? NaN : Number(t);
}

const cleanInput = (v) => v.replace(/[^0-9.,]/g, '');

function fmtTotal(n) {
  return String(Number(n.toFixed(4))).replace('.', decimalPoint);
}

function checkField(field, value) {
  const n = toNum(value);
  if (field === 'price') return Number.isFinite(n) && n > 0 ? '' : MSG.price;
  return Number.isFinite(n) && n > 0 && n <= 100 ? '' : MSG.pct;
}

function totalOf(rows) {
  return rows.reduce((sum, r) => {
    const n = toNum(r.pct);
    return Number.isFinite(n) && n > 0 ? sum + n : sum;
  }, 0);
}

const isFull = (total) => Math.abs(total - 100) < 1e-6;

function initialRows(levels, nextUid) {
  const src = Array.isArray(levels) ? levels.filter(Boolean) : [];
  if (!src.length) return [{ uid: nextUid(), price: '', pct: '100' }];
  return src.map((l) => ({ uid: nextUid(), price: plain(l.price), pct: plain(l.pct) }));
}

function StopLossForm({ levels, symbol, side, positionSize, currentPrice, busy, error, onSave, onOpenChange, saving, setSaving }) {
  const uidRef = React.useRef(0);
  const nextUid = () => ++uidRef.current;
  // Draft state is initialised once per mount; the parent remounts this component per symbol.
  const [initial] = React.useState(() => {
    const rows = initialRows(levels, nextUid);
    return { rows, base: rows.find((r) => r.price)?.price ?? '', split: rows.length > 1 };
  });
  const [rows, setRows] = React.useState(initial.rows);
  const [errors, setErrors] = React.useState({}); // { [uid]: { price?: msg, pct?: msg } }
  const [totalShown, setTotalShown] = React.useState(false);
  const [saveError, setSaveError] = React.useState('');

  const fieldRefs = React.useRef(new Map());
  const pendingFocus = React.useRef(null);
  const savingRef = React.useRef(false);
  const mounted = React.useRef(true);
  React.useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const ids = {
    totalMsg: React.useId(),
    saveErr: React.useId(),
    maxHint: React.useId(),
  };

  const locked = saving || busy;
  const total = totalOf(rows);
  const full = isFull(total);
  const long = side === 'Buy';
  const atMax = rows.length >= MAX_ROWS;
  const shownError = saveError || error || '';
  const totalMsg = totalShown && !full ? MSG.total : '';

  React.useEffect(() => {
    const target = pendingFocus.current;
    if (!target) return;
    pendingFocus.current = null;
    const el = fieldRefs.current.get(`${target.uid}:${target.field}`);
    if (el) el.focus();
  }, [rows]);

  const setRef = (uid, field) => (el) => {
    if (el) fieldRefs.current.set(`${uid}:${field}`, el);
    else fieldRefs.current.delete(`${uid}:${field}`);
  };

  const clearError = (uid, field) =>
    setErrors((prev) => {
      if (!prev[uid]?.[field]) return prev;
      const next = { ...prev, [uid]: { ...prev[uid] } };
      delete next[uid][field];
      return next;
    });

  const edit = (uid, field, value) => {
    setSaveError('');
    setRows((prev) => prev.map((r) => (r.uid === uid ? { ...r, [field]: cleanInput(value) } : r)));
    clearError(uid, field);
  };

  const blurField = (row, field) => {
    const msg = checkField(field, row[field]);
    setErrors((prev) => {
      const had = prev[row.uid]?.[field] || '';
      if (had === msg) return prev;
      return { ...prev, [row.uid]: { ...prev[row.uid], [field]: msg } };
    });
    if (field === 'pct') setTotalShown(true);
  };

  const applyPreset = (pcts) => {
    if (locked) return;
    setSaveError('');
    setErrors({});
    setTotalShown(false);
    setRows((prev) =>
      pcts.map((p, i) => ({
        uid: prev[i]?.uid ?? nextUid(),
        price: prev[i]?.price?.trim() ? prev[i].price : prev.find((r) => r.price.trim())?.price ?? initial.base,
        pct: String(p),
      })),
    );
  };

  const addRow = () => {
    if (locked || atMax) return;
    setSaveError('');
    const uid = nextUid();
    const rest = 100 - total;
    pendingFocus.current = { uid, field: 'price' };
    setRows((prev) => [
      ...prev,
      {
        uid,
        price: prev[prev.length - 1]?.price || initial.base,
        pct: rest > 0 ? String(Number(rest.toFixed(4))) : '',
      },
    ]);
  };

  const removeRow = (index) => {
    if (locked || rows.length <= 1) return;
    setSaveError('');
    // Keep keyboard focus on a neighbouring row (the next one, or the previous when removing the last).
    const focusRow = rows[index === rows.length - 1 ? index - 1 : index + 1];
    pendingFocus.current = { uid: focusRow.uid, field: 'price' };
    setRows((prev) => prev.filter((_, i) => i !== index));
    setErrors((prev) => {
      const next = { ...prev };
      delete next[rows[index].uid];
      return next;
    });
  };

  const submit = async (e) => {
    e.preventDefault();
    if (savingRef.current || locked) return;
    const next = {};
    let first = null;
    for (const r of rows) {
      for (const field of ['price', 'pct']) {
        const msg = checkField(field, r[field]);
        if (msg) {
          next[r.uid] = { ...next[r.uid], [field]: msg };
          first ??= `${r.uid}:${field}`;
        }
      }
    }
    setErrors(next);
    setTotalShown(true);
    if (!first && !isFull(totalOf(rows))) first = `${rows[0].uid}:pct`;
    if (first) {
      fieldRefs.current.get(first)?.focus();
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setSaveError('');
    let res;
    try {
      res = await onSave(rows.map((r) => ({ price: r.price.trim().replace(',', '.'), pct: r.pct.trim().replace(',', '.') })));
    } catch (err) {
      res = { ok: false, msg: err?.message };
    }
    savingRef.current = false;
    if (!mounted.current) return;
    setSaving(false);
    if (res?.ok) onOpenChange(false);
    else setSaveError(res?.msg || MSG.failed);
  };

  const presetOn = (pcts) => rows.length === pcts.length && rows.every((r, i) => toNum(r.pct) === pcts[i]);

  return (
    <form className="split-sl-form" onSubmit={submit} noValidate aria-busy={locked || undefined}>
      <header className="split-sl-head">
        <Dialog.Title className="split-sl-title">{tr("Úrovně stop lossu")}</Dialog.Title>
        <div className="split-sl-meta">
          <span className={`split-sl-side ${long ? 'long' : 'short'}`}>{long ? 'LONG' : 'SHORT'}</span>
          <b className="mono">{symbol}</b>
          {positionSize != null && positionSize !== '' && (
            <span className="split-sl-fact mono" title={tr("Velikost pozice")}>
              {String(positionSize)}
            </span>
          )}
          {Number.isFinite(currentPrice) && (
            <span className="split-sl-fact mono" title={tr("Aktuální cena")}>
              {fmtPrice(currentPrice)}
            </span>
          )}
        </div>
      </header>

      <Dialog.Description className="split-sl-hint">
        {tr("Procenta se počítají z aktuální velikosti pozice. Při uložení se převedou na množství; po provedení části se zbývající příkazy zobrazí podle skutečného stavu.")}
      </Dialog.Description>

      <div className="split-sl-presets">
        <div className="segmented" role="group" aria-label={tr("Předvolby rozdělení")}>
          {PRESETS.map((p) => (
            <button key={p.id} type="button" className={presetOn(p.pcts) ? 'on' : ''} aria-pressed={presetOn(p.pcts)} disabled={locked} onClick={() => applyPreset(p.pcts)}>
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="split-sl-cols" aria-hidden="true">
        <span />
        <span>{tr("Spouštěcí cena")}</span>
        <span>{tr("Část pozice (%)")}</span>
        <span />
      </div>

      <div className="split-sl-rows" role="group" aria-label={tr("Úrovně stop lossu")}>
        {rows.map((row, i) => {
          const err = errors[row.uid] || {};
          const priceErrId = `${ids.saveErr}-p${row.uid}`;
          const pctErrId = `${ids.saveErr}-q${row.uid}`;
          const pctDesc = [err.pct ? pctErrId : '', totalMsg ? ids.totalMsg : ''].filter(Boolean).join(' ') || undefined;
          return (
            <div key={row.uid} className="split-sl-row" role="group" aria-label={tr("Úroveň {0}", i + 1)}>
              <span className="split-sl-idx mono" aria-hidden="true">
                {i + 1}
              </span>
              <div className="split-sl-field">
                <label className="split-sl-sr" htmlFor={`${priceErrId}-in`}>
                  {tr("Spouštěcí cena, úroveň")} {i + 1}
                </label>
                <input
                  id={`${priceErrId}-in`}
                  ref={setRef(row.uid, 'price')}
                  className="split-sl-input mono"
                  name={`price-${i + 1}`}
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="next"
                  value={row.price}
                  readOnly={locked}
                  aria-invalid={err.price ? 'true' : undefined}
                  aria-describedby={err.price ? priceErrId : undefined}
                  onChange={(e) => edit(row.uid, 'price', e.target.value)}
                  onBlur={() => blurField(row, 'price')}
                />
              </div>
              <div className="split-sl-field">
                <label className="split-sl-sr" htmlFor={`${pctErrId}-in`}>
                  {tr("Část pozice (%), úroveň")} {i + 1}
                </label>
                <span className={`split-sl-pct ${err.pct ? 'invalid' : ''}`}>
                  <input
                    id={`${pctErrId}-in`}
                    ref={setRef(row.uid, 'pct')}
                    className="split-sl-input mono"
                    name={`pct-${i + 1}`}
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    enterKeyHint={i === rows.length - 1 ? 'done' : 'next'}
                    value={row.pct}
                    readOnly={locked}
                    aria-invalid={err.pct ? 'true' : undefined}
                    aria-describedby={pctDesc}
                    onChange={(e) => edit(row.uid, 'pct', e.target.value)}
                    onBlur={() => blurField(row, 'pct')}
                  />
                  <span aria-hidden="true">%</span>
                </span>
              </div>
              <button
                type="button"
                className="icon-button small split-sl-del"
                disabled={locked || rows.length <= 1}
                onClick={() => removeRow(i)}
                aria-label={tr("Odebrat úroveň {0}", i + 1)}
                title={tr("Odebrat úroveň")}
              >
                <X size={14} />
              </button>
              {(err.price || err.pct) && (
                <div className="split-sl-rowerr">
                  {err.price && (
                    <p id={priceErrId} className="split-sl-err">
                      <AlertTriangle size={12} aria-hidden="true" />
                      {err.price}
                    </p>
                  )}
                  {err.pct && (
                    <p id={pctErrId} className="split-sl-err">
                      <AlertTriangle size={12} aria-hidden="true" />
                      {err.pct}
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="split-sl-sumline">
        <button type="button" className="ghost-button" disabled={locked || atMax} onClick={addRow} aria-describedby={atMax ? ids.maxHint : undefined}>
          <Plus size={13} aria-hidden="true" /> {tr("Přidat úroveň")}
        </button>
        <span className={`split-sl-total mono ${full ? 'ok' : 'warn'}`}>
          {full ? <CheckCircle2 size={13} aria-hidden="true" /> : <AlertTriangle size={13} aria-hidden="true" />}
          {tr("Celkem")} {fmtTotal(total)} %
        </span>
      </div>
      <p className="split-sl-sub">
        <span id={ids.totalMsg} className="split-sl-err" style={{ visibility: totalMsg ? 'visible' : 'hidden' }}>
          {totalMsg || MSG.total}
        </span>
        {atMax && (
          <span id={ids.maxHint} className="split-sl-note">
            {tr("Nejvýše")} {MAX_ROWS} {tr("úrovní.")}
          </span>
        )}
      </p>

      {shownError && (
        <div className="split-sl-fail" role="alert">
          <AlertTriangle size={14} aria-hidden="true" />
          <span>{shownError}</span>
        </div>
      )}

      <footer className="split-sl-foot">
        <button type="button" className="ghost-button" disabled={saving} onClick={() => onOpenChange(false)}>
          {tr("Zpět")}
        </button>
        <button type="submit" className="split-sl-save" disabled={locked}>
          {locked ? (
            <>
              <Loader2 size={13} className="split-sl-spin" aria-hidden="true" /> {tr("Ukládám…")}
            </>
          ) : (
            tr("Uložit stop loss")
          )}
        </button>
      </footer>
    </form>
  );
}

export function StopLossDialog({ open, onOpenChange, symbol, side, levels, positionSize, currentPrice, busy, error, onSave }) {
  const [saving, setSaving] = React.useState(false);

  const change = (next) => {
    // An in-flight save keeps the editor open so its result cannot be missed.
    if (!next && saving) return;
    onOpenChange?.(next);
  };

  // Controlled without a Trigger: remember what had focus (the pill / menu item that opened the
  // editor) and give it back on close, as a native <dialog> would.
  const returnTo = React.useRef(null);
  const restoreFocus = (e) => {
    e.preventDefault();
    const el = returnTo.current;
    returnTo.current = null;
    if (el && el.isConnected) el.focus({ preventScroll: true });
  };

  const focusFirst = (e) => {
    e.preventDefault();
    returnTo.current = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    const el = e.currentTarget.querySelector('.split-sl-input');
    if (el) {
      el.focus();
      el.select?.();
    }
  };

  return (
    <Dialog.Root open={Boolean(open)} onOpenChange={change}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="split-sl-dialog" onOpenAutoFocus={focusFirst} onCloseAutoFocus={restoreFocus}>
          <StopLossForm
            key={symbol}
            levels={levels}
            symbol={symbol}
            side={side}
            positionSize={positionSize}
            currentPrice={currentPrice}
            busy={Boolean(busy)}
            error={error}
            onSave={onSave}
            onOpenChange={onOpenChange}
            saving={saving}
            setSaving={setSaving}
          />
          <Dialog.Close asChild>
            <button type="button" className="icon-button dialog-close" aria-label={tr("Zavřít")} disabled={saving}>
              <X size={16} />
            </button>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
