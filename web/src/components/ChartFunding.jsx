import React from 'react';
import * as Tooltip from '@radix-ui/react-tooltip';
import { useData } from '../store.js';

const signedPercent = rate => `${rate > 0 ? '+' : ''}${(100 * rate).toFixed(4)} %`;

export function ChartFunding({ symbol }) {
  const rate = useData(s => s.demo.market === 'live' ? s.funding[symbol] : undefined);
  if (!Number.isFinite(rate)) return null;
  const tone = rate > 0 ? 'pos' : rate < 0 ? 'neg' : '';
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <button type="button" className={`chart-funding ${Math.abs(rate) >= 0.0005 ? 'hot' : ''}`}>
          <span className="funding-label">Funding</span><span className={tone}>{signedPercent(rate)}</span><span className="funding-interval">/ h</span>
        </button>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content className="tooltip funding-tooltip" side="bottom" sideOffset={6}>
          <div className="funding-detail-title">{symbol} · Hyperliquid trade[XYZ]</div>
          <div>{rate === 0 ? 'Aktuální hodinová sazba je nulová.' : `Při této sazbě ${rate > 0 ? 'long platí shortu' : 'short platí longu'}.`}</div>
          <p className="funding-help">Sazba je veřejná. Virtuální zůstatek ji nezapočítává.</p>
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
