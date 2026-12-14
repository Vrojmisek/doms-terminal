import React, { useEffect, useRef, useState } from 'react';
import { CandlestickChart, Newspaper, Settings, Wallet } from 'lucide-react';
import { sizesFor, useData, useUi } from '../store.js';
import { fmtSize, fmtUsd } from '../format.js';
import { NewsFeed } from './NewsFeed.jsx';
import { ChartPane } from './ChartGrid.jsx';
import { AccountPanel } from './AccountPanel.jsx';
import { HelpButton } from './WelcomeDialog.jsx';
import { WatchButton, WatchlistOverlay } from './WatchlistOverlay.jsx';

/** Compact header: account, connection, clock. */
function MobileTop() {
  const settings = useData((s) => s.settings);
  const wallet = useData((s) => s.wallet);
  const demo = useData((s) => s.demo);
  const connected = useData((s) => s.connected);
  const rtt = useData((s) => s.localRtt);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  const tone = !connected ? 'bad' : rtt == null || rtt < 150 ? 'ok' : rtt < 400 ? 'warn' : 'bad';
  return (
    <header className="m-top">
      <span className={`env demo-badge env-${settings.mode}`}>DEMO</span>
      <span className="m-equity">
        <small>Equity</small>
        <b>{fmtUsd(wallet?.equity)}</b>
      </span>
      <span className="m-spacer" />
      <span className={`m-conn ${demo.market==='live' ? tone : 'warn'}`} title={demo.market==='live' ? 'Živá data Hyperliquid · trade[XYZ]; účet pouze virtuální' : 'Tržní data nejsou aktuální; virtuální obchodování čeká na připojení'}>
        <i />
        <span>{demo.market==='live' ? 'Hyperliquid' : 'data · pauza'}</span>
      </span>
      <b className="m-clock">{now.toLocaleTimeString('cs-CZ', { hour12: false })}</b>
      <WatchButton />
      <HelpButton />
      <button className="icon-button" aria-label="Nastavení" onClick={() => useUi.getState().setSettingsOpen(true)}>
        <Settings size={18} />
      </button>
    </header>
  );
}

/** Default amount for the chart context menu; quick buttons show all four. */
function MobileSizes({ symbol }) {
  const quickSizes = useUi((s) => s.quickSizes);
  const shown = useUi((s) => sizesFor(s, symbol));
  const size = useUi((s) => s.size);
  const setSize = useUi((s) => s.setSize);
  return (
    <div className="m-sizes segmented" role="radiogroup" aria-label="Výchozí velikost pro nabídku grafu">
      {quickSizes.map((s, i) => (
        <button key={i} role="radio" aria-checked={size === s} className={size === s ? 'on' : ''} onClick={() => setSize(s)}>
          ${fmtSize(shown[i] ?? s)}
        </button>
      ))}
    </div>
  );
}

export function MobileApp() {
  const [tab, setTab] = useState('news');
  useEffect(() => {
    const reveal = () => setTab('news');
    window.addEventListener('feed:reveal', reveal);
    return () => window.removeEventListener('feed:reveal', reveal);
  }, []);
  const active = useUi((s) => s.active);
  const symbol = useUi((s) => s.charts[s.active]?.symbol);
  const positions = useData((s) => s.positions.length);
  const watchOpen = useUi((s) => s.watchOpen);
  const newsCount = useData((s) => s.news.length);
  const seenNews = useRef(newsCount);
  const [unseen, setUnseen] = useState(0);

  // Tapping a stock in a headline jumps to its chart.
  const firstSymbol = useRef(true);
  useEffect(() => {
    if (firstSymbol.current) {
      firstSymbol.current = false;
      return;
    }
    setTab('chart');
  }, [symbol]);

  // Badge with headlines that arrived while looking at the chart or positions.
  useEffect(() => {
    if (tab === 'news') {
      seenNews.current = newsCount;
      setUnseen(0);
    } else setUnseen(Math.max(0, newsCount - seenNews.current));
  }, [newsCount, tab]);

  return (
    <div className="m-app">
      <MobileTop />
      <main className={`m-main ${watchOpen ? 'watch-open' : ''}`}>
        {/* Kept mounted (hidden) so switching tabs is instant and the chart keeps its data. */}
        <section className="m-view" hidden={tab !== 'news'}>
          <NewsFeed />
        </section>
        <section className="m-view m-chart" hidden={tab !== 'chart'}>
          <MobileSizes symbol={symbol} />
          <ChartPane index={active} visible={tab === 'chart' && !watchOpen} />
        </section>
        <section className="m-view" hidden={tab !== 'account'}>
          <AccountPanel />
        </section>
        <WatchlistOverlay onSelect={() => setTab('chart')} />
      </main>
      <nav className="m-tabs" aria-label="Sekce">
        <button className={tab === 'news' ? 'on' : ''} onClick={() => setTab('news')}>
          <Newspaper size={20} />
          Zprávy
          {unseen > 0 && <span className="m-badge">{unseen > 99 ? '99+' : unseen}</span>}
        </button>
        <button className={tab === 'chart' ? 'on' : ''} onClick={() => setTab('chart')}>
          <CandlestickChart size={20} />
          Graf
        </button>
        <button className={tab === 'account' ? 'on' : ''} onClick={() => setTab('account')}>
          <Wallet size={20} />
          Pozice
          {positions > 0 && <span className="m-badge">{positions}</span>}
        </button>
      </nav>
    </div>
  );
}
