import { useLanguage } from '../useLanguage.js';
import { tr } from '../i18n.js';
import React, { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { motion, useReducedMotion } from 'motion/react';
import { Search, Star } from 'lucide-react';
import { useData, useUi } from '../store.js';
import { addWatch, replaceWatch } from '../server.js';
import { baseOf, fmtPct, fmtPrice } from '../format.js';
import { isPickerMarket, searchPickerMarkets as search } from '../picker-markets.js';

const MAX_ROWS = 60; // only what fits a few screens; typing narrows the rest instantly

/** Stable hue per company for the letter badge (no third-party logos in the public demo). */
function hueOf(text) {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) % 360;
  return h;
}

function MarketLogo({ market }) {
  return (
    <span className="picker-badge picker-letter" aria-hidden="true" style={{ '--h': hueOf(market.base) }}>
      {market.base.slice(0, 1)}
    </span>
  );
}

const Row = React.memo(function Row({ market, index, selected, favorite, price, change, onPick, onHover, onToggleFavorite, reducedMotion }) {
  useLanguage();
  const dir = change > 0 ? 'up' : change < 0 ? 'down' : '';
  return (
    <div
      role="option"
      aria-selected={selected}
      data-index={index}
      className={`picker-item ${selected ? 'selected' : ''}`}
      style={{ '--i': Math.min(index, 14) }}
      onMouseMove={() => !selected && onHover(index)}
      onClick={() => onPick(market.symbol)}
    >
      {selected && (reducedMotion ? <span className="picker-highlight" /> : <motion.span layoutId="picker-highlight" className="picker-highlight" transition={{ type: 'spring', stiffness: 700, damping: 45 }} />)}
      <button
        className={`star ${favorite ? 'on' : ''}`}
        aria-label={favorite ? tr("Odebrat z oblíbených") : tr("Přidat do oblíbených")}
        onClick={(e) => {
          e.stopPropagation();
          onToggleFavorite(market.symbol);
        }}
      >
        <Star size={15} />
      </button>
      <MarketLogo market={market} />
      <span className="picker-name">
        <b>{market.base}</b>
        <small>{market.name} · {market.symbolType === 'index' ? tr("indexový perp") : tr("akciový perp")}</small>
      </span>
      <span className="picker-price">{fmtPrice(price)}</span>
      <span className={`picker-change ${dir}`}>{fmtPct(change)}</span>
    </div>
  );
});

export function CoinPicker() {
  const reducedMotion = useReducedMotion();
  const picker = useUi((s) => s.picker);
  const watchReplace = useUi((s) => s.watchReplace);
  const seed = useUi((s) => s.pickerSeed);
  const closePicker = useUi((s) => s.closePicker);
  const setChart = useUi((s) => s.setChart);
  const favorites = useUi((s) => s.favorites);
  const recent = useUi((s) => s.recent);
  const toggleFavorite = useUi((s) => s.toggleFavorite);
  const allMarkets = useData((s) => s.markets);
  const marketsBySymbol = useData((s) => s.marketsBySymbol);
  const markets = useMemo(() => allMarkets.filter(isPickerMarket), [allMarkets]);
  const open = picker !== null;

  const [query, setQuery] = useState('');
  const deferred = useDeferredValue(query);
  const [sel, setSel] = useState(0);
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const returnFocus = useRef(null);

  // Prices are snapshotted once per opening: the list should not re-render on every tick.
  const prices = useMemo(() => (open ? { ...useData.getState().prices } : {}), [open]);

  useLayoutEffect(() => {
    if (open) {
      setQuery(seed);
      setSel(0);
    }
  }, [open, picker, seed]);

  const { rows, total } = useMemo(() => {
    if (deferred.trim()) {
      const hits = search(markets, deferred);
      return { rows: hits.slice(0, MAX_ROWS).map((m) => ({ m })), total: hits.length };
    }
    const out = [];
    const seen = new Set();
    const push = (symbol, section) => {
      const m = marketsBySymbol?.[symbol];
      if (!m || !isPickerMarket(m) || seen.has(symbol)) return;
      seen.add(symbol);
      out.push({ m, section: out.length && out[out.length - 1].group === section ? null : section, group: section });
    };
    favorites.forEach((s) => push(s, tr("Oblíbené")));
    recent.forEach((s) => push(s, tr("Naposledy")));
    for (const m of markets) {
      if (out.length >= MAX_ROWS) break;
      push(m.symbol, tr("Trhy"));
    }
    return { rows: out, total: markets.length };
  }, [markets, marketsBySymbol, favorites, recent, deferred]);

  useEffect(() => setSel(0), [deferred]);

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${sel}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [sel]);

  const pick = useCallback((symbol) => {
    if (picker === 'watch') {
      const replace = useUi.getState().watchReplace;
      if (replace) replaceWatch(replace, symbol);
      else addWatch(symbol);
    } else if (picker === 'spaghetti') {
      useUi.getState().addSpaghettiSymbol(symbol);
    } else setChart(picker, { symbol });
    closePicker();
  }, [setChart, picker, closePicker]);

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSel((i) => (i + 1) % Math.max(rows.length, 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSel((i) => (i - 1 + rows.length) % Math.max(rows.length, 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      // Enter right after typing uses the fresh query, not the deferred list.
      const list = query === deferred ? rows.map((r) => r.m) : search(markets, query);
      const m = list[query === deferred ? sel : 0];
      if (m) pick(m.symbol);
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && closePicker()}>
      <Dialog.Portal>
        <Dialog.Overlay className="picker-overlay" />
        <Dialog.Content
          className="picker-content picker"
          aria-describedby={undefined}
          onKeyDown={onKeyDown}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            returnFocus.current = document.activeElement;
            inputRef.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            returnFocus.current?.focus({ preventScroll: true });
          }}
        >
          <Dialog.Title className="sr-only">{tr("Vybrat akcii")}</Dialog.Title>
          <div className="picker-search">
            <Search size={20} />
            <input
              ref={inputRef}
              aria-label={tr("Hledat akcii")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tr("Hledat akcii – MSFT, Apple, S&P 500…")}
              spellCheck={false}
              autoComplete="off"
            />
            <kbd>Esc</kbd>
          </div>
          <div className="picker-list" role="listbox" ref={listRef} key={deferred ? 'q' : 'home'}>
            {rows.length === 0 && <div className="picker-empty">{tr("Žádný trh neodpovídá „")}{deferred}“.</div>}
            {rows.map((r, i) => {
              const [price, change] = prices[r.m.symbol] || [];
              return (
                <React.Fragment key={r.m.symbol}>
                {r.section && <div className="picker-section">{r.section}</div>}
                <Row
                  market={r.m}
                  index={i}
                  selected={i === sel}
                  favorite={favorites.includes(r.m.symbol)}
                  price={price}
                  change={change}
                  onPick={pick}
                  onHover={setSel}
                  onToggleFavorite={toggleFavorite}
                  reducedMotion={reducedMotion}
                />
                </React.Fragment>
              );
            })}
            {total > rows.length && rows.length > 0 && (
              <div className="picker-more">{tr("dalších")} {total - rows.length} {tr("trhů – pokračuj psaním")}</div>
            )}
          </div>
          <div className="picker-foot">
            <span>
              <kbd>↑</kbd>
              <kbd>↓</kbd> {tr("výběr")}
            </span>
            <span>
              <kbd>Enter</kbd> {tr("zobrazit")}
            </span>
            <span>
              <kbd>Ctrl</kbd>
              <kbd>K</kbd> {tr("otevřít kdykoli")}
            </span>
            <span className="picker-target">{picker === 'watch' ? (watchReplace ? tr("watchlist · místo {0}", baseOf(watchReplace)) : tr("do watchlistu")) : picker === 'spaghetti' ? tr("do srovnání síly") : tr("graf {0}", picker != null ? picker + 1 : '')}</span>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
