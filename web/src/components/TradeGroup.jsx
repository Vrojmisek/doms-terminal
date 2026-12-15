import { useLanguage } from '../useLanguage.js';
import { tr } from '../i18n.js';
import React from 'react';
import { sizesFor, useData, useUi } from '../store.js';
import { order } from '../server.js';
import { baseOf, fmtSize } from '../format.js';

/** One direction, four preset amounts: "Long | 100 | 250 | 500 | 1k". */
export const TradeGroup = React.memo(function TradeGroup({ symbol, side, newsId = null }) {
  useLanguage();
  const quickSizes = useUi((s) => sizesFor(s, symbol));
  // Subscribe only to the 4 buttons in THIS group (scalar bitmask) so unrelated orders/alerts don't re-render every button.
  const selectBusy = React.useMemo(() => {
    const keys = quickSizes.map(usd => `${symbol}:${side}:${usd}`);
    let previous, mask = 0;
    return ({ pending }) => {
      if (pending === previous) return mask;
      previous = pending;
      mask = 0;
      for (let i = 0; i < keys.length; i++) if (pending[keys[i]]) mask |= 1 << i;
      return mask;
    };
  }, [symbol, side, quickSizes]);
  const busyMask = useData(selectBusy);
  const canTrade = useData((s) => s.connected && s.settings.canTrade);
  const long = side === 'Buy';
  const label = long ? 'Long' : 'Short';
  return (
    <div className={`trade-group ${long ? 'long' : 'short'}`} role="group" aria-label={`${label} ${baseOf(symbol)}`}>
      <span className="trade-group-label">{label}</span>
      {quickSizes.map((usd, i) => {
        const busy = Boolean(busyMask & (1 << i));
        return (
          <button
            key={i}
            disabled={!canTrade || busy}
            onClick={() => order(symbol, side, usd, newsId)}
            aria-label={tr("{0} {1} za {2} USD", label, baseOf(symbol), usd)}
            title={tr("{0} {1} za ${2}", label, baseOf(symbol), usd)}
          >
            {busy ? '…' : fmtSize(usd)}
          </button>
        );
      })}
    </div>
  );
});
