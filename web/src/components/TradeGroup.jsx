import React from 'react';
import { sizesFor, useData, useUi } from '../store.js';
import { order } from '../server.js';
import { baseOf, fmtSize } from '../format.js';

/** One direction, four preset amounts: "Long | 100 | 250 | 500 | 1k". */
export const TradeGroup = React.memo(function TradeGroup({ symbol, side, newsId }) {
  const quickSizes = useUi((s) => sizesFor(s, symbol));
  const pending = useData((s) => s.pending);
  const canTrade = useData((s) => s.connected && s.settings.canTrade);
  const long = side === 'Buy';
  const label = long ? 'Long' : 'Short';
  return (
    <div className={`trade-group ${long ? 'long' : 'short'}`} role="group" aria-label={`${label} ${baseOf(symbol)}`}>
      <span className="trade-group-label">{label}</span>
      {quickSizes.map((usd, i) => {
        const busy = Boolean(pending[`${symbol}:${side}:${usd}`]);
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
