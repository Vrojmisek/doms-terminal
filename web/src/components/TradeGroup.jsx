import React from 'react';
import { sizesFor, useData, useUi } from '../store.js';
import { order } from '../server.js';
import { baseOf, fmtSize } from '../format.js';

/** One direction, four preset amounts: "Long | 100 | 250 | 500 | 1k". */
export const TradeGroup = React.memo(function TradeGroup({ symbol, side, newsId = null }) {
  const quickSizes = useUi((s) => sizesFor(s, symbol));
  // Subscribe only to the 4 buttons in THIS group (scalar bitmask) so unrelated orders/alerts don't re-render every button.
  const busyMask = useData((s) => {
    const p = s.pending;
    let mask = 0;
    for (let i = 0; i < quickSizes.length; i++) {
      if (p[`${symbol}:${side}:${quickSizes[i]}`]) mask |= 1 << i;
    }
    return mask;
  });
  const canTrade = useData((s) => s.connected && s.settings.hasKeys);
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
            aria-label={`${label} ${baseOf(symbol)} za ${usd} USD`}
            title={`${label} ${baseOf(symbol)} za $${usd}`}
          >
            {busy ? '…' : fmtSize(usd)}
          </button>
        );
      })}
    </div>
  );
});
